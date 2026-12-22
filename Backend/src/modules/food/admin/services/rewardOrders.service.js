import mongoose from 'mongoose';
import { RewardRedemption } from '../../user/models/rewardRedemption.model.js';
import { FoodOrder } from '../../orders/models/order.model.js';
import { FoodStore } from '../../store/models/store.model.js';
import { FoodFranchise } from '../../franchise/models/franchise.model.js';
import { FoodUser } from '../../../../core/users/user.model.js';

// Reward orders: free pizzas customers took with Cheesy Rewards points, either handed over at a store or added to an
// online order. One row per redeemed code. Read-only, and scoped by `storeIds` (the caller's stores; null = every store,
// for the super admin): the store manager sees its own store, a franchise admin its stores, the super admin by franchise.

const toId = (v) => new mongoose.Types.ObjectId(String(v));
const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ''));
const round2 = (n) => Math.round(n * 100) / 100;

const dateRangeOf = (q) => {
  const from = q.fromDate ? new Date(q.fromDate) : null;
  const to = q.toDate ? new Date(q.toDate) : null;
  if (to) to.setHours(23, 59, 59, 999);
  return { from: from && !Number.isNaN(from.getTime()) ? from : null, to: to && !Number.isNaN(to.getTime()) ? to : null };
};

function filterOf(query, storeIds) {
  const filter = { status: 'REDEEMED', storeId: { $ne: null } };
  let allowed = storeIds === null ? null : storeIds.map(String);
  if (query.storeId && query.storeId !== 'All') {
    if (!isId(query.storeId)) allowed = [];
    else allowed = allowed === null || allowed.includes(String(query.storeId)) ? [String(query.storeId)] : [];
  }
  if (allowed !== null) filter.storeId = { $in: allowed.map(toId) };
  if (query.source === 'online') filter.orderId = { $ne: null };
  else if (query.source === 'store') filter.orderId = null;
  const { from, to } = dateRangeOf(query);
  if (from || to) filter.redeemedAt = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  return filter;
}

export async function listRewardOrders(query = {}, { storeIds = null } = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const filter = filterOf(query, storeIds);

  const [rows, total, byStoreRaw] = await Promise.all([
    RewardRedemption.find(filter).sort({ redeemedAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    RewardRedemption.countDocuments(filter),
    RewardRedemption.aggregate([
      { $match: filter },
      { $group: { _id: '$storeId', count: { $sum: 1 }, points: { $sum: '$points' }, value: { $sum: '$product.originalPrice' }, online: { $sum: { $cond: [{ $ne: ['$orderId', null] }, 1, 0] } } } },
    ]),
  ]);

  // Stores (and their franchises) of the whole result, for the grouped cards; and of this page, for the table
  const stores = await FoodStore.find({ _id: { $in: byStoreRaw.map((g) => g._id) } }).select('storeName franchiseId').lean();
  const storeById = new Map(stores.map((s) => [String(s._id), s]));
  const franchises = await FoodFranchise.find({ _id: { $in: [...new Set(stores.map((s) => String(s.franchiseId)).filter(isId))] } }).select('name').lean();
  const franchiseName = new Map(franchises.map((f) => [String(f._id), f.name || '']));

  const byStore = byStoreRaw.map((g) => {
    const s = storeById.get(String(g._id));
    return {
      storeId: String(g._id), storeName: s?.storeName || '', franchiseId: s?.franchiseId ? String(s.franchiseId) : '',
      franchiseName: franchiseName.get(String(s?.franchiseId)) || '', count: g.count, online: g.online, atStore: g.count - g.online,
      points: g.points, value: round2(g.value),
    };
  }).sort((a, b) => b.count - a.count || a.storeName.localeCompare(b.storeName));

  const byFranchiseMap = new Map();
  for (const g of byStore) {
    const cur = byFranchiseMap.get(g.franchiseId) || { franchiseId: g.franchiseId, franchiseName: g.franchiseName, stores: 0, count: 0, online: 0, atStore: 0, points: 0, value: 0 };
    cur.stores += 1; cur.count += g.count; cur.online += g.online; cur.atStore += g.atStore; cur.points += g.points; cur.value = round2(cur.value + g.value);
    byFranchiseMap.set(g.franchiseId, cur);
  }
  const byFranchise = [...byFranchiseMap.values()].sort((a, b) => b.count - a.count || a.franchiseName.localeCompare(b.franchiseName));

  // Who took it, and the order number of an online one
  const userIds = [...new Set(rows.map((r) => String(r.userId)))];
  const orderIds = rows.map((r) => r.orderId).filter(Boolean);
  const [users, orders, lastOrders] = await Promise.all([
    FoodUser.find({ _id: { $in: userIds } }).select('name mobile phone').lean(),
    orderIds.length ? FoodOrder.find({ _id: { $in: orderIds } }).select('order_id customerName customerPhone').lean() : [],
    FoodOrder.aggregate([
      { $match: { userId: { $in: userIds.map(toId) }, customerName: { $nin: [null, ''] } } },
      { $sort: { createdAt: -1 } },
      { $group: { _id: '$userId', name: { $first: '$customerName' } } },
    ]),
  ]);
  const userById = new Map(users.map((u) => [String(u._id), u]));
  const orderById = new Map(orders.map((o) => [String(o._id), o]));
  const lastName = new Map(lastOrders.map((o) => [String(o._id), o.name]));
  const pageStores = await FoodStore.find({ _id: { $in: rows.map((r) => r.storeId) } }).select('storeName franchiseId').lean();
  const pageStoreById = new Map(pageStores.map((s) => [String(s._id), s]));

  const items = rows.map((r) => {
    const u = userById.get(String(r.userId));
    const o = r.orderId ? orderById.get(String(r.orderId)) : null;
    const s = pageStoreById.get(String(r.storeId)) || storeById.get(String(r.storeId));
    return {
      id: String(r._id),
      code: r.code,
      product: { name: r.product?.name || '', size: r.product?.size || '', crust: r.product?.crust || '', originalPrice: r.product?.originalPrice || 0 },
      points: r.points,
      source: r.orderId ? 'online' : 'store',
      orderId: r.orderId ? String(r.orderId) : null,
      orderNumber: o?.order_id || '',
      customerName: String(u?.name || '').trim() || o?.customerName || lastName.get(String(r.userId)) || '',
      customerPhone: u?.mobile || u?.phone || o?.customerPhone || '',
      storeId: String(r.storeId),
      storeName: s?.storeName || '',
      franchiseName: franchiseName.get(String(s?.franchiseId)) || '',
      handledByName: r.handledByName || '',
      codeMadeAt: r.createdAt,
      redeemedAt: r.redeemedAt,
    };
  });

  const summary = byStore.reduce((a, g) => ({ count: a.count + g.count, online: a.online + g.online, atStore: a.atStore + g.atStore, points: a.points + g.points, value: round2(a.value + g.value) }), { count: 0, online: 0, atStore: 0, points: 0, value: 0 });
  return { items, summary, byStore, byFranchise, pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) } };
}
