import mongoose from 'mongoose';
import { FoodOrder } from '../../orders/models/order.model.js';
import { FoodStore } from '../../store/models/store.model.js';
import { FoodFranchise } from '../../franchise/models/franchise.model.js';
import { FoodDeliveryPartner } from '../../delivery/models/deliveryPartner.model.js';
import { FoodDeliveryCashDeposit } from '../../delivery/models/foodDeliveryCashDeposit.model.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../../../../core/auth/errors.js';
import { managerStore, franchiseOf } from '../../payouts/services/payout.service.js';
import { maskPhone } from '../../store/services/storeCrm.service.js';
import { RiderGigBooking } from '../../gigs/models/gigBooking.model.js';
import { FranchiseCashPayment } from '../models/franchiseCashPayment.model.js';
import { splitOrder, SPLIT_FIELDS } from '../../revenue/services/orderSplit.js';
import {
  LEDGER_VERSION, CARRYING_CASH, DELIVERED_CASH, r2, cashSplitOf, riderLedgers, riderOrdersFifo, riderWallet, walletView,
  franchiseMinBalance, expireStalePayments,
} from './cashLedger.service.js';
import { franchiseCompanyAccount, assertReferenceUnused } from './franchiseCashPayment.service.js';

// Cash flow pages (client decision 2026-12-26; the rules are in cashLedger.service.js). Every panel reads the same
// orders and the same FIFO, and sees only what it needs:
//   rider        their wallet, dues, the cash orders they can take, each cash order (collected / kept / to pay / paid?)
//                and their payments
//   store        its cash orders: rider, collected, rider kept, to pay, paid to the company or pending; cash being
//                carried now. No wallet balances, no commission.
//   franchise    the same for all its stores, by store and by rider (dues on ITS orders only), and the rider pay kept
//                out of the cash that is taken off its payout
//   super admin  everything: every rider's wallet, dues and how old they are, payments (app and office), by franchise;
//                records cash handed over at the office
// The scope always comes from the token. Only orders delivered under the cash flow rule (order.cashSettlement) are
// listed: older cash orders still count in each rider's wallet balance.
//
// Cash at the counter (2026-12-28): pickup orders paid in cash at the store (order.counterCash). The store keeps the
// cash; the super admin's share of it comes off the franchise payout, and when the franchise owes more than it is owed
// it pays the rest (franchiseCashPayment.service.js). Store: what it took. Franchise: what it took, its share, the
// company's share, and Pay to company. Super admin: every franchise's counter cash, what each owes, payments.

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || '')) && /^[a-f0-9]{24}$/i.test(String(v));
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const roleOf = (u) => String(u?.role || '').trim().replace(/-/g, '_').toUpperCase();
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const REF_RE = /^[A-Za-z0-9][A-Za-z0-9 \-/]{3,39}$/;
const STATUSES = ['paid', 'pending'];
const ref = (o) => o.orderId || o.order_id || String(o._id);
const deliveredAtOf = (o) => o?.deliveryState?.deliveredAt || o?.updatedAt || o?.createdAt || null;

function rangeOf(q = {}) {
  const now = new Date();
  const from = DATE_RE.test(String(q.from || '')) ? new Date(`${q.from}T00:00:00`) : new Date(now.getFullYear(), now.getMonth(), 1);
  const to = DATE_RE.test(String(q.to || '')) ? new Date(`${q.to}T23:59:59.999`) : now;
  return { from, to };
}

function paginate(rows, q = {}) {
  const page = Math.max(1, parseInt(q.page, 10) || 1);
  const limit = Math.min(200, Math.max(1, parseInt(q.limit, 10) || 50));
  return { page, limit, total: rows.length, pages: Math.max(1, Math.ceil(rows.length / limit)), rows: rows.slice((page - 1) * limit, page * limit) };
}

const sumRows = (rows) => {
  const t = { orders: rows.length, collected: 0, riderKept: 0, payable: 0, paid: 0, pending: 0 };
  for (const r of rows) { t.collected += r.collected; t.riderKept += r.riderKept; t.payable += r.payable; t.paid += r.paid; t.pending += r.pending; }
  return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, k === 'orders' ? v : r2(v)]));
};

const groupBy = (rows, keyOf, init) => {
  const map = new Map();
  for (const r of rows) {
    const k = keyOf(r);
    if (!map.has(k)) map.set(k, { ...init(r), orders: 0, collected: 0, riderKept: 0, payable: 0, paid: 0, pending: 0 });
    const g = map.get(k);
    g.orders += 1; g.collected += r.collected; g.riderKept += r.riderKept; g.payable += r.payable; g.paid += r.paid; g.pending += r.pending;
  }
  return [...map.values()].map((g) => Object.fromEntries(Object.entries(g).map(([k, v]) => [k, typeof v === 'number' && k !== 'orders' ? r2(v) : v])));
};

/** Names for riders, stores and franchises. */
async function namesFor({ riderIds = [], storeIds = [], franchiseIds = [] }) {
  const ids = (list) => [...new Set(list.map(String))].filter(isId).map(oid);
  const [riders, stores] = await Promise.all([
    riderIds.length ? FoodDeliveryPartner.find({ _id: { $in: ids(riderIds) } }).select('name phone franchiseId status').lean() : [],
    storeIds.length ? FoodStore.find({ _id: { $in: ids(storeIds) } }).select('storeName franchiseId').lean() : [],
  ]);
  const allFranchises = [...franchiseIds, ...stores.map((s) => s.franchiseId), ...riders.map((r) => r.franchiseId)].filter(Boolean);
  const franchises = allFranchises.length ? await FoodFranchise.find({ _id: { $in: ids(allFranchises) } }).select('name companyName').lean() : [];
  return {
    rider: new Map(riders.map((r) => [String(r._id), r])),
    store: new Map(stores.map((s) => [String(s._id), s])),
    franchise: new Map(franchises.map((f) => [String(f._id), f.name || f.companyName || 'Franchise'])),
  };
}

/**
 * The cash orders matching `scope` (a FoodOrder filter) delivered in the range, each with its paid / pending state from
 * the rider's FIFO. -> [{ id, orderId, deliveredAt, storeId, franchiseId, riderId, collected, riderKept, payable, paid,
 * pending, status }] newest first.
 */
async function cashRows(scope, q) {
  const { from, to } = rangeOf(q);
  const orders = await FoodOrder.find({
    ...scope, orderStatus: 'delivered', 'cashSettlement.version': LEDGER_VERSION,
    'deliveryState.deliveredAt': { $gte: from, $lte: to },
  }).select('_id dispatch.deliveryPartnerId').lean();
  const riderIds = [...new Set(orders.map((o) => String(o.dispatch?.deliveryPartnerId || '')).filter(isId))];
  const fifo = await riderOrdersFifo(riderIds);
  const wanted = new Set(orders.map((o) => String(o._id)));
  let rows = [];
  for (const [riderId, f] of fifo) {
    for (const o of f.orders) {
      if (!wanted.has(String(o._id))) continue;
      rows.push({
        id: String(o._id), orderId: ref(o), deliveredAt: deliveredAtOf(o), storeId: o.storeId ? String(o.storeId) : null,
        franchiseId: o.franchiseId ? String(o.franchiseId) : null, riderId,
        collected: o.figures.collected, riderKept: o.figures.riderKept, payable: o.figures.payable,
        paid: o.paidOff, pending: r2(o.figures.payable - o.paidOff), status: o.status,
      });
    }
  }
  if (isId(q.riderId)) rows = rows.filter((r) => r.riderId === String(q.riderId));
  if (STATUSES.includes(String(q.status))) {
    rows = rows.filter((r) => (q.status === 'paid' ? ['paid', 'nothing_due'].includes(r.status) : ['pending', 'part_paid'].includes(r.status)));
  }
  rows.sort((a, b) => new Date(b.deliveredAt) - new Date(a.deliveredAt));
  return { rows, range: { from, to } };
}

/**
 * Pickup orders paid in cash at the counter in `scope`, delivered (handed over) in the range, newest first:
 * [{ id, orderId, deliveredAt, storeId, collected, franchiseKeeps, forCompany }]. forCompany is the super admin's
 * share (GST + platform fee + commission; the whole bill on a refunded order).
 */
async function counterRows(scope, q) {
  const { from, to } = rangeOf(q);
  const orders = await FoodOrder.find({
    ...scope, orderStatus: 'delivered', 'counterCash.collected': { $gt: 0 }, 'deliveryState.deliveredAt': { $gte: from, $lte: to },
  }).select(`${SPLIT_FIELDS} customerName`).sort({ 'deliveryState.deliveredAt': -1 }).lean();
  return orders.map((o) => {
    const s = splitOrder(o);
    const collected = r2(o.counterCash.collected);
    const forCompany = r2(Math.min(collected, Math.max(0, -(s.franchiseDue + s.riderKeptCash))));
    return {
      id: String(o._id), orderId: ref(o), deliveredAt: deliveredAtOf(o), storeId: o.storeId ? String(o.storeId) : null,
      customerName: o.customerName || '', collected, franchiseKeeps: r2(collected - forCompany), forCompany,
    };
  });
}

const sumCounter = (rows) => {
  const t = { orders: rows.length, collected: 0, franchiseKeeps: 0, forCompany: 0 };
  for (const r of rows) { t.collected += r.collected; t.franchiseKeeps += r.franchiseKeeps; t.forCompany += r.forCompany; }
  return { orders: t.orders, collected: r2(t.collected), franchiseKeeps: r2(t.franchiseKeeps), forCompany: r2(t.forCompany) };
};

/** Cash orders being carried right now in `scope`: { orders, collect, payable }. */
async function carryingNow(scope) {
  const orders = await FoodOrder.find({ ...scope, ...CARRYING_CASH, 'dispatch.deliveryPartnerId': { $ne: null } })
    .select('orderId order_id pricing.total riderEarning dispatch.deliveryPartnerId orderStatus storeId').lean();
  const t = { orders: orders.length, collect: 0, payable: 0 };
  for (const o of orders) { const s = cashSplitOf(o); t.collect += s.collected; t.payable += s.payable; }
  return { orders: t.orders, collect: r2(t.collect), payable: r2(t.payable), list: orders };
}

const riderLabel = (names, id, { fullPhone }) => {
  const r = names.rider.get(String(id));
  return { name: r?.name || 'Rider', phone: fullPhone ? r?.phone || '' : maskPhone(r?.phone) };
};

// ----- delivery partner -----------------------------------------------------------------------------------------------

/** GET /food/delivery/cash-flow : the rider's own wallet, cash orders and payments. */
export async function riderCashFlow(user) {
  if (roleOf(user) !== 'DELIVERY_PARTNER' || !isId(user.userId)) throw new ForbiddenError('Only the delivery partner can see this.');
  const riderId = String(user.userId);
  const partner = await FoodDeliveryPartner.findById(riderId).select('franchiseId').lean();
  if (!partner) throw new NotFoundError('Delivery partner not found');
  await expireStalePayments();
  const [wallet, fifo, carrying, payments] = await Promise.all([
    riderWallet(riderId, partner.franchiseId || null),
    riderOrdersFifo([riderId]),
    carryingNow({ 'dispatch.deliveryPartnerId': oid(riderId) }),
    // a payment started and not finished is closed as Expired after 30 minutes: no money came in, so it is not listed
    FoodDeliveryCashDeposit.find({ deliveryPartnerId: oid(riderId), status: { $ne: 'Expired' } })
      .sort({ createdAt: -1 }).limit(50).select('amount purpose status source paymentMethod razorpayPaymentId reference createdAt').lean(),
  ]);
  const own = fifo.get(riderId)?.orders || [];
  const storeNames = await namesFor({ storeIds: own.map((o) => o.storeId).filter(Boolean) });
  const orders = own.slice().reverse().slice(0, 100).map((o) => ({
    id: String(o._id), orderId: ref(o), deliveredAt: deliveredAtOf(o),
    storeName: storeNames.store.get(String(o.storeId))?.storeName || '',
    collected: o.figures.collected, riderKept: o.figures.riderKept, payable: o.figures.payable,
    paid: o.paidOff, pending: r2(o.figures.payable - o.paidOff), status: o.status,
  }));
  return {
    wallet,
    // the Pay button: what to pay now (the dues), and how much more a recharge would need for any cash order
    pay: { dues: wallet.dues, canPay: wallet.dues > 0, rechargeAtLeast: wallet.shortBy },
    carrying: { orders: carrying.orders, collect: carrying.collect, payable: carrying.payable },
    orders,
    payments: payments.map((d) => ({
      id: String(d._id), amount: r2(d.amount), purpose: d.purpose || 'cod_settlement', status: d.status, source: d.source || 'app',
      method: d.paymentMethod || '', reference: d.reference || d.razorpayPaymentId || '', date: d.createdAt,
    })),
  };
}

// ----- store manager --------------------------------------------------------------------------------------------------

/** GET /food/store/cash-flow : the store's cash orders, by rider, and the cash being carried now. */
export async function storeCashFlow(user, q = {}) {
  const store = await managerStore(user);
  const scope = { storeId: oid(store._id) };
  const [{ rows, range }, carrying, counter] = await Promise.all([cashRows(scope, q), carryingNow(scope), counterRows(scope, q)]);
  const names = await namesFor({ riderIds: [...rows.map((r) => r.riderId), ...carrying.list.map((o) => o.dispatch.deliveryPartnerId)] });
  const label = (id) => riderLabel(names, id, { fullPhone: true });
  const p = paginate(rows, q);
  return {
    range,
    store: { id: String(store._id), name: store.storeName },
    totals: sumRows(rows),
    carrying: {
      orders: carrying.orders, collect: carrying.collect, payable: carrying.payable,
      list: carrying.list.map((o) => ({ id: String(o._id), orderId: ref(o), rider: label(o.dispatch.deliveryPartnerId), status: o.orderStatus, ...cashSplitOf(o) })),
    },
    byRider: groupBy(rows, (r) => r.riderId, (r) => ({ riderId: r.riderId, rider: label(r.riderId) })).sort((a, b) => b.pending - a.pending),
    rows: p.rows.map((r) => ({ ...r, rider: label(r.riderId) })),
    page: p.page, pages: p.pages, total: p.total,
    // pickup orders the customer paid in cash at the counter: the store keeps the cash (the franchise settles the
    // company's share; the store sees only what it took)
    counter: {
      totals: { orders: counter.length, collected: sumCounter(counter).collected },
      rows: counter.slice(0, 100).map((r) => ({ id: r.id, orderId: r.orderId, deliveredAt: r.deliveredAt, customerName: r.customerName, collected: r.collected })),
    },
  };
}

// ----- franchise admin ------------------------------------------------------------------------------------------------

/** GET /food/franchise/cash-flow : all the franchise's stores; dues of each rider on this franchise's orders only. */
export async function franchiseCashFlow(user, q = {}) {
  const franchise = await franchiseOf(user);
  const stores = await FoodStore.find({ franchiseId: oid(franchise._id) }).select('storeName').lean();
  const pick = isId(q.storeId) ? stores.filter((s) => String(s._id) === String(q.storeId)) : stores;
  const scope = { storeId: { $in: pick.map((s) => s._id) } };
  await expireStalePayments();
  const [{ rows, range }, carrying, counter, company] = await Promise.all([
    pick.length ? cashRows(scope, q) : { rows: [], range: rangeOf(q) },
    pick.length ? carryingNow(scope) : { orders: 0, collect: 0, payable: 0, list: [] },
    pick.length ? counterRows(scope, q) : [],
    franchiseCompanyAccount(franchise._id),
  ]);
  const names = await namesFor({ riderIds: [...rows.map((r) => r.riderId), ...carrying.list.map((o) => o.dispatch.deliveryPartnerId)] });
  const label = (id) => riderLabel(names, id, { fullPhone: false });
  const storeName = new Map(stores.map((s) => [String(s._id), s.storeName]));
  const p = paginate(rows, q);
  const totals = sumRows(rows);
  return {
    range,
    stores: stores.map((s) => ({ id: String(s._id), name: s.storeName })),
    totals,
    // the rider pay kept out of the cash: the franchise owes it to its riders, so it is taken off the franchise payout
    payoutEffect: { riderKeptCash: totals.riderKept, note: 'Riders kept their pay out of the cash on these orders. It is not paid to them again, and it comes off what the super admin pays you.' },
    carrying: {
      orders: carrying.orders, collect: carrying.collect, payable: carrying.payable,
      list: carrying.list.map((o) => ({ id: String(o._id), orderId: ref(o), storeName: storeName.get(String(o.storeId)) || '', rider: label(o.dispatch.deliveryPartnerId), status: o.orderStatus, ...cashSplitOf(o) })),
    },
    byStore: groupBy(rows, (r) => r.storeId, (r) => ({ storeId: r.storeId, name: storeName.get(String(r.storeId)) || 'Store' })).sort((a, b) => b.collected - a.collected),
    byRider: groupBy(rows, (r) => r.riderId, (r) => ({ riderId: r.riderId, rider: label(r.riderId) })).sort((a, b) => b.pending - a.pending),
    rows: p.rows.map((r) => ({ ...r, storeName: storeName.get(String(r.storeId)) || '', rider: label(r.riderId) })),
    page: p.page, pages: p.pages, total: p.total,
    // pickup orders paid in cash at the counter (range): the stores kept the cash; the company's share of it
    counter: {
      totals: sumCounter(counter),
      byStore: counterByStore(counter, storeName),
      rows: counter.slice(0, 100).map((r) => ({ ...r, storeName: storeName.get(String(r.storeId)) || '' })),
    },
    // all time, the whole franchise: what it owes the company after netting against its payouts, and Pay to company
    company,
  };
}

const counterByStore = (rows, storeName) => {
  const map = new Map();
  for (const r of rows) {
    const k = String(r.storeId || '');
    if (!map.has(k)) map.set(k, { storeId: r.storeId, name: storeName.get(k) || 'Store', orders: 0, collected: 0, franchiseKeeps: 0, forCompany: 0 });
    const g = map.get(k);
    g.orders += 1; g.collected += r.collected; g.franchiseKeeps += r.franchiseKeeps; g.forCompany += r.forCompany;
  }
  return [...map.values()].map((g) => ({ ...g, collected: r2(g.collected), franchiseKeeps: r2(g.franchiseKeeps), forCompany: r2(g.forCompany) }))
    .sort((a, b) => b.collected - a.collected);
};

// ----- super admin ----------------------------------------------------------------------------------------------------

const assertSuperAdmin = (user) => {
  if (!['SUPERADMIN', 'SUPER_ADMIN'].includes(roleOf(user))) throw new ForbiddenError('Only the super admin can see this.');
};

/** Every rider who has ever held cash, paid money in or been charged a gig penalty. */
async function cashRiderIds() {
  const [fromOrders, fromDeposits, fromPenalties] = await Promise.all([
    FoodOrder.distinct('dispatch.deliveryPartnerId', DELIVERED_CASH),
    FoodDeliveryCashDeposit.distinct('deliveryPartnerId', { status: 'Completed' }),
    RiderGigBooking.distinct('riderId', { 'penalty.status': 'charged' }),
  ]);
  return [...new Set([...fromOrders, ...fromDeposits, ...fromPenalties].filter(Boolean).map(String))].filter(isId);
}

/** All time: what riders still owe the super admin from cash orders (after keeping their pay). */
export async function cashWithRiders() {
  const ledgers = await riderLedgers(await cashRiderIds());
  let dues = 0; let riders = 0; let negative = 0;
  for (const l of ledgers.values()) {
    if (l.dues > 0) { dues += l.dues; riders += 1; }
    if (l.balance < 0) negative += -l.balance;
  }
  return { dues: r2(dues), riders, walletsBelowZero: r2(negative) };
}

/** GET /food/admin/cash-flow : riders' wallets and dues, payments, cash orders by franchise. */
export async function platformCashFlow(user, q = {}) {
  assertSuperAdmin(user);
  const scope = {};
  if (isId(q.storeId)) scope.storeId = oid(q.storeId);
  else if (isId(q.franchiseId)) scope.storeId = { $in: (await FoodStore.find({ franchiseId: oid(q.franchiseId) }).select('_id').lean()).map((s) => s._id) };

  await expireStalePayments();
  const riderIds = await cashRiderIds();
  const [{ rows, range }, carrying, ledgers, fifo, payments, counter, franchiseAccounts, franchisePayments] = await Promise.all([
    cashRows(scope, q),
    carryingNow(scope),
    riderLedgers(riderIds),
    riderOrdersFifo(riderIds),
    FoodDeliveryCashDeposit.find({ status: 'Completed' }).sort({ createdAt: -1 }).limit(50)
      .select('deliveryPartnerId amount purpose source paymentMethod razorpayPaymentId reference adminName adminNote createdAt').lean(),
    counterRows(scope, q),
    counterFranchiseAccounts(q),
    FranchiseCashPayment.find({ status: 'Completed', ...(isId(q.franchiseId) ? { franchiseId: oid(q.franchiseId) } : {}) })
      .sort({ completedAt: -1, createdAt: -1 }).limit(50).lean(),
  ]);
  const names = await namesFor({
    riderIds: [...riderIds, ...payments.map((d) => d.deliveryPartnerId), ...carrying.list.map((o) => o.dispatch.deliveryPartnerId)],
    storeIds: [...rows, ...counter].map((r) => r.storeId).filter(Boolean),
    franchiseIds: [...franchiseAccounts.map((f) => f.franchiseId), ...franchisePayments.map((p) => p.franchiseId)],
  });
  const label = (id) => riderLabel(names, id, { fullPhone: true });
  const franchiseOfStore = (sid) => String(names.store.get(String(sid))?.franchiseId || '');

  const mins = new Map();
  const minOf = async (fid) => { if (!mins.has(fid)) mins.set(fid, await franchiseMinBalance(fid || null)); return mins.get(fid); };
  let riders = [];
  for (const id of riderIds) {
    const doc = names.rider.get(id);
    if (isId(q.franchiseId) && String(doc?.franchiseId || '') !== String(q.franchiseId)) continue;
    const view = walletView(ledgers.get(id), await minOf(String(doc?.franchiseId || '')));
    const oldest = (fifo.get(id)?.orders || []).find((o) => ['pending', 'part_paid'].includes(o.status));
    riders.push({
      riderId: id, ...label(id), status: doc?.status || '', franchiseName: names.franchise.get(String(doc?.franchiseId || '')) || 'Shared fleet',
      deposit: view.deposit, dues: view.dues, penaltyDue: view.penaltyDue, balance: view.balance, carrying: view.carrying, cashOrderLimit: view.cashOrderLimit,
      canTakeCashOrders: view.canTakeCashOrders, keptFromCash: view.keptFromCash, cashCollected: view.cashCollected,
      oldestPendingAt: oldest ? deliveredAtOf(oldest) : null,
    });
  }
  riders = riders.sort((a, b) => b.dues - a.dues || a.balance - b.balance);
  const p = paginate(rows, q);
  const totals = sumRows(rows);
  return {
    range,
    totals,
    outstanding: {
      dues: r2(riders.reduce((n, r) => n + r.dues, 0)),
      ridersOwing: riders.filter((r) => r.dues > 0).length,
      walletsBelowZero: r2(riders.reduce((n, r) => n + Math.max(0, -r.balance), 0)),
      deposits: r2(riders.reduce((n, r) => n + Math.max(0, r.deposit), 0)),
      // franchises whose stores kept more counter cash than the company owes them
      franchisesOwe: r2(franchiseAccounts.reduce((n, f) => n + f.owedToCompany, 0)),
      franchisesOwing: franchiseAccounts.filter((f) => f.owedToCompany > 0).length,
    },
    carrying: {
      orders: carrying.orders, collect: carrying.collect, payable: carrying.payable,
      list: carrying.list.map((o) => ({ id: String(o._id), orderId: ref(o), rider: label(o.dispatch.deliveryPartnerId), status: o.orderStatus, ...cashSplitOf(o) })),
    },
    byFranchise: groupBy(rows, (r) => franchiseOfStore(r.storeId), (r) => ({ franchiseId: franchiseOfStore(r.storeId) || null, name: names.franchise.get(franchiseOfStore(r.storeId)) || 'No franchise' }))
      .sort((a, b) => b.collected - a.collected),
    riders,
    payments: payments.map((d) => ({
      id: String(d._id), rider: label(d.deliveryPartnerId), riderId: String(d.deliveryPartnerId), amount: r2(d.amount), purpose: d.purpose || 'cod_settlement',
      source: d.source || 'app', method: d.paymentMethod || '', reference: d.reference || d.razorpayPaymentId || '', by: d.adminName || '', note: d.adminNote || '', date: d.createdAt,
    })),
    rows: p.rows.map((r) => ({ ...r, rider: label(r.riderId), storeName: names.store.get(String(r.storeId))?.storeName || '', franchiseName: names.franchise.get(franchiseOfStore(r.storeId)) || '' })),
    page: p.page, pages: p.pages, total: p.total,
    // cash taken at store counters (pickup orders): in the range, and what each franchise owes the company (all time)
    counter: {
      totals: sumCounter(counter),
      rows: counter.slice(0, 100).map((r) => ({ ...r, storeName: names.store.get(String(r.storeId))?.storeName || '', franchiseName: names.franchise.get(franchiseOfStore(r.storeId)) || '' })),
    },
    franchises: franchiseAccounts
      .filter((f) => !isId(q.franchiseId) || f.franchiseId === String(q.franchiseId))
      .map((f) => {
        const inRange = counter.filter((r) => franchiseOfStore(r.storeId) === f.franchiseId);
        const t = sumCounter(inRange);
        return { ...f, name: names.franchise.get(f.franchiseId) || 'Franchise', counterOrders: t.orders, counterCollected: t.collected, counterForCompany: t.forCompany };
      })
      .sort((a, b) => b.owedToCompany - a.owedToCompany || b.counterCollected - a.counterCollected),
    franchisePayments: franchisePayments.map((d) => ({
      id: String(d._id), franchiseId: String(d.franchiseId), franchiseName: names.franchise.get(String(d.franchiseId)) || 'Franchise',
      amount: r2(d.amount), source: d.source || 'app', method: d.method || '', reference: d.reference || d.razorpayPaymentId || '',
      by: d.source === 'office' ? d.adminName || '' : d.paidByName || '', note: d.note || '', date: d.completedAt || d.createdAt,
    })),
  };
}

/**
 * Every franchise that took cash at a counter or paid the company: where it stands with the company (all time).
 * [{ franchiseId, owedToCompany, available, onHold, storeKeptCash, paidToCompany }]
 */
async function counterFranchiseAccounts() {
  const storeIds = await FoodOrder.distinct('storeId', { orderStatus: 'delivered', 'counterCash.collected': { $gt: 0 } });
  const [fromStores, fromPayments] = await Promise.all([
    storeIds.length ? FoodStore.distinct('franchiseId', { _id: { $in: storeIds } }) : [],
    FranchiseCashPayment.distinct('franchiseId', { status: 'Completed' }),
  ]);
  const ids = [...new Set([...fromStores, ...fromPayments].filter(Boolean).map(String))].filter(isId);
  const out = [];
  for (const id of ids) {
    const a = await franchiseCompanyAccount(id, { payments: 0 });
    out.push({ franchiseId: id, owedToCompany: a.owedToCompany, available: a.available, onHold: a.onHold, storeKeptCash: a.storeKeptCash, paidToCompany: a.paidToCompany });
  }
  return out;
}

/**
 * POST /food/admin/cash-flow/riders/:riderId/receipts : the super admin records money a rider handed over at the office
 * (cash, bank transfer or UPI). Pay to company (default) is at most the rider's dues; a deposit can be any amount.
 * The receipt number / UTR is never reused.
 */
export async function recordOfficeReceipt(user, riderId, body = {}) {
  assertSuperAdmin(user);
  if (!isId(riderId)) throw new NotFoundError('Delivery partner not found');
  const rider = await FoodDeliveryPartner.findById(riderId).select('name franchiseId').lean();
  if (!rider) throw new NotFoundError('Delivery partner not found');
  const purpose = body.purpose === 'wallet_recharge' ? 'wallet_recharge' : 'cod_settlement';
  const amount = Math.round(Number(body.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount < 1) throw new ValidationError('Enter the amount received (at least ₹1).');
  if (amount > 500000) throw new ValidationError('At most ₹5,00,000 at a time.');
  const method = String(body.method || '');
  if (!['cash', 'bank_transfer', 'upi'].includes(method)) throw new ValidationError('Choose how it was paid: cash, bank transfer or UPI.');
  const reference = String(body.reference || '').trim();
  if (!REF_RE.test(reference)) throw new ValidationError(method === 'cash' ? 'Enter the cash receipt number (4 to 40 letters or digits).' : 'Enter the UTR / transaction reference (4 to 40 letters or digits).');
  await assertReferenceUnused(reference);
  if (purpose === 'cod_settlement') {
    const w = await riderWallet(riderId, rider.franchiseId || null);
    if (!(w.dues > 0)) throw new ValidationError(`${rider.name || 'This rider'} owes the company nothing. Record it as a wallet deposit instead.`);
    if (amount > w.dues + 0.005) throw new ValidationError(`${rider.name || 'This rider'} owes ₹${w.dues.toFixed(2)}. Record at most that, or record the rest as a wallet deposit.`);
  }
  const deposit = await FoodDeliveryCashDeposit.create({
    deliveryPartnerId: rider._id, amount, purpose, status: 'Completed', paymentMethod: method, ledgerVersion: LEDGER_VERSION,
    source: 'office', reference, adminId: isId(user.userId) ? oid(user.userId) : undefined, adminName: user.name || user.email || 'Super admin',
    adminNote: String(body.note || '').trim().slice(0, 300),
  });
  return { receipt: { id: String(deposit._id), amount, purpose, method, reference }, wallet: await riderWallet(riderId, rider.franchiseId || null) };
}
