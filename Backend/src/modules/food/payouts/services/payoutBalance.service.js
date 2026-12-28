import mongoose from 'mongoose';
import { FoodOrder } from '../../orders/models/order.model.js';
import { FoodTransaction } from '../../orders/models/foodTransaction.model.js';
import { FoodStore } from '../../store/models/store.model.js';
import { DeliveryBonusTransaction } from '../../admin/models/deliveryBonusTransaction.model.js';
import { FoodDeliveryWithdrawal } from '../../delivery/models/foodDeliveryWithdrawal.model.js';
import { FoodPayout } from '../models/payout.model.js';
import { splitOrder, settledAtOf, MONEY_ORDER_FILTER, SPLIT_FIELDS } from '../../revenue/services/orderSplit.js';
import { riderKeptOf } from '../../cashflow/services/cashLedger.service.js';
import { FranchiseCashPayment } from '../../cashflow/models/franchiseCashPayment.model.js';

// What each level is owed, worked out only from orders (never from an amount someone typed):
//   rider, per store  = the rider's pay on orders delivered for that store + bonuses counted to that store
//                       - the pay the rider already kept out of the cash on cash orders (cash flow, 2026-12-26)
//                       (paid by that store's franchise admin)
//   franchise         = for each order of its stores: the franchise revenue after the super admin's commission,
//                       minus the rider pay kept out of the cash on cash orders and the cash its stores took at the
//                       counter (orderSplit.js franchiseDue)
//                       + the rider bonuses the franchise pays for the super admin
//                       + what the franchise paid the super admin (Pay to company, cashflow FranchiseCashPayment)
//                       (below 0 after payouts = the franchise owes the super admin: owedToCompany)
// minus every payout already paid or still waiting. An order counts once it was delivered (or cancelled with a fee kept)
// more than HOLD_HOURS ago (time for a cancellation or full refund to land); until then it shows as "on hold". A fully
// refunded order counts for nothing. Salaries and rider pay are the franchise's own costs: they do not change what the
// super admin owes it.

export const HOLD_HOURS = 24;
const HOLD_MS = HOLD_HOURS * 60 * 60 * 1000;
const OPEN_OR_PAID = ['pending', 'paid'];
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const deliveredAtOf = (o) => o?.deliveryState?.deliveredAt || o?.updatedAt || o?.createdAt || null;
const cleared = (o, now) => {
  const at = deliveredAtOf(o);
  return at ? now.getTime() - new Date(at).getTime() >= HOLD_MS : false;
};

/** Per-order share for the store: { storeShare, riderShare }, from the order's transaction record when there is one. */
function sharesOf(order, tx) {
  if (tx?.status === 'refunded') return { storeShare: 0, riderShare: 0 };
  const riderShare = Number(tx?.amounts?.riderShare ?? order.riderEarning) || 0;
  const computed = (Number(order.pricing?.subtotal) || 0) + (Number(order.pricing?.packagingFee) || 0) - (Number(order.pricing?.storeCommission) || 0);
  const storeShare = Math.max(0, Number(tx?.amounts?.storeShare ?? computed) || 0);
  return { storeShare, riderShare: Math.max(0, riderShare) };
}

async function transactionsFor(orderIds) {
  if (!orderIds.length) return new Map();
  const rows = await FoodTransaction.find({ orderId: { $in: orderIds } }).select('orderId status amounts.storeShare amounts.riderShare').lean();
  return new Map(rows.map((t) => [String(t.orderId), t]));
}

const DELIVERED_FIELDS = 'storeId orderStatus riderEarning cashSettlement pricing.subtotal pricing.packagingFee pricing.storeCommission deliveryState.deliveredAt updatedAt createdAt dispatch.deliveryPartnerId';

/**
 * Each bonus a super admin gave a rider counts to one store: the store of the rider's last delivery before the bonus
 * (or their latest delivery when there was none before). A rider with no delivery at all has nowhere to be paid from yet.
 * Returns [{ riderId, storeId, amount }].
 */
async function attributedBonuses(filter = {}) {
  const bonuses = await DeliveryBonusTransaction.find(filter).select('deliveryPartnerId amount createdAt').lean();
  const out = [];
  for (const b of bonuses) {
    const rider = b.deliveryPartnerId;
    const before = await FoodOrder.findOne({ 'dispatch.deliveryPartnerId': rider, orderStatus: 'delivered', 'deliveryState.deliveredAt': { $lte: b.createdAt } })
      .sort({ 'deliveryState.deliveredAt': -1 }).select('storeId').lean();
    const last = before || await FoodOrder.findOne({ 'dispatch.deliveryPartnerId': rider, orderStatus: 'delivered' }).sort({ updatedAt: -1 }).select('storeId').lean();
    if (last?.storeId) out.push({ riderId: String(rider), storeId: String(last.storeId), amount: Number(b.amount) || 0 });
  }
  return out;
}

/** Sum of paid + waiting payouts matching `match`, grouped by `key` (a field path) or as one total. */
async function heldBy(match, key) {
  const rows = await FoodPayout.aggregate([
    { $match: { ...match, status: { $in: OPEN_OR_PAID } } },
    { $group: { _id: key ? `$${key}` : null, paid: { $sum: { $cond: [{ $eq: ['$status', 'paid'] }, '$amount', 0] } }, pending: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, '$amount', 0] } } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), { paid: r.paid, pending: r.pending }]));
}

const summary = ({ earned = 0, onHold = 0, paid = 0, pending = 0 }) => ({
  earned: r2(earned),                                    // cleared earnings (past the hold)
  onHold: r2(onHold),                                    // delivered in the last HOLD_HOURS
  paid: r2(paid),
  pending: r2(pending),
  available: r2(Math.max(0, earned - paid - pending)),   // what can be asked for now
  owedAfterPayouts: r2(earned - paid - pending),         // can go below 0 after a late refund (taken off the next payout)
});

/**
 * A rider's balance at each store they delivered for: [{ storeId, storeName, franchiseId, earned, onHold, paid, pending, available }].
 * Older withdrawal requests (before per-store payouts) are taken off too, from the stores that owe the most first.
 */
export async function riderBalances(riderId, now = new Date()) {
  const rider = oid(riderId);
  const orders = await FoodOrder.find({ 'dispatch.deliveryPartnerId': rider, orderStatus: 'delivered', riderEarning: { $gt: 0 } }).select(DELIVERED_FIELDS).lean();
  const txs = await transactionsFor(orders.map((o) => o._id));
  const byStore = new Map();
  const row = (storeId) => {
    const k = String(storeId);
    if (!byStore.has(k)) byStore.set(k, { storeId: k, earned: 0, onHold: 0, keptFromCash: 0 });
    return byStore.get(k);
  };
  for (const o of orders) {
    if (!o.storeId) continue;
    const { riderShare } = sharesOf(o, txs.get(String(o._id)));
    // on a cash order the rider kept their pay out of the cash: only the rest (normally nothing) is still owed
    const kept = riderKeptOf(o);
    row(o.storeId).keptFromCash += kept;
    if (cleared(o, now)) row(o.storeId).earned += riderShare - kept;
    else row(o.storeId).onHold += riderShare - kept;
  }
  for (const b of await attributedBonuses({ deliveryPartnerId: rider })) row(b.storeId).earned += b.amount;

  // legacy requests (food_delivery_withdrawals) still count: approved = paid, pending = waiting
  const legacy = await FoodDeliveryWithdrawal.aggregate([
    { $match: { deliveryPartnerId: rider, status: { $in: ['approved', 'pending'] } } },
    { $group: { _id: '$status', total: { $sum: '$amount' } } },
  ]);
  let legacyLeft = legacy.reduce((n, l) => n + (Number(l.total) || 0), 0);

  const held = await heldBy({ kind: 'rider_withdrawal', payeeId: rider }, 'storeId');
  const stores = await FoodStore.find({ _id: { $in: [...byStore.keys()].map(oid) } }).select('storeName franchiseId').lean();
  const storeById = new Map(stores.map((s) => [String(s._id), s]));
  const list = [...byStore.values()]
    .map((b) => {
      const h = held.get(b.storeId) || { paid: 0, pending: 0 };
      return { ...b, paid: h.paid, pending: h.pending };
    })
    .sort((a, b) => (b.earned - b.paid - b.pending) - (a.earned - a.paid - a.pending));
  for (const b of list) {
    const take = Math.min(legacyLeft, Math.max(0, b.earned - b.paid - b.pending));
    b.paid += take;
    legacyLeft -= take;
  }
  return list.map((b) => ({
    storeId: b.storeId,
    storeName: storeById.get(b.storeId)?.storeName || 'Store',
    franchiseId: storeById.get(b.storeId)?.franchiseId ? String(storeById.get(b.storeId).franchiseId) : null,
    ...summary(b),
    keptFromCash: r2(b.keptFromCash),
  }));
}

/** What a franchise has paid the super admin (Pay to company / recorded at the office): completed payments only. */
async function franchisePaidToCompany(franchiseId) {
  const [row] = await FranchiseCashPayment.aggregate([
    { $match: { franchiseId: oid(franchiseId), status: 'Completed' } },
    { $group: { _id: null, sum: { $sum: '$amount' } } },
  ]);
  return r2(row?.sum || 0);
}

/**
 * The franchise's earnings from its stores' orders (before any payout):
 * { earned, onHold, revenue, commission, riderKeptCash, storeKeptCash, paidToCompany }.
 */
export async function franchiseEarnings(franchiseId, now = new Date()) {
  const stores = await FoodStore.find({ franchiseId: oid(franchiseId) }).select('_id').lean();
  const ids = stores.map((s) => s._id);
  const paidToCompany = await franchisePaidToCompany(franchiseId);
  const out = { earned: paidToCompany, onHold: 0, revenue: 0, commission: 0, riderKeptCash: 0, storeKeptCash: 0 };
  if (!ids.length) return { ...out, paidToCompany };
  const orders = await FoodOrder.find({ storeId: { $in: ids }, ...MONEY_ORDER_FILTER }).select(SPLIT_FIELDS).lean();
  const txs = await transactionsFor(orders.map((o) => o._id));
  for (const o of orders) {
    const s = splitOrder(o, txs.get(String(o._id)));
    if (!s.counted && !s.riderKeptCash && !s.storeKeptCash) continue;
    const at = settledAtOf(o);
    const isCleared = at ? now.getTime() - new Date(at).getTime() >= HOLD_MS : false;
    // franchiseDue: the franchise net minus the rider pay already kept out of the cash on a cash order
    if (isCleared) {
      out.earned += s.franchiseDue; out.revenue += s.franchiseRevenue; out.commission += s.commission;
      out.riderKeptCash += s.riderKeptCash; out.storeKeptCash += s.storeKeptCash;
    } else out.onHold += s.franchiseDue;
  }
  // bonuses the super admin gave riders of these stores: the franchise pays them, so the super admin owes them back
  const storeSet = new Set(ids.map(String));
  const riders = await FoodOrder.distinct('dispatch.deliveryPartnerId', { storeId: { $in: ids }, orderStatus: 'delivered' });
  if (riders.length) {
    for (const b of await attributedBonuses({ deliveryPartnerId: { $in: riders.filter(Boolean) } })) {
      if (storeSet.has(b.storeId)) out.earned += b.amount;
    }
  }
  return {
    earned: r2(out.earned), onHold: r2(out.onHold), revenue: r2(out.revenue), commission: r2(out.commission),
    riderKeptCash: r2(out.riderKeptCash), storeKeptCash: r2(out.storeKeptCash), paidToCompany,
  };
}

/** A franchise's balance with the platform: its revenue after commission, minus the platform's payouts to it. */
export async function franchiseBalance(franchiseId, now = new Date()) {
  const e = await franchiseEarnings(franchiseId, now);
  const held = (await heldBy({ kind: 'franchise_payout', payeeId: oid(franchiseId) })).get('null') || { paid: 0, pending: 0 };
  const s = summary({ earned: e.earned, onHold: e.onHold, ...held });
  return {
    ...s, revenue: e.revenue, commission: e.commission, riderKeptCash: e.riderKeptCash, storeKeptCash: e.storeKeptCash,
    paidToCompany: e.paidToCompany,
    // the franchise owes the super admin (cash its stores kept beat what it is owed): paid with Pay to company
    owedToCompany: r2(Math.max(0, -s.owedAfterPayouts)),
  };
}
