import mongoose from 'mongoose';
import { FoodOrder } from '../../orders/models/order.model.js';
import { FoodDeliveryCashDeposit } from '../../delivery/models/foodDeliveryCashDeposit.model.js';
import { FoodFranchise } from '../../franchise/models/franchise.model.js';
import { RiderGigBooking } from '../../gigs/models/gigBooking.model.js';
import { FranchiseCashPayment } from '../models/franchiseCashPayment.model.js';

// Cash flow: the rider's side of a cash (COD) order (client decision 2026-12-26, prepaid model "A").
//
//   1. On a cash order the rider collects the whole bill, KEEPS THEIR OWN PAY (order.riderEarning) out of it and owes
//      the super admin the rest:  payable = bill - rider's pay  (never below 0). Saved on the order at delivery
//      (order.cashSettlement, version 2); orders delivered before that have none: the rider owed the whole bill.
//   2. The delivery wallet is money the rider has put in with the super admin (recharges and "Pay to company"
//      payments, by Razorpay in the app or handed over at the office):
//        balance = everything paid in - payable on every delivered cash order - gig penalties
//        dues    = payable on version 2 cash orders + gig penalties - version 2 "Pay to company" payments   (still owed)
//        deposit = balance + dues                                                            (what the rider keeps in)
//   3. Prepaid rule: a rider takes a cash order only when the wallet covers what they will owe on it, counting the cash
//      orders they are carrying right now (accepted, not delivered) and the order's franchise minimum:
//        balance - carrying - franchise minimum >= this order's payable
//      So the super admin always holds the rider's money before the rider holds the customer's cash. Online orders
//      carry no cash: no wallet check (bank / UPI details are still needed).
//      Gig penalties (docs/gig-booking.md) are owed like a cash order's payable, so they are paid the same way.
//   4. Payments clear the oldest cash orders first (FIFO), so each order can show paid / pending; then the penalties.
// The payout side (the rider's pay on cash orders is not paid again; the franchise's payout is reduced by it) is in
// revenue/services/orderSplit.js and payouts/services/payoutBalance.service.js.

export const LEDGER_VERSION = 2;
// Paid at the door: cash, or a UPI QR the rider shows. The customer may still hand over cash for a QR order, so both
// count as a cash order for the wallet check (an online / wallet order never becomes cash: order-delivery.service.js).
export const PAY_ON_DELIVERY = ['cash', 'razorpay_qr'];
export const CANCELLED = ['cancelled_by_user', 'cancelled_by_store', 'cancelled_by_admin'];
const EPS = 0.005;
export const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const num = (v) => Math.max(0, Number(v) || 0);
const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || '')) && /^[a-f0-9]{24}$/i.test(String(v));
const oid = (v) => new mongoose.Types.ObjectId(String(v));

/** One cash order's split, worked out from the order (before delivery too): { collected, riderKept, payable }. */
export function cashSplitOf(order, riderShare) {
  const collected = r2(num(order?.pricing?.total));
  const pay = riderShare === undefined || riderShare === null ? num(order?.riderEarning) : num(riderShare);
  const riderKept = r2(Math.min(pay, collected));
  return { collected, riderKept, payable: r2(collected - riderKept) };
}

/** A delivered cash order's figures: as saved at delivery, or the old rule (whole bill owed) for older orders. */
export function cashFiguresOf(order) {
  const cs = order?.cashSettlement;
  if (cs && Number(cs.version) === LEDGER_VERSION) {
    return { collected: r2(cs.collected), riderKept: r2(cs.riderKept), payable: r2(cs.payable), legacy: false };
  }
  const collected = r2(num(order?.pricing?.total));
  return { collected, riderKept: 0, payable: collected, legacy: true };
}

/** The rider's pay they kept out of the cash on this order (0 for every other order). */
export const riderKeptOf = (order) => {
  const cs = order?.cashSettlement;
  return cs && Number(cs.version) === LEDGER_VERSION && order?.orderStatus === 'delivered' ? r2(cs.riderKept) : 0;
};

/** Delivered orders on which a rider holds the customer's cash (new rule, or older cash orders). */
export const DELIVERED_CASH = {
  orderStatus: 'delivered',
  $or: [
    { 'cashSettlement.version': LEDGER_VERSION },
    { 'cashSettlement.version': { $exists: false }, 'payment.method': 'cash' },
  ],
};
/** Cash orders a rider has accepted and not delivered yet: the cash they are about to collect. */
export const CARRYING_CASH = {
  'dispatch.status': 'accepted',
  orderStatus: { $nin: ['delivered', ...CANCELLED] },
  'payment.method': { $in: PAY_ON_DELIVERY },
};
export const isCashOrder = (order) => PAY_ON_DELIVERY.includes(String(order?.payment?.method || '').toLowerCase());

/**
 * Cash a store took at the counter for a pickup order (order.counterCash, written when the store hands it over). The
 * franchise keeps that cash, so the super admin's share of it (GST + platform fee + commission) is owed by the franchise:
 * it comes off the franchise payout (orderSplit.js franchiseDue), or the franchise pays it (Pay to company).
 */
export const counterCashOf = (order) => {
  const cc = order?.counterCash;
  return cc && order?.orderStatus === 'delivered' ? r2(cc.collected) : 0;
};

/**
 * A payment that was started (Razorpay checkout opened) and not finished within PENDING_MINUTES is closed as Expired:
 * no money came in, so it is not listed as waiting. If Razorpay still reports it paid later (webhook or verify), it is
 * completed then, so money is never lost. Run before any list of payments is read.
 */
export const PENDING_MINUTES = 30;
export async function expireStalePayments(now = new Date()) {
  const before = new Date(now.getTime() - PENDING_MINUTES * 60 * 1000);
  const filter = { status: 'Pending', createdAt: { $lt: before } };
  const set = { $set: { status: 'Expired', expiredAt: now } };
  await Promise.all([FoodDeliveryCashDeposit.updateMany(filter, set), FranchiseCashPayment.updateMany(filter, set)]);
}

const PAYABLE_EXPR = { $cond: [{ $eq: ['$cashSettlement.version', LEDGER_VERSION] }, { $ifNull: ['$cashSettlement.payable', 0] }, { $ifNull: ['$pricing.total', 0] }] };
const IS_V2 = { $eq: ['$cashSettlement.version', LEDGER_VERSION] };
const EXPECTED_PAYABLE_EXPR = {
  $max: [0, { $subtract: [{ $ifNull: ['$pricing.total', 0] }, { $min: [{ $ifNull: ['$riderEarning', 0] }, { $ifNull: ['$pricing.total', 0] }] }] }],
};

const emptyLedger = () => ({
  paidIn: 0, recharged: 0, settled: 0, cashCollected: 0, keptFromCash: 0, payableTotal: 0, newPayable: 0,
  penalties: 0, penaltyDue: 0, cashOrders: 0, carrying: 0, carryingOrders: 0, balance: 0, dues: 0, deposit: 0, capacity: 0,
});

/**
 * The cash ledgers of many riders: Map(riderId -> { paidIn, recharged, settled, cashCollected, keptFromCash,
 * payableTotal, newPayable, cashOrders, carrying, carryingOrders, balance, dues, deposit, capacity }).
 * capacity = balance - carrying: what the wallet still covers before any franchise minimum.
 * `excludeOrderId` leaves one order out of "carrying" (the order being checked).
 */
export async function riderLedgers(riderIds = [], { excludeOrderId = null } = {}) {
  const ids = [...new Set(riderIds.map(String))].filter(isId).map(oid);
  const out = new Map(ids.map((id) => [String(id), emptyLedger()]));
  if (!ids.length) return out;
  const carryingMatch = { 'dispatch.deliveryPartnerId': { $in: ids }, ...CARRYING_CASH };
  if (excludeOrderId && isId(excludeOrderId)) carryingMatch._id = { $ne: oid(excludeOrderId) };
  const [paid, cash, carrying, penalties] = await Promise.all([
    FoodDeliveryCashDeposit.aggregate([
      { $match: { deliveryPartnerId: { $in: ids }, status: 'Completed' } },
      {
        $group: {
          _id: '$deliveryPartnerId',
          paidIn: { $sum: { $ifNull: ['$amount', 0] } },
          recharged: { $sum: { $cond: [{ $eq: ['$purpose', 'wallet_recharge'] }, { $ifNull: ['$amount', 0] }, 0] } },
          settled: {
            $sum: {
              $cond: [
                { $and: [{ $eq: ['$purpose', 'cod_settlement'] }, { $eq: ['$ledgerVersion', LEDGER_VERSION] }] },
                { $ifNull: ['$amount', 0] }, 0,
              ],
            },
          },
        },
      },
    ]),
    FoodOrder.aggregate([
      { $match: { 'dispatch.deliveryPartnerId': { $in: ids }, ...DELIVERED_CASH } },
      {
        $group: {
          _id: '$dispatch.deliveryPartnerId',
          payableTotal: { $sum: PAYABLE_EXPR },
          newPayable: { $sum: { $cond: [IS_V2, { $ifNull: ['$cashSettlement.payable', 0] }, 0] } },
          cashCollected: { $sum: { $cond: [IS_V2, { $ifNull: ['$cashSettlement.collected', 0] }, { $ifNull: ['$pricing.total', 0] }] } },
          keptFromCash: { $sum: { $cond: [IS_V2, { $ifNull: ['$cashSettlement.riderKept', 0] }, 0] } },
          cashOrders: { $sum: 1 },
        },
      },
    ]),
    FoodOrder.aggregate([
      { $match: carryingMatch },
      { $group: { _id: '$dispatch.deliveryPartnerId', carrying: { $sum: EXPECTED_PAYABLE_EXPR }, carryingOrders: { $sum: 1 } } },
    ]),
    RiderGigBooking.aggregate([
      { $match: { riderId: { $in: ids }, 'penalty.status': 'charged' } },
      { $group: { _id: '$riderId', total: { $sum: '$penalty.amount' } } },
    ]),
  ]);
  for (const p of paid) Object.assign(out.get(String(p._id)), { paidIn: r2(p.paidIn), recharged: r2(p.recharged), settled: r2(p.settled) });
  for (const c of cash) {
    Object.assign(out.get(String(c._id)), {
      payableTotal: r2(c.payableTotal), newPayable: r2(c.newPayable), cashCollected: r2(c.cashCollected),
      keptFromCash: r2(c.keptFromCash), cashOrders: c.cashOrders,
    });
  }
  for (const c of carrying) Object.assign(out.get(String(c._id)), { carrying: r2(c.carrying), carryingOrders: c.carryingOrders });
  for (const p of penalties) out.get(String(p._id)).penalties = r2(p.total);
  for (const v of out.values()) {
    v.balance = r2(v.paidIn - v.payableTotal - v.penalties);
    v.dues = r2(Math.max(0, v.newPayable + v.penalties - v.settled));
    v.penaltyDue = r2(Math.min(v.penalties, v.dues));   // cash orders are cleared first
    v.deposit = r2(v.balance + v.dues);
    v.capacity = r2(v.balance - v.carrying);
  }
  return out;
}

export async function franchiseMinBalance(franchiseId) {
  if (!isId(franchiseId)) return 0;
  const f = await FoodFranchise.findById(franchiseId).select('riderWalletMinBalance').lean();
  return Math.max(0, Number(f?.riderWalletMinBalance) || 0);
}

/**
 * What the rider sees and what the panels show: the ledger plus the rule for one franchise.
 *   cashOrderLimit     the most a cash order may leave the rider owing and still be accepted now
 *   canTakeCashOrders  the wallet covers at least a cash order on which nothing is owed
 *   shortBy            what to add before any cash order can be taken
 * `codCollected` (the payable on delivered cash orders) and `canAccept` keep the names older screens read.
 */
export function walletView(ledger, minBalance = 0) {
  const l = ledger || emptyLedger();
  const min = r2(Math.max(0, Number(minBalance) || 0));
  const room = r2(l.capacity - min);
  return {
    paidIn: l.paidIn,
    recharged: l.recharged,
    settled: l.settled,
    codCollected: l.payableTotal,
    cashCollected: l.cashCollected,
    keptFromCash: l.keptFromCash,
    balance: l.balance,
    dues: l.dues,
    penalties: l.penalties,
    penaltyDue: l.penaltyDue,
    deposit: l.deposit,
    carrying: l.carrying,
    carryingOrders: l.carryingOrders,
    minBalance: min,
    cashOrderLimit: r2(Math.max(0, room)),
    canTakeCashOrders: room >= -EPS,
    canAccept: room >= -EPS,
    shortBy: r2(Math.max(0, -room)),
  };
}

export async function riderWallet(riderId, franchiseId = null, opts = {}) {
  const [ledgers, min] = await Promise.all([riderLedgers([riderId], opts), franchiseMinBalance(franchiseId)]);
  return walletView(ledgers.get(String(riderId)), min);
}

/** Whether a wallet view covers this cash order: { ok, payable, shortBy }. */
export function coversOrder(view, order) {
  const { payable } = cashSplitOf(order);
  const room = r2(view.cashOrderLimit - view.shortBy);   // balance - carrying - minimum (below 0 when short)
  const ok = payable <= room + EPS;
  return { ok, payable, shortBy: ok ? 0 : r2(payable - room) };
}

/**
 * Each rider's version 2 cash orders, oldest first, with how much of each their "Pay to company" payments have
 * cleared: Map(riderId -> { settled, orders: [{ ...order, figures, paidOff, status }] }).
 * status: paid | part_paid | pending | nothing_due.
 */
export async function riderOrdersFifo(riderIds = []) {
  const ids = [...new Set(riderIds.map(String))].filter(isId).map(oid);
  const out = new Map(ids.map((id) => [String(id), { settled: 0, orders: [] }]));
  if (!ids.length) return out;
  const [orders, ledgers] = await Promise.all([
    FoodOrder.find({ 'dispatch.deliveryPartnerId': { $in: ids }, orderStatus: 'delivered', 'cashSettlement.version': LEDGER_VERSION })
      .select('orderId order_id storeId franchiseId dispatch.deliveryPartnerId cashSettlement pricing.total riderEarning deliveryState.deliveredAt createdAt orderStatus')
      .sort({ 'deliveryState.deliveredAt': 1, createdAt: 1 })
      .lean(),
    riderLedgers(ids),
  ]);
  const left = new Map(ids.map((id) => [String(id), ledgers.get(String(id))?.settled || 0]));
  for (const id of ids) out.get(String(id)).settled = ledgers.get(String(id))?.settled || 0;
  for (const o of orders) {
    const rid = String(o.dispatch.deliveryPartnerId);
    const f = cashFiguresOf(o);
    const have = left.get(rid) || 0;
    const paidOff = r2(Math.min(have, f.payable));
    left.set(rid, r2(have - paidOff));
    const status = f.payable <= EPS ? 'nothing_due' : paidOff >= f.payable - EPS ? 'paid' : paidOff > EPS ? 'part_paid' : 'pending';
    out.get(rid).orders.push({ ...o, figures: f, paidOff, status });
  }
  return out;
}
