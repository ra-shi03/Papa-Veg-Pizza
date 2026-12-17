import mongoose from 'mongoose';
import { FoodOrder } from '../../orders/models/order.model.js';
import { FoodTransaction } from '../../orders/models/foodTransaction.model.js';
import { FoodStore } from '../../store/models/store.model.js';
import { FoodZone } from '../models/zone.model.js';
import { FoodTerritory } from '../models/territory.model.js';
import '../../delivery/models/deliveryPartner.model.js'; // registered for the rider populate in the daily sales report
import { StoreProductPrice } from '../../franchise/models/storeProductPrice.model.js';
import { ValidationError } from '../../../../core/auth/errors.js';

// Super admin > Report Management (ported from the Jharkhand Rasoi admin reports and rebuilt on Papa Veg's data).
// Every figure comes from fields Papa Veg records: the order's pricing (subtotal, tax, packaging / delivery / platform
// / handling fees, store commission, discount, total) and the order's FoodTransaction ledger row (store share, rider
// share, platform profit, tax). Jharkhand's estimates (a fixed ₹30 delivery cost, GST on it, item-level GST and TCS
// fields Papa Veg does not have) are not reproduced.

const CANCELLED = ['cancelled_by_user', 'cancelled_by_store', 'cancelled_by_admin'];
const IST = '+05:30';
const money = (n) => Math.round((Number(n) || 0) * 100) / 100;
const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || '')) && /^[a-f0-9]{24}$/i.test(String(v));
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Paid, or paid on delivery / from the wallet: an order that is a real sale. */
/** ?page= & ?pageSize= (or the older ?limit=) -> a clamped page of an in-memory list. */
function pageOf(rows, query, fallback = 25) {
  const pageSize = Math.min(Math.max(parseInt(query.pageSize || query.limit, 10) || fallback, 1), 5000);
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(Math.max(parseInt(query.page, 10) || 1, 1), pages);
  return { rows: rows.slice((page - 1) * pageSize, page * pageSize), page, pageSize, pages };
}

/** Most orders one report reads (totals are worked out over all of them; the table shows the newest rows). */
const REPORT_CAP = 20000;
const SALE_PAYMENT = { $or: [{ 'payment.method': { $in: ['cash', 'wallet', 'razorpay_qr'] } }, { 'payment.status': { $in: ['paid', 'authorized', 'captured', 'settled', 'refunded'] } }] };

/** A "Today" / "This Week" / "This Month" / "This Year" label -> a createdAt filter (Jharkhand's report filters). */
function rangeFromLabel(label) {
  const value = String(label || '').trim().toLowerCase();
  const now = new Date();
  const start = new Date(now);
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  start.setHours(0, 0, 0, 0);
  if (value === 'today') return { $gte: start, $lte: end };
  if (value === 'this week') {
    start.setDate(start.getDate() - (start.getDay() === 0 ? 6 : start.getDay() - 1)); // from Monday
    return { $gte: start, $lte: end };
  }
  if (value === 'this month') { start.setDate(1); return { $gte: start, $lte: end }; }
  if (value === 'this year') { start.setMonth(0, 1); return { $gte: start, $lte: end }; }
  return null;
}

/** fromDate / toDate (ISO), or a time label -> a createdAt filter, or null for all time. */
function dateRange(query) {
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (day.test(String(query.from || '')) || day.test(String(query.to || ''))) {
    const from = day.test(String(query.from || '')) ? new Date(`${query.from}T00:00:00.000${IST}`) : null;
    const to = day.test(String(query.to || '')) ? new Date(`${query.to}T23:59:59.999${IST}`) : null;
    if (from && to && from > to) throw new ValidationError('The from date is after the to date');
    return { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  }
  if (!query.fromDate || !query.toDate) return rangeFromLabel(query.time);
  const from = new Date(query.fromDate);
  const to = new Date(query.toDate);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) throw new ValidationError('Invalid date range');
  return { $gte: from, $lte: to };
}

/**
 * Where every store is: its zone and area. A store is placed by its area (territory), and the area belongs to a zone; a
 * zone saved on the store itself wins when there is one.
 */
async function placesOfStores() {
  const [stores, territories, zones] = await Promise.all([
    FoodStore.find({}).select('storeName zoneId territoryId').sort({ storeName: 1 }).lean(),
    FoodTerritory.find({}).select('name zoneId').lean(),
    FoodZone.find({}).select('name zoneName').sort({ name: 1 }).lean(),
  ]);
  const zoneName = new Map(zones.map((z) => [String(z._id), z.name || z.zoneName || 'Zone']));
  const area = new Map(territories.map((t) => [String(t._id), t]));
  const places = new Map();
  for (const store of stores) {
    const territory = area.get(String(store.territoryId || ''));
    const zoneId = String(store.zoneId || territory?.zoneId || '');
    places.set(String(store._id), { zoneId, zoneName: zoneName.get(zoneId) || '', area: territory?.name || '' });
  }
  return { stores, zones, places };
}

/** The stores a zone / store filter selects, or null for every store. */
async function storeIdsFor({ zone, store }) {
  if (isId(store)) return [new mongoose.Types.ObjectId(String(store))];
  if (isId(zone)) {
    const { stores, places } = await placesOfStores();
    return stores.filter((s) => places.get(String(s._id))?.zoneId === String(zone)).map((s) => s._id);
  }
  return null;
}

/** Zone and store choices for a report's filters. */
async function filterOptions() {
  const { stores, zones, places } = await placesOfStores();
  return {
    zones: zones.map((z) => ({ id: String(z._id), name: z.name || z.zoneName || 'Zone' })),
    stores: stores.map((s) => ({ id: String(s._id), name: s.storeName || 'Store', zoneId: places.get(String(s._id))?.zoneId || '' })),
  };
}

const ledgerFor = async (orderIds) => {
  const rows = await FoodTransaction.find({ orderId: { $in: orderIds } }).select('orderId status amounts').lean();
  return new Map(rows.map((row) => [String(row.orderId), row]));
};

/**
 * The split of one order: the ledger's when it has one; otherwise what the pricing implies (the store keeps the food,
 * packaging and handling less its commission, the rider his earning, the platform the rest).
 */
const splitOf = (order, tx) => {
  const p = order.pricing || {};
  const total = Number(p.total) || 0;
  const riderShare = tx?.amounts?.riderShare ?? (Number(order.riderEarning) || 0);
  const storeShare = tx?.amounts?.storeShare ?? Math.max(0, (Number(p.subtotal) || 0) + (Number(p.packagingFee) || 0) + (Number(p.handlingFee) || 0) - (Number(p.storeCommission) || 0) - (Number(p.discount) || 0));
  // What is left of what the customer paid. It is negative when the platform funded a coupon (the store still gets its
  // full share), and it is what keeps the three shares adding up to the amount paid.
  const left = total - storeShare - riderShare;
  const recorded = tx?.amounts?.platformNetProfit ?? (Number(order.platformProfit) || null);
  const adminShare = recorded !== null && recorded !== undefined && Math.abs(storeShare + riderShare + recorded - total) < 0.01 ? recorded : left;
  return { storeShare: money(storeShare), riderShare: money(riderShare), adminShare: money(adminShare) };
};

const deliveredAtOf = (order) =>
  order.deliveryState?.deliveredAt
  || [...(order.statusHistory || [])].reverse().find((h) => h.to === 'delivered')?.at
  || order.updatedAt
  || order.createdAt;

// ---------------------------------------------------------------------------------------------------------------
// Daily Sales & Cash Audit
// ---------------------------------------------------------------------------------------------------------------

/** One day's delivered orders (India time), with the money split, cash vs online, per store and per rider. */
export async function getDailySalesReport(dateRaw) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(dateRaw || ''))
    ? String(dateRaw)
    : new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const start = new Date(`${date}T00:00:00.000${IST}`);
  const end = new Date(`${date}T23:59:59.999${IST}`);

  const orders = await FoodOrder.find({
    orderStatus: 'delivered',
    $or: [
      { 'deliveryState.deliveredAt': { $gte: start, $lte: end } },
      { 'deliveryState.deliveredAt': null, updatedAt: { $gte: start, $lte: end } },
    ],
  })
    .select('order_id storeId customerName customerPhone userId items pricing payment riderEarning platformProfit dispatch.deliveryPartnerId deliveryState.deliveredAt statusHistory createdAt updatedAt')
    .populate('storeId', 'storeName city')
    .populate('dispatch.deliveryPartnerId', 'name phone vehicleType')
    .sort({ 'deliveryState.deliveredAt': -1, updatedAt: -1 })
    .lean();
  const ledger = await ledgerFor(orders.map((o) => o._id));

  const foodOrders = [];
  const stores = new Map();
  const riders = new Map();

  for (const order of orders) {
    const p = order.pricing || {};
    const totalPaid = money(p.total);
    const { storeShare, riderShare, adminShare } = splitOf(order, ledger.get(String(order._id)));
    const method = String(order.payment?.method || 'cash').toLowerCase();
    const isCod = method === 'cash';
    const isRiderQr = method === 'razorpay_qr';
    const deliveredAt = deliveredAtOf(order);
    const minutes = order.createdAt && deliveredAt ? Math.round((new Date(deliveredAt) - new Date(order.createdAt)) / 60000) : null;
    const store = order.storeId || {};
    const rider = order.dispatch?.deliveryPartnerId || null;

    const row = {
      id: order._id,
      orderId: order.order_id || String(order._id),
      orderType: 'food',
      storeId: store._id ? String(store._id) : null,
      storeName: store.storeName || 'Store',
      customer: { id: order.userId || null, name: order.customerName || 'Customer', phone: order.customerPhone || '' },
      deliveryPartner: rider ? { id: rider._id, name: rider.name || 'Rider', phone: rider.phone || '', vehicleType: rider.vehicleType || 'Bike' } : null,
      pricing: {
        subtotal: money(p.subtotal),
        packagingFee: money(p.packagingFee),
        handlingFee: money(p.handlingFee),
        deliveryFee: money(p.deliveryFee),
        platformFee: money(p.platformFee),
        tax: money(p.tax),
        discount: money(p.discount),
        totalPaid,
        commission: money(p.storeCommission),
      },
      shares: { storeEarned: storeShare, adminEarned: adminShare, riderEarned: riderShare },
      payment: {
        method: order.payment?.method || 'cash',
        isCod,
        isRiderQr,
        isOnline: !isCod,
        status: order.payment?.status || '',
        codCollected: isCod ? totalPaid : 0,
        onlinePaid: isCod ? 0 : totalPaid,
      },
      itemCount: (order.items || []).length,
      itemsSummary: (order.items || []).slice(0, 3).map((i) => `${i.quantity || 1}x ${i.name || 'Item'}`).join(', '),
      createdAt: order.createdAt,
      deliveredAt,
      deliveryDurationMinutes: minutes !== null && minutes >= 0 ? minutes : null,
    };
    foodOrders.push(row);

    if (row.storeId) {
      const s = stores.get(row.storeId) || { storeId: row.storeId, storeName: row.storeName, area: store.city || '', ordersCount: 0, grossSales: 0, commissionDeducted: 0, netPayable: 0 };
      s.ordersCount += 1;
      s.grossSales = money(s.grossSales + totalPaid);
      s.commissionDeducted = money(s.commissionDeducted + row.pricing.commission);
      s.netPayable = money(s.netPayable + storeShare);
      stores.set(row.storeId, s);
    }

    if (rider?._id) {
      const key = String(rider._id);
      const r = riders.get(key) || {
        partnerId: key, name: rider.name || 'Rider', phone: rider.phone || '', vehicleType: rider.vehicleType || 'Bike',
        foodOrdersCount: 0, totalOrdersCount: 0, foodEarnings: 0, totalEarnings: 0,
        codCashCollected: 0, onlinePaymentsHandled: 0, qrPaymentsCollected: 0, ordersList: [],
      };
      r.foodOrdersCount += 1;
      r.totalOrdersCount += 1;
      r.foodEarnings = money(r.foodEarnings + riderShare);
      r.totalEarnings = money(r.totalEarnings + riderShare);
      if (isCod) r.codCashCollected = money(r.codCashCollected + totalPaid);
      else r.onlinePaymentsHandled = money(r.onlinePaymentsHandled + totalPaid);
      if (isRiderQr) r.qrPaymentsCollected = money(r.qrPaymentsCollected + totalPaid);
      r.ordersList.push({
        orderId: row.orderId, orderType: 'food', storeName: row.storeName, totalPaid, riderEarning: riderShare,
        paymentMethod: row.payment.method, isCod, createdAt: row.createdAt, deliveredAt, deliveryDurationMinutes: row.deliveryDurationMinutes,
      });
      riders.set(key, r);
    }
  }

  const sum = (pick) => money(foodOrders.reduce((n, o) => n + pick(o), 0));
  const timed = foodOrders.filter((o) => typeof o.deliveryDurationMinutes === 'number');
  const foodSummary = {
    totalOrders: foodOrders.length,
    totalCustomerPaid: sum((o) => o.pricing.totalPaid),
    totalSubtotal: sum((o) => o.pricing.subtotal),
    totalDeliveryFee: sum((o) => o.pricing.deliveryFee),
    totalPackagingFee: sum((o) => o.pricing.packagingFee),
    totalHandlingFee: sum((o) => o.pricing.handlingFee),
    totalPlatformFee: sum((o) => o.pricing.platformFee),
    totalTax: sum((o) => o.pricing.tax),
    totalDiscounts: sum((o) => o.pricing.discount),
    totalStoreEarned: sum((o) => o.shares.storeEarned),
    totalAdminEarned: sum((o) => o.shares.adminEarned),
    totalRiderEarned: sum((o) => o.shares.riderEarned),
    totalCodCollected: sum((o) => o.payment.codCollected),
    totalOnlinePaid: sum((o) => o.payment.onlinePaid),
    avgDeliveryTimeMinutes: timed.length ? Math.round(timed.reduce((n, o) => n + o.deliveryDurationMinutes, 0) / timed.length) : 0,
  };

  return {
    date,
    overallSummary: {
      totalOrders: foodSummary.totalOrders,
      totalCustomerPaid: foodSummary.totalCustomerPaid,
      totalStoreEarned: foodSummary.totalStoreEarned,
      totalAdminEarned: foodSummary.totalAdminEarned,
      totalRiderEarned: foodSummary.totalRiderEarned,
      totalCodCollected: foodSummary.totalCodCollected,
      totalOnlinePaid: foodSummary.totalOnlinePaid,
      avgDeliveryTimeMinutes: foodSummary.avgDeliveryTimeMinutes,
    },
    foodSummary,
    foodOrders,
    deliveryBoysSummary: [...riders.values()].sort((a, b) => b.totalOrdersCount - a.totalOrdersCount),
    storesSummary: [...stores.values()].sort((a, b) => b.grossSales - a.grossSales),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Transaction Report
// ---------------------------------------------------------------------------------------------------------------

/** Every order's money (from the order and its ledger row), with completed / refunded totals and who earned what. */
const TX_BUCKETS = ['delivered', 'cancelled', 'refunded', 'pending'];
const TX_BUCKET = { delivered: 'delivered', cancelled: 'cancelled', refunded: 'refunded' };

export async function getTransactionReport(query = {}) {
  const match = {};
  const created = dateRange(query);
  if (created) match.createdAt = created;
  const storeIds = await storeIdsFor(query);
  if (storeIds) match.storeId = { $in: storeIds };
  // Both the search and "a real sale" are $or conditions: combine them with $and so neither replaces the other
  const and = [SALE_PAYMENT];
  if (String(query.search || '').trim()) {
    const regex = { $regex: escapeRegex(String(query.search).trim()), $options: 'i' };
    and.push({ $or: [{ order_id: regex }, { customerName: regex }] });
  }

  const orders = await FoodOrder.find({ ...match, $and: and })
    .select('order_id storeId customerName customerPhone pricing payment orderStatus riderEarning platformProfit createdAt')
    .populate('storeId', 'storeName')
    .sort({ createdAt: -1 })
    .limit(REPORT_CAP)
    .lean();
  const ledger = await ledgerFor(orders.map((o) => o._id));

  const summary = { completedTransaction: 0, refundedTransaction: 0, adminEarning: 0, storeEarning: 0, deliverymanEarning: 0 };
  const transactions = orders.map((order) => {
    const p = order.pricing || {};
    const tx = ledger.get(String(order._id));
    const cancelled = CANCELLED.includes(order.orderStatus);
    const refunded = tx?.status === 'refunded' || order.payment?.status === 'refunded';
    const delivered = order.orderStatus === 'delivered';
    const total = money(p.total);

    if (delivered && !refunded) {
      const { storeShare, riderShare, adminShare } = splitOf(order, tx);
      summary.completedTransaction += total;
      summary.adminEarning += adminShare;
      summary.storeEarning += storeShare;
      summary.deliverymanEarning += riderShare;
    }
    if (refunded) summary.refundedTransaction += total;

    return {
      id: order._id,
      orderId: order.order_id || String(order._id),
      store: order.storeId?.storeName || 'N/A',
      customerName: order.customerName || order.customerPhone || 'Customer',
      totalItemAmount: money(p.subtotal),
      couponDiscount: money(p.discount),
      vatTax: money(p.tax),
      deliveryCharge: money(p.deliveryFee),
      platformFee: money(p.platformFee),
      orderAmount: total,
      status: refunded ? 'refunded' : cancelled ? 'cancelled' : delivered ? 'delivered' : (tx?.status || order.payment?.status || order.orderStatus),
      orderStatus: order.orderStatus,
      paymentMethod: order.payment?.method || '',
      createdAt: order.createdAt,
    };
  });
  for (const key of Object.keys(summary)) summary[key] = money(summary[key]);

  // The cards and counts cover every matching order; ?status= and the page only narrow the table
  const statusCounts = { all: transactions.length, delivered: 0, cancelled: 0, refunded: 0, pending: 0 };
  for (const t of transactions) statusCounts[TX_BUCKET[t.status] || 'pending'] += 1;
  const wanted = String(query.status || '').toLowerCase();
  const shown = TX_BUCKETS.includes(wanted) ? transactions.filter((t) => (TX_BUCKET[t.status] || 'pending') === wanted) : transactions;
  const paged = pageOf(shown, query);
  return { transactions: paged.rows, total: shown.length, page: paged.page, pageSize: paged.pageSize, pages: paged.pages, summary, statusCounts, filters: await filterOptions() };
}

// ---------------------------------------------------------------------------------------------------------------
// Store Report
// ---------------------------------------------------------------------------------------------------------------

/** Per store: menu items it sells, delivered orders and their value, discounts, commission, tax, and ratings. */
export async function getStoreReport(query = {}) {
  const storeFilter = {};
  const status = String(query.all || query.status || '').trim().toLowerCase();
  if (status === 'active') Object.assign(storeFilter, { approvalStatus: 'Approved', isActive: { $ne: false } });
  else if (status === 'inactive') storeFilter.$or = [{ approvalStatus: { $ne: 'Approved' } }, { isActive: false }];
  if (isId(query.store)) storeFilter._id = new mongoose.Types.ObjectId(String(query.store));
  const zoneStoreIds = isId(query.zone) ? await storeIdsFor({ zone: query.zone }) : null;
  if (zoneStoreIds) storeFilter._id = storeFilter._id ? { $in: zoneStoreIds.filter((id) => String(id) === String(storeFilter._id)) } : { $in: zoneStoreIds };
  if (String(query.search || '').trim()) {
    const regex = { $regex: escapeRegex(String(query.search).trim()), $options: 'i' };
    storeFilter.$and = [{ $or: [{ storeName: regex }, { city: regex }, { code: regex }] }];
  }

  const stores = await FoodStore.find(storeFilter).sort({ storeName: 1 }).limit(REPORT_CAP).select('storeName code city approvalStatus isActive').lean();
  const { places } = await placesOfStores();
  const filters = await filterOptions();
  const empty = { totalOrders: 0, totalAmount: 0, totalDiscount: 0, totalCommission: 0, totalTax: 0, averageRating: 0, activeStores: 0 };
  const storeIds = stores.map((s) => s._id);
  if (!storeIds.length) return { stores: [], total: 0, page: 1, pageSize: 25, pages: 1, summary: empty, filters };

  const orderMatch = { storeId: { $in: storeIds }, orderStatus: 'delivered', ...SALE_PAYMENT };
  const created = dateRange(query);
  if (created) orderMatch.createdAt = created;

  const [menu, sales, ratings] = await Promise.all([
    StoreProductPrice.aggregate([
      { $match: { storeId: { $in: storeIds }, status: 'ACTIVE' } },
      { $group: { _id: '$storeId', n: { $sum: 1 } } },
    ]),
    FoodOrder.aggregate([
      { $match: orderMatch },
      {
        $group: {
          _id: '$storeId',
          orders: { $sum: 1 },
          amount: { $sum: { $ifNull: ['$pricing.total', 0] } },
          discount: { $sum: { $ifNull: ['$pricing.discount', 0] } },
          commission: { $sum: { $ifNull: ['$pricing.storeCommission', 0] } },
          tax: { $sum: { $ifNull: ['$pricing.tax', 0] } },
        },
      },
    ]),
    // ratings given in the same period (by the date the order was placed)
    FoodOrder.aggregate([
      { $match: { storeId: { $in: storeIds }, 'ratings.store.rating': { $gte: 1 }, ...(created ? { createdAt: created } : {}) } },
      { $group: { _id: '$storeId', avg: { $avg: '$ratings.store.rating' }, n: { $sum: 1 } } },
    ]),
  ]);
  const menuOf = new Map(menu.map((m) => [String(m._id), m.n]));
  const salesOf = new Map(sales.map((x) => [String(x._id), x]));
  const ratingOf = new Map(ratings.map((r) => [String(r._id), r]));

  let rows = stores.map((store) => {
    const key = String(store._id);
    const x = salesOf.get(key) || {};
    const r = ratingOf.get(key);
    return {
      _id: store._id,
      storeName: store.storeName || '',
      code: store.code || '',
      city: store.city || '',
      zoneName: places.get(key)?.zoneName || '',
      area: places.get(key)?.area || '',
      zoneId: places.get(key)?.zoneId || '',
      status: store.approvalStatus === 'Approved' && store.isActive !== false ? 'active' : String(store.approvalStatus || 'pending').toLowerCase(),
      totalFood: menuOf.get(key) || 0,
      totalOrder: x.orders || 0,
      totalOrderAmount: money(x.amount),
      totalDiscountGiven: money(x.discount),
      totalAdminCommission: money(x.commission),
      totalVATTAX: money(x.tax),
      averageRatings: r ? Math.round(r.avg * 10) / 10 : 0,
      reviews: r?.n || 0,
    };
  });
  const sort = String(query.sort || 'amount');
  const by = { amount: (a, b) => b.totalOrderAmount - a.totalOrderAmount, orders: (a, b) => b.totalOrder - a.totalOrder, rating: (a, b) => b.averageRatings - a.averageRatings, name: (a, b) => a.storeName.localeCompare(b.storeName) };
  rows = rows.sort(by[sort] || by.amount).map((row, i) => ({ ...row, sl: i + 1 }));

  const rated = rows.filter((r) => r.reviews > 0);
  const summary = {
    totalOrders: rows.reduce((n, r) => n + r.totalOrder, 0),
    totalAmount: money(rows.reduce((n, r) => n + r.totalOrderAmount, 0)),
    totalDiscount: money(rows.reduce((n, r) => n + r.totalDiscountGiven, 0)),
    totalCommission: money(rows.reduce((n, r) => n + r.totalAdminCommission, 0)),
    totalTax: money(rows.reduce((n, r) => n + r.totalVATTAX, 0)),
    averageRating: rated.length ? Math.round((rated.reduce((n, r) => n + r.averageRatings * r.reviews, 0) / rated.reduce((n, r) => n + r.reviews, 0)) * 10) / 10 : 0,
    activeStores: rows.filter((r) => r.status === 'active').length,
  };
  const paged = pageOf(rows, query);
  return { stores: paged.rows, total: rows.length, page: paged.page, pageSize: paged.pageSize, pages: paged.pages, summary, filters };
}

// ---------------------------------------------------------------------------------------------------------------
// Tax Report
// ---------------------------------------------------------------------------------------------------------------

const taxMatch = (query, extra = {}) => {
  const match = { orderStatus: 'delivered', ...SALE_PAYMENT, ...extra };
  const created = dateRange(query);
  if (created) match.createdAt = created;
  return match;
};

/** Tax collected on delivered orders, per store, with the order value and the average tax rate. */
export async function getTaxReport(query = {}) {
  const match = taxMatch(query);
  const storeIds = await storeIdsFor(query);
  if (storeIds) match.storeId = { $in: storeIds };
  const rows = await FoodOrder.aggregate([
    { $match: match },
    { $group: { _id: '$storeId', orders: { $sum: 1 }, itemTotal: { $sum: { $ifNull: ['$pricing.subtotal', 0] } }, tax: { $sum: { $ifNull: ['$pricing.tax', 0] } }, total: { $sum: { $ifNull: ['$pricing.total', 0] } } } },
  ]);
  const names = new Map((await FoodStore.find({ _id: { $in: rows.map((r) => r._id) } }).select('storeName city').lean()).map((st) => [String(st._id), st]));
  let reports = rows.map((r) => ({
    id: r._id,
    incomeSource: names.get(String(r._id))?.storeName || 'Unknown store',
    city: names.get(String(r._id))?.city || '',
    orderCount: r.orders,
    itemTotal: money(r.itemTotal),
    totalTax: money(r.tax),
    totalIncome: money(r.total),
    taxRate: r.itemTotal > 0 ? Math.round((r.tax / r.itemTotal) * 1000) / 10 : 0,
  }));
  const term = String(query.search || '').trim().toLowerCase();
  if (term) reports = reports.filter((r) => r.incomeSource.toLowerCase().includes(term) || r.city.toLowerCase().includes(term));
  reports.sort((a, b) => b.totalTax - a.totalTax);
  const stats = {
    stores: reports.length,
    orders: reports.reduce((n, r) => n + r.orderCount, 0),
    itemTotal: money(reports.reduce((n, r) => n + r.itemTotal, 0)),
    totalTax: money(reports.reduce((n, r) => n + r.totalTax, 0)),
    totalIncome: money(reports.reduce((n, r) => n + r.totalIncome, 0)),
  };
  const paged = pageOf(reports.map((r, i) => ({ ...r, sl: i + 1 })), query);
  return { reports: paged.rows, total: reports.length, page: paged.page, pageSize: paged.pageSize, pages: paged.pages, stats, filters: await filterOptions() };
}

/** One store's delivered orders and the tax on each, for the same period. */
export async function getTaxReportDetail(storeId, query = {}) {
  if (!isId(storeId)) throw new ValidationError('Invalid store ID');
  const orders = await FoodOrder.find(taxMatch(query, { storeId: new mongoose.Types.ObjectId(String(storeId)) }))
    .select('order_id pricing createdAt')
    .sort({ createdAt: -1 })
    .limit(REPORT_CAP)
    .lean();
  const store = await FoodStore.findById(storeId).select('storeName').lean();
  const rows = orders.map((o) => ({
    id: o._id,
    orderId: o.order_id || String(o._id),
    itemTotal: money(o.pricing?.subtotal),
    taxAmount: money(o.pricing?.tax),
    totalAmount: money(o.pricing?.total),
    date: o.createdAt,
  }));
  return {
    storeName: store?.storeName || 'Unknown store',
    totalTax: money(rows.reduce((n, r) => n + r.taxAmount, 0)),
    totalAmount: money(rows.reduce((n, r) => n + r.totalAmount, 0)),
    orders: rows,
  };
}

/** The order report's status buckets (the page's status cards), named as in the All Orders page. */
export const ORDER_STATUS_LABELS = ['Scheduled', 'Placed', 'Confirmed', 'Preparing', 'Ready', 'Out For Delivery', 'Delivered', 'Cancelled', 'Payment Failed', 'Refunded'];
const displayStatusOf = (order) => {
  if (order.payment?.status === 'refunded' || order.payment?.refund?.status === 'processed') return 'Refunded';
  const s = order.orderStatus;
  if (CANCELLED.includes(s)) return 'Cancelled';
  if (order.payment?.status === 'failed') return 'Payment Failed';
  if (s === 'delivered') return 'Delivered';
  if (['picked_up', 'reached_drop'].includes(s)) return 'Out For Delivery';
  if (['ready_for_pickup', 'reached_pickup'].includes(s)) return 'Ready';
  if (s === 'preparing') return 'Preparing';
  if (s === 'confirmed') return order.scheduledAt && new Date(order.scheduledAt) > new Date() ? 'Scheduled' : 'Confirmed';
  return order.scheduledAt && new Date(order.scheduledAt) > new Date() ? 'Scheduled' : 'Placed';
};

/** Orders in the period (any date range, store, zone, customer, status or search), with counts and money for all of them. */
export async function getOrderReport(query = {}) {
  const match = {};
  const created = dateRange(query);
  if (created) match.createdAt = created;
  const storeIds = await storeIdsFor(query);
  if (storeIds) match.storeId = { $in: storeIds };
  if (isId(query.customer)) match.userId = new mongoose.Types.ObjectId(String(query.customer));

  const orders = await FoodOrder.find(match)
    .select('order_id storeId userId customerName customerPhone pricing payment orderStatus scheduledAt createdAt')
    .populate('storeId', 'storeName')
    .sort({ createdAt: -1 })
    .limit(REPORT_CAP)
    .lean();

  const { places } = await placesOfStores();
  const customers = new Map();
  let rows = orders.map((order) => {
    const p = order.pricing || {};
    const customerId = order.userId ? String(order.userId) : '';
    const customerName = order.customerName || order.customerPhone || 'Customer';
    if (customerId && !customers.has(customerId)) customers.set(customerId, customerName);
    return {
      id: order._id,
      orderId: order.order_id || String(order._id),
      storeId: order.storeId?._id ? String(order.storeId._id) : '',
      store: order.storeId?.storeName || '',
      customerId,
      customerName,
      zoneId: places.get(String(order.storeId?._id || ''))?.zoneId || '',
      paymentMethod: order.payment?.method || '',
      totalItemAmount: money(p.subtotal),
      couponDiscount: money(p.discount),
      vatTax: money(p.tax),
      deliveryCharge: money(p.deliveryFee),
      platformFee: money(p.platformFee),
      totalAmount: money(p.total),
      orderStatus: displayStatusOf(order),
      createdAt: order.createdAt,
    };
  });

  const term = String(query.search || '').trim().toLowerCase();
  if (term) rows = rows.filter((r) => [r.orderId, r.store, r.customerName].some((v) => String(v || '').toLowerCase().includes(term)));
  if (isId(query.zone)) rows = rows.filter((r) => r.zoneId === String(query.zone));

  // Counts and money cover everything the filters above select; ?status= and the page only narrow the table
  const statusCounts = Object.fromEntries(ORDER_STATUS_LABELS.map((label) => [label, 0]));
  let deliveredAmount = 0;
  let grossAmount = 0;
  for (const r of rows) {
    statusCounts[r.orderStatus] += 1;
    if (r.orderStatus === 'Delivered') deliveredAmount += r.totalAmount;
    if (!['Cancelled', 'Payment Failed', 'Refunded'].includes(r.orderStatus)) grossAmount += r.totalAmount;
  }
  const wanted = ORDER_STATUS_LABELS.find((label) => label.toLowerCase() === String(query.status || '').trim().toLowerCase());
  const shown = wanted ? rows.filter((r) => r.orderStatus === wanted) : rows;
  const paged = pageOf(shown, query);

  const options = await filterOptions();
  return {
    orders: paged.rows,
    total: shown.length,
    page: paged.page,
    pageSize: paged.pageSize,
    pages: paged.pages,
    statusCounts,
    summary: { orders: rows.length, deliveredAmount: money(deliveredAmount), grossAmount: money(grossAmount) },
    filters: {
      ...options,
      customers: [...customers.entries()].map(([id, name]) => ({ id, name })).sort((x, y) => x.name.localeCompare(y.name)),
    },
  };
}
