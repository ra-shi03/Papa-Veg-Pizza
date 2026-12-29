import mongoose from 'mongoose';
import { FoodOrder } from '../models/order.model.js';
import { FoodStore } from '../../store/models/store.model.js';
import { FoodFranchise } from '../../franchise/models/franchise.model.js';
import { User } from '../../../../core/users/models/user.model.js';
import { Profile } from '../../../../core/users/models/profile.model.js';
import { escapeRegex } from '../../../../utils/helpers.js';

// All Orders and Order Tracking (super admin): search, filters, sorting and the number cards run in the database over
// every order, not over the page the browser happens to have loaded.

const CANCELLED = ['cancelled_by_user', 'cancelled_by_store', 'cancelled_by_admin'];
const FINISHED = ['delivered', ...CANCELLED];
const PAID = ['paid', 'authorized', 'captured', 'settled'];
const READY = ['ready_for_pickup', 'reached_pickup'];
const HAS_RIDER = { 'dispatch.deliveryPartnerId': { $ne: null } };
const DAY = 24 * 60 * 60 * 1000;
const IST = 5.5 * 60 * 60 * 1000;

/** Orders a screen may show: an online order only once it is paid (an abandoned payment is not an order). */
export const visibleOrders = () => ({
  $or: [
    { 'payment.method': { $in: ['cash', 'wallet'] } },
    { 'payment.status': { $in: [...PAID, 'refunded'] } },
  ],
});

// The stages as the screens name them
const STAGE = {
  live: () => ({ orderStatus: { $nin: FINISHED } }),
  placed: () => ({ orderStatus: 'created' }),
  confirmed: () => ({ orderStatus: 'confirmed' }),
  preparing: () => ({ orderStatus: 'preparing' }),
  packed: () => ({ orderStatus: { $in: READY }, 'dispatch.deliveryPartnerId': null }),
  assigned: () => ({ orderStatus: { $in: READY }, ...HAS_RIDER }),
  out_for_delivery: () => ({ orderStatus: { $in: ['picked_up', 'reached_drop'] } }),
  delivered: () => ({ orderStatus: 'delivered' }),
  cancelled: () => ({ orderStatus: { $in: CANCELLED } }),
};

/** Late in the kitchen: the same rule as the store's Delayed Orders page (isDelayed in kitchenItems.service.js). */
const delayed = () => ({
  orderStatus: { $in: ['confirmed', 'preparing'] },
  'kitchen.expectedReadyAt': { $ne: null, $lt: new Date() },
  'kitchen.delayResolvedAt': null,
});

const text = (v) => (typeof v === 'string' ? v.trim() : '');
const id = (v) => (mongoose.isValidObjectId(text(v)) ? new mongoose.Types.ObjectId(text(v)) : null);

async function searchFilter(raw) {
  const rx = { $regex: escapeRegex(raw), $options: 'i' };
  const words = raw.split(/\s+/);
  const names = words.length > 1
    ? { firstName: { $regex: `^${escapeRegex(words[0])}`, $options: 'i' }, lastName: { $regex: `^${escapeRegex(words.slice(1).join(' '))}`, $options: 'i' } }
    : { $or: [{ firstName: rx }, { lastName: rx }] };
  const [people, phones] = await Promise.all([
    Profile.find(names).select('userId').limit(500).lean(),
    /^\+?\d{3,}$/.test(raw) ? User.find({ mobile: rx }).select('_id').limit(500).lean() : [],
  ]);
  const userIds = [...people.map((p) => p.userId), ...phones.map((u) => u._id)];
  return { $or: [{ order_id: rx }, { orderId: rx }, { customerName: rx }, { customerPhone: rx }, ...(userIds.length ? [{ userId: { $in: userIds } }] : [])] };
}

async function cityFilter(city) {
  const same = { $regex: `^${escapeRegex(city)}$`, $options: 'i' };
  const franchises = await FoodFranchise.find({ city: same }).select('_id').lean();
  const stores = await FoodStore.find({ $or: [{ city: same }, { franchiseId: { $in: franchises.map((f) => f._id) } }] }).select('_id').lean();
  return { storeId: { $in: stores.map((s) => s._id) } };
}

/** The screens' own filters as a list of conditions, to be added to the caller's scope with $and. */
export async function screenFilters(query) {
  const and = [];
  const search = text(query.search).slice(0, 80);
  if (search) and.push(await searchFilter(search));
  if (text(query.city)) and.push(await cityFilter(text(query.city)));
  if (text(query.franchiseId)) and.push({ franchiseId: id(query.franchiseId) || { $in: [] } });
  if (text(query.riderId)) and.push({ 'dispatch.deliveryPartnerId': id(query.riderId) || { $in: [] } });
  const type = text(query.orderType).toLowerCase();
  if (type === 'pickup') and.push({ isPickup: true });
  if (type === 'delivery') and.push({ isPickup: { $ne: true } });
  if (text(query.paymentMethod)) and.push({ 'payment.method': text(query.paymentMethod) });
  const pay = text(query.paymentStatus).toLowerCase();
  if (pay === 'paid') and.push({ 'payment.status': { $in: PAID } });
  else if (pay === 'pending') and.push({ 'payment.status': { $nin: [...PAID, 'refunded', 'failed'] } });
  else if (pay) and.push({ 'payment.status': pay });
  const stage = STAGE[text(query.stage).toLowerCase()];
  if (stage) and.push(stage());
  if (query.delayed === 'true') and.push(delayed());
  return and;
}

const SORTS = { createdAt: 'createdAt', orderNumber: 'order_id', customerName: 'customerName', grandTotal: 'pricing.total' };

export function orderSort(query) {
  const dir = query.sortOrder === 'asc' ? 1 : -1;
  const field = SORTS[text(query.sortBy)] || 'createdAt';
  return { [field]: dir, _id: dir };
}

/** The ids of one page sorted by the store's name (it lives on another collection); null for every other sort. */
export async function pageByStoreName(query, filter, skip, limit) {
  if (text(query.sortBy) !== 'storeName') return null;
  const dir = query.sortOrder === 'asc' ? 1 : -1;
  const stores = await FoodStore.find({}).select('storeName').collation({ locale: 'en' }).sort({ storeName: dir }).lean();
  const rows = await FoodOrder.aggregate([
    { $match: filter },
    { $project: { createdAt: 1, place: { $indexOfArray: [stores.map((s) => s._id), '$storeId'] } } },
    { $sort: { place: 1, createdAt: -1, _id: -1 } },
    { $skip: skip },
    { $limit: limit },
  ]);
  return rows.map((r) => r._id);
}

/** The number cards of All Orders and Order Tracking, over every order in scope. */
export async function ordersSummary({ storeIds = null } = {}) {
  const base = { ...visibleOrders(), ...(storeIds ? { storeId: { $in: storeIds } } : {}) };
  const today = new Date(Math.floor((Date.now() + IST) / DAY) * DAY - IST); // midnight in India
  const count = (extra) => FoodOrder.countDocuments({ $and: [base, extra] });
  const stages = ['live', 'placed', 'confirmed', 'preparing', 'packed', 'assigned', 'out_for_delivery', 'delivered', 'cancelled'];
  const [total, todayOrders, refunded, late, money, ...counts] = await Promise.all([
    FoodOrder.countDocuments(base),
    count({ createdAt: { $gte: today } }),
    count({ 'payment.status': 'refunded' }),
    count(delayed()),
    FoodOrder.aggregate([
      { $match: base },
      {
        $group: {
          _id: null,
          average: { $avg: { $cond: [{ $in: ['$orderStatus', CANCELLED] }, null, '$pricing.total'] } },
          paid: { $sum: { $cond: [{ $in: ['$payment.status', PAID] }, { $ifNull: ['$pricing.total', 0] }, 0] } },
        },
      },
    ]),
    ...stages.map((s) => count(STAGE[s]())),
  ]);
  return {
    totalOrders: total,
    todayOrders,
    refundedOrders: refunded,
    delayedOrders: late,
    averageOrderValue: Math.round(money[0]?.average || 0),
    paidRevenue: Math.round((money[0]?.paid || 0) * 100) / 100,
    stages: Object.fromEntries(stages.map((s, i) => [s, counts[i]])),
  };
}
