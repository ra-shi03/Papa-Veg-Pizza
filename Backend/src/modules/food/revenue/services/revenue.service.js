import mongoose from 'mongoose';
import { FoodOrder } from '../../orders/models/order.model.js';
import { FoodTransaction } from '../../orders/models/foodTransaction.model.js';
import { FoodStore } from '../../store/models/store.model.js';
import { FoodFranchise } from '../../franchise/models/franchise.model.js';
import { ForbiddenError } from '../../../../core/auth/errors.js';
import { splitOrder, settledAtOf, MONEY_ORDER_FILTER, SPLIT_FIELDS, r2 } from './orderSplit.js';
import { franchiseBalance } from '../../payouts/services/payoutBalance.service.js';
import { cashWithRiders } from '../../cashflow/services/cashFlow.service.js';

// Revenue pages (online payment flow, client decision 2026-12-25). Every number comes from orderSplit.js:
//   super admin: GST, platform fee and commission (tabs) and their total (overview)
//   franchise:   order amount, packaging (with handling), delivery fee and cancellation fee (tabs), their total, the
//                super admin's commission cut from it and what is left (overview)
// Range: by order date, default this month. Delivered orders, and cancelled orders with a cancellation fee kept.

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || '')) && /^[a-f0-9]{24}$/i.test(String(v));
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const roleOf = (u) => String(u?.role || '').trim().replace(/-/g, '_').toUpperCase();
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CHANNELS = ['online', 'cod_online', 'wallet', 'cash'];

function rangeOf(q = {}) {
  const now = new Date();
  const from = DATE_RE.test(String(q.from || '')) ? new Date(`${q.from}T00:00:00`) : new Date(now.getFullYear(), now.getMonth(), 1);
  const to = DATE_RE.test(String(q.to || '')) ? new Date(`${q.to}T23:59:59.999`) : now;
  return { from, to };
}

const pageOf = (q = {}) => {
  const page = Math.max(1, parseInt(q.page, 10) || 1);
  const limit = Math.min(200, Math.max(1, parseInt(q.limit, 10) || 50));
  return { page, limit };
};

async function splitsFor(filter) {
  const orders = await FoodOrder.find({ ...filter, ...MONEY_ORDER_FILTER }).select(SPLIT_FIELDS).sort({ createdAt: -1 }).lean();
  const txs = orders.length
    ? new Map((await FoodTransaction.find({ orderId: { $in: orders.map((o) => o._id) } }).select('orderId status').lean()).map((t) => [String(t.orderId), t]))
    : new Map();
  return orders.map((o) => ({ order: o, split: splitOrder(o, txs.get(String(o._id))) })).filter((x) => x.split.counted);
}

async function namesFor(rows) {
  const storeIds = [...new Set(rows.map((r) => String(r.order.storeId || '')).filter(isId))];
  const stores = storeIds.length ? await FoodStore.find({ _id: { $in: storeIds.map(oid) } }).select('storeName franchiseId').lean() : [];
  const franchiseIds = [...new Set(stores.map((s) => String(s.franchiseId || '')).filter(isId))];
  const franchises = franchiseIds.length ? await FoodFranchise.find({ _id: { $in: franchiseIds.map(oid) } }).select('name companyName').lean() : [];
  return {
    store: new Map(stores.map((s) => [String(s._id), s])),
    franchise: new Map(franchises.map((f) => [String(f._id), f.name || f.companyName || 'Franchise'])),
  };
}

const customerPaid = ({ order, split }) => (split.kind === 'cancelled' ? split.cancellationFee : r2(order.pricing?.total));
const ref = (o) => o.orderId || o.order_id || String(o._id);

function paginate(rows, q) {
  const { page, limit } = pageOf(q);
  return { page, limit, total: rows.length, pages: Math.max(1, Math.ceil(rows.length / limit)), slice: rows.slice((page - 1) * limit, page * limit) };
}

// ----- super admin ---------------------------------------------------------------------------------------------------

const PLATFORM_TABS = { gst: 'gst', platform: 'platformFee', commission: 'commission' };

/** Super admin: its share (GST, platform fee, commission) over a range, by franchise and per order. */
export async function platformRevenue(user, q = {}) {
  if (!['SUPERADMIN', 'SUPER_ADMIN'].includes(roleOf(user))) throw new ForbiddenError('Only the super admin can see this.');
  const { from, to } = rangeOf(q);
  const filter = { createdAt: { $gte: from, $lte: to } };
  if (isId(q.storeId)) filter.storeId = oid(q.storeId);
  else if (isId(q.franchiseId)) {
    const stores = await FoodStore.find({ franchiseId: oid(q.franchiseId) }).select('_id').lean();
    filter.storeId = { $in: stores.map((s) => s._id) };
  }
  let all = await splitsFor(filter);
  if (CHANNELS.includes(String(q.channel))) all = all.filter((x) => x.split.channel === q.channel);
  const names = await namesFor(all);

  const totals = { gst: 0, platformFee: 0, commission: 0, overall: 0, franchiseNet: 0, riderKeptCash: 0, storeKeptCash: 0, franchiseDue: 0, collected: 0, orders: all.length, delivered: 0, cancelled: 0, byChannel: Object.fromEntries(CHANNELS.map((c) => [c, 0])) };
  const byFranchise = new Map();
  for (const x of all) {
    const s = x.split;
    totals.gst += s.gst; totals.platformFee += s.platformFee; totals.commission += s.commission; totals.overall += s.superAdminShare;
    totals.franchiseNet += s.franchiseNet; totals.riderKeptCash += s.riderKeptCash; totals.storeKeptCash += s.storeKeptCash; totals.franchiseDue += s.franchiseDue;
    totals.collected += customerPaid(x); totals.byChannel[s.channel] += customerPaid(x);
    totals[s.kind] += 1;
    const store = names.store.get(String(x.order.storeId));
    const fid = String(store?.franchiseId || '');
    if (!byFranchise.has(fid)) byFranchise.set(fid, { franchiseId: fid || null, name: names.franchise.get(fid) || 'No franchise', orders: 0, gst: 0, platformFee: 0, commission: 0, overall: 0, franchiseNet: 0, riderKeptCash: 0, storeKeptCash: 0, franchiseDue: 0 });
    const f = byFranchise.get(fid);
    f.orders += 1; f.gst += s.gst; f.platformFee += s.platformFee; f.commission += s.commission; f.overall += s.superAdminShare; f.franchiseNet += s.franchiseNet;
    f.riderKeptCash += s.riderKeptCash; f.storeKeptCash += s.storeKeptCash; f.franchiseDue += s.franchiseDue;
  }
  const key = PLATFORM_TABS[String(q.tab)];
  const rows = (key ? all.filter((x) => x.split[key] > 0) : all).map((x) => {
    const store = names.store.get(String(x.order.storeId));
    return {
      id: String(x.order._id), orderId: ref(x.order), date: x.order.createdAt, settledAt: settledAtOf(x.order), kind: x.split.kind, channel: x.split.channel,
      storeName: store?.storeName || '', franchiseName: names.franchise.get(String(store?.franchiseId || '')) || '',
      customerPaid: customerPaid(x), gst: x.split.gst, platformFee: x.split.platformFee, commission: x.split.commission,
      commissionBase: x.split.franchiseRevenue, commissionRule: x.split.commissionRule, superAdminShare: x.split.superAdminShare,
    };
  });
  const p = paginate(rows, q);
  const round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? r2(v) : v]));
  return {
    range: { from, to },
    totals: { ...round(totals), byChannel: round(totals.byChannel) },
    // all time, not the range: cash riders collected and still owe (after keeping their pay); see Cash Flow
    cashWithRiders: await cashWithRiders(),
    byFranchise: [...byFranchise.values()].map(round).sort((a, b) => b.overall - a.overall),
    rows: p.slice, page: p.page, pages: p.pages, total: p.total,
  };
}

// ----- franchise admin -----------------------------------------------------------------------------------------------

const FRANCHISE_TABS = { order: 'foodAmount', packaging: 'packagingAmount', delivery: 'deliveryFee', cancellation: 'cancellationFee' };

/** Franchise admin: its revenue (order amount, packaging, delivery, cancellation), the commission and what is left. */
export async function franchiseRevenue(user, q = {}) {
  if (roleOf(user) !== 'FRANCHISE_ADMIN' || !isId(user.franchiseId)) throw new ForbiddenError('Only the franchise admin can see this.');
  const { from, to } = rangeOf(q);
  const stores = await FoodStore.find({ franchiseId: oid(user.franchiseId) }).select('storeName').lean();
  const pick = isId(q.storeId) ? stores.filter((s) => String(s._id) === String(q.storeId)) : stores;
  const all = pick.length ? await splitsFor({ storeId: { $in: pick.map((s) => s._id) }, createdAt: { $gte: from, $lte: to } }) : [];
  const storeName = new Map(stores.map((s) => [String(s._id), s.storeName]));

  const totals = { food: 0, packaging: 0, delivery: 0, cancellation: 0, revenue: 0, commission: 0, net: 0, riderPay: 0, riderKeptCash: 0, storeKeptCash: 0, due: 0, orders: all.length, delivered: 0, cancelled: 0 };
  const byStore = new Map();
  for (const x of all) {
    const s = x.split;
    totals.food += s.foodAmount; totals.packaging += s.packagingAmount; totals.delivery += s.deliveryFee; totals.cancellation += s.cancellationFee;
    totals.revenue += s.franchiseRevenue; totals.commission += s.commission; totals.net += s.franchiseNet; totals.riderPay += s.riderPay;
    totals.riderKeptCash += s.riderKeptCash; totals.storeKeptCash += s.storeKeptCash; totals.due += s.franchiseDue;
    totals[s.kind] += 1;
    const sid = String(x.order.storeId);
    if (!byStore.has(sid)) byStore.set(sid, { storeId: sid, name: storeName.get(sid) || 'Store', orders: 0, food: 0, packaging: 0, delivery: 0, cancellation: 0, revenue: 0, commission: 0, net: 0 });
    const b = byStore.get(sid);
    b.orders += 1; b.food += s.foodAmount; b.packaging += s.packagingAmount; b.delivery += s.deliveryFee; b.cancellation += s.cancellationFee;
    b.revenue += s.franchiseRevenue; b.commission += s.commission; b.net += s.franchiseNet;
  }
  const key = FRANCHISE_TABS[String(q.tab)];
  const rows = (key ? all.filter((x) => x.split[key] > 0) : all).map((x) => ({
    id: String(x.order._id), orderId: ref(x.order), date: x.order.createdAt, settledAt: settledAtOf(x.order), kind: x.split.kind, channel: x.split.channel,
    storeName: storeName.get(String(x.order.storeId)) || '',
    food: x.split.foodAmount, packaging: x.split.packagingAmount, delivery: x.split.deliveryFee, cancellation: x.split.cancellationFee,
    revenue: x.split.franchiseRevenue, commission: x.split.commission, commissionRule: x.split.commissionRule, net: x.split.franchiseNet, riderPay: x.split.riderPay,
    riderKeptCash: x.split.riderKeptCash, storeKeptCash: x.split.storeKeptCash, due: x.split.franchiseDue,
  }));
  const p = paginate(rows, q);
  const round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? r2(v) : v]));
  return {
    range: { from, to },
    stores: stores.map((s) => ({ id: String(s._id), name: s.storeName })),
    totals: round(totals),
    // all time, not the range: what the super admin owes the franchise now (Payouts page asks for it)
    balance: await franchiseBalance(user.franchiseId),
    byStore: [...byStore.values()].map(round).sort((a, b) => b.revenue - a.revenue),
    rows: p.slice, page: p.page, pages: p.pages, total: p.total,
  };
}
