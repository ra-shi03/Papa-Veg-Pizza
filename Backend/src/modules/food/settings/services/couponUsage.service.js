import mongoose from 'mongoose';
import { FoodOrder } from '../../orders/models/order.model.js';
import { visibleOrders } from '../../orders/services/adminOrderQuery.js';
import { FoodStore } from '../../store/models/store.model.js';
import { FoodFranchise } from '../../franchise/models/franchise.model.js';
import { FoodRegion } from '../../admin/models/region.model.js';
import { FoodCoupon } from '../models/foodCoupon.model.js';
import { ValidationError } from '../../../../core/auth/errors.js';

// What coupons brought in, worked out from the orders themselves (super admin > Coupons), so nothing is counted twice and
// a cancelled or refunded order drops out by itself. `usageCount` on the coupon stays what it is: the counter checkout
// compares with the usage limit.

const DAY = 24 * 60 * 60 * 1000;
const IST = 5.5 * 60 * 60 * 1000;
const CANCELLED = ['cancelled_by_user', 'cancelled_by_store', 'cancelled_by_admin'];
const round = (n) => Math.round((Number(n) || 0) * 100) / 100;
/** Midnight in India, `ago` days back. */
const midnight = (ago = 0) => new Date(Math.floor((Date.now() + IST) / DAY) * DAY - IST - ago * DAY);

/** A real sale: not cancelled, not refunded, and paid when it was an online order. */
const realOrder = () => ({ ...visibleOrders(), orderStatus: { $nin: CANCELLED }, 'payment.status': { $ne: 'refunded' } });
const used = (extra = {}) => ({ ...realOrder(), 'pricing.couponCode': { $nin: ['', null] }, ...extra });

const SUMS = { redemptions: { $sum: 1 }, revenue: { $sum: { $ifNull: ['$pricing.total', 0] } }, discount: { $sum: { $ifNull: ['$pricing.discount', 0] } } };

const byCode = (since) => FoodOrder.aggregate([
  { $match: used(since ? { createdAt: { $gte: since } } : {}) },
  { $group: { _id: '$pricing.couponCode', ...SUMS } },
  { $sort: { redemptions: -1, _id: 1 } },
]);

const EMPTY = { redemptions: 0, revenueGenerated: 0, discountGiven: 0 };
const figures = (r) => (r ? { redemptions: r.redemptions, revenueGenerated: round(r.revenue), discountGiven: round(r.discount) } : EMPTY);

/** Adds redemptions, revenueGenerated and discountGiven to coupon documents. */
export async function withUsage(coupons) {
  const rows = new Map((await byCode()).map((r) => [r._id, r]));
  return coupons.map((c) => ({ ...c, ...figures(rows.get(c.code)) }));
}

/** These come from the orders; a copy sent back by the edit or clone form is not stored. */
export function withoutUsage(body = {}) {
  const { redemptions, revenueGenerated, discountGiven, ...rest } = body;
  return rest;
}

async function storeNames(ids) {
  const stores = await FoodStore.find({ _id: { $in: ids } }).select('storeName franchiseId').lean();
  return new Map(stores.map((s) => [String(s._id), s]));
}

const HISTORY = 'order_id orderId customerName deliveryAddress.fullName storeId createdAt pricing.couponCode pricing.discount pricing.total';

async function history(filter, skip, limit) {
  const orders = await FoodOrder.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).select(HISTORY).lean();
  const stores = await storeNames(orders.map((o) => o.storeId));
  return orders.map((o) => ({
    _id: String(o._id),
    orderId: o.order_id || o.orderId || String(o._id),
    customerName: o.customerName || o.deliveryAddress?.fullName || 'Customer',
    storeName: stores.get(String(o.storeId))?.storeName || '',
    couponCode: o.pricing?.couponCode || '',
    discountAmount: round(o.pricing?.discount),
    orderTotal: round(o.pricing?.total),
    usedAt: o.createdAt,
  }));
}

/** The last 7 days (India), oldest first. */
async function dailyUsage() {
  const rows = await FoodOrder.aggregate([
    { $match: used({ createdAt: { $gte: midnight(6) } }) },
    { $group: { _id: { $dateToString: { date: '$createdAt', format: '%Y-%m-%d', timezone: 'Asia/Kolkata' } }, uses: { $sum: 1 } } },
  ]);
  const uses = new Map(rows.map((r) => [r._id, r.uses]));
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(midnight(6 - i).getTime() + IST);
    const date = d.toISOString().slice(0, 10);
    return { date, day: d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }), uses: uses.get(date) || 0 };
  });
}

/** The last 4 weeks (7-day blocks ending today): coupon revenue, and customers whose very first order used a coupon. */
async function weeklyTrend() {
  const start = midnight(27);
  const week = { $floor: { $divide: [{ $subtract: ['$createdAt', start] }, 7 * DAY] } };
  const match = used({ createdAt: { $gte: start } });
  const [money, people] = await Promise.all([
    FoodOrder.aggregate([{ $match: match }, { $group: { _id: week, revenue: SUMS.revenue } }]),
    FoodOrder.distinct('userId', match),
  ]);
  const firsts = await FoodOrder.aggregate([
    { $match: { ...realOrder(), userId: { $in: people.filter(Boolean) } } },
    { $sort: { createdAt: 1, _id: 1 } },
    { $group: { _id: '$userId', createdAt: { $first: '$createdAt' }, code: { $first: '$pricing.couponCode' } } },
    { $match: { createdAt: { $gte: start }, code: { $nin: ['', null] } } },
    { $group: { _id: week, customers: { $sum: 1 } } },
  ]);
  return Array.from({ length: 4 }, (_, i) => ({
    from: new Date(start.getTime() + IST + i * 7 * DAY).toISOString().slice(0, 10),
    revenue: round(money.find((r) => r._id === i)?.revenue),
    newCustomers: firsts.find((r) => r._id === i)?.customers || 0,
  }));
}

const RANGES = [7, 30, 90];

/** Global Performance. `days` 7, 30 or 90 limits the cards, the coupon table and the history; without it, all time. */
export async function couponAnalytics({ days } = {}) {
  const range = days === undefined || days === '' ? null : Number(days);
  if (range !== null && !RANGES.includes(range)) throw new ValidationError('days must be 7, 30 or 90');
  const since = range ? midnight(range - 1) : null;
  const [coupons, rows, daily, weekly, recent] = await Promise.all([
    FoodCoupon.find().select('code title isActive endDate').lean(),
    byCode(since),
    dailyUsage(),
    weeklyTrend(),
    history(used(since ? { createdAt: { $gte: since } } : {}), 0, 10),
  ]);
  const now = new Date();
  const sum = (k) => rows.reduce((t, r) => t + (r[k] || 0), 0);
  const totalUses = sum('redemptions');
  const title = new Map(coupons.map((c) => [c.code, c.title]));
  return {
    totalUses,
    revenue: round(sum('revenue')),
    discountGiven: round(sum('discount')),
    aov: totalUses ? Math.round(sum('revenue') / totalUses) : 0,
    activeCoupons: coupons.filter((c) => c.isActive && new Date(c.endDate) > now).length,
    expiredCoupons: coupons.filter((c) => new Date(c.endDate) <= now).length,
    disabledCoupons: coupons.filter((c) => !c.isActive).length,
    dailyUsage: daily,
    weeklyTrend: weekly,
    recentUsageHistory: recent,
    byCoupon: rows.map((r) => ({ code: r._id, title: title.get(r._id) || '', ...figures(r) })),
  };
}

/** One coupon's own orders (coupon drawer > Usage Analytics), a page at a time, with where it is used most. */
export async function couponUsages(id, { page, limit } = {}) {
  const coupon = mongoose.isValidObjectId(id) ? await FoodCoupon.findById(id).select('code').lean() : null;
  if (!coupon) return null;
  const size = Math.min(50, Math.max(1, Math.floor(Number(limit)) || 5));
  const at = Math.max(1, Math.floor(Number(page)) || 1);
  const filter = used({ 'pricing.couponCode': coupon.code });
  const [data, places] = await Promise.all([
    history(filter, (at - 1) * size, size),
    FoodOrder.aggregate([{ $match: filter }, { $group: { _id: '$storeId', count: { $sum: 1 } } }, { $sort: { count: -1, _id: 1 } }]),
  ]);
  const stores = await storeNames(places.map((p) => p._id));
  const franchises = await FoodFranchise.find({ _id: { $in: [...stores.values()].map((s) => s.franchiseId).filter(Boolean) } }).select('regionId').lean();
  // franchise.regionId is stored as text
  const names = await FoodRegion.find({ _id: { $in: franchises.map((f) => f.regionId).filter((r) => mongoose.isValidObjectId(r)) } }).select('name').lean();
  const region = new Map(franchises.map((f) => [String(f._id), names.find((r) => String(r._id) === String(f.regionId))?.name]));
  const regions = {};
  for (const p of places) {
    const name = region.get(String(stores.get(String(p._id))?.franchiseId));
    if (name) regions[name] = (regions[name] || 0) + p.count;
  }
  const totalCount = places.reduce((t, p) => t + p.count, 0);
  return {
    data,
    totalCount,
    totalPages: Math.max(1, Math.ceil(totalCount / size)),
    topStores: places.slice(0, 3).map((p) => ({ name: stores.get(String(p._id))?.storeName || 'Store', count: p.count })),
    topRegions: Object.entries(regions).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 3),
  };
}
