// Documents the store manager takes out of the panel: the completed orders report (CSV download, or emailed to their own
// account email) and an order's tax invoice. The store comes from the token; another store's order is 404.
import mongoose from 'mongoose';
import { FoodOrder } from '../../orders/models/order.model.js';
import { FoodStore } from '../models/store.model.js';
import { FoodDeliveryPartner } from '../../delivery/models/deliveryPartner.model.js';
import { User } from '../../../../core/users/models/user.model.js';
import { findBusinessSettings, toPublicBusinessInfo } from '../../admin/services/businessSettings.service.js';
import { gstLine, RESTAURANT_SAC } from '../../revenue/services/gstReport.service.js';
import { sendEmail, isEmailConfigured } from '../../../../utils/email.js';
import { ValidationError, NotFoundError, ForbiddenError } from '../../../../core/auth/errors.js';
import { requireStore, findOrder } from './storeOrders.service.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 366;
const MAX_ROWS = 5000;
const COMPLETED = ['picked_up', 'reached_drop', 'delivered'];
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const CANCELLED = /^cancelled/;
const httpError = (message, statusCode) => Object.assign(new Error(message), { statusCode });

/** ?from=YYYY-MM-DD&to=YYYY-MM-DD (local days, both included). Default: today. At most a year. */
export function exportRange(q = {}) {
  const today = new Date();
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const fromStr = DATE_RE.test(String(q.from || '')) ? q.from : ymd(today);
  const toStr = DATE_RE.test(String(q.to || '')) ? q.to : fromStr;
  const from = new Date(`${fromStr}T00:00:00`);
  const to = new Date(`${toStr}T23:59:59.999`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw new ValidationError('Choose valid dates.');
  if (to < from) throw new ValidationError('The end date cannot be before the start date.');
  if ((to - from) / 86400000 > MAX_DAYS) throw new ValidationError('Choose at most one year.');
  return { from, to, fromStr, toStr };
}

const PAYMENT_LABEL = { cash: 'Cash', razorpay: 'Online', razorpay_qr: 'UPI QR', wallet: 'Wallet' };
const itemText = (it) => {
  const bits = [it.size, it.crust].filter(Boolean).join(', ');
  return `${Number(it.quantity) || 1} x ${it.name}${bits ? ` (${bits})` : ''}`;
};

/** One report row per completed order: what the store needs for its records. */
function exportRow(o, riderNames = new Map()) {
  const p = o.pricing || {};
  const g = gstLine(o);
  const crew = (o.kitchen?.crew || []).map((c) => c.name).filter(Boolean);
  return {
    orderId: o.order_id || o.orderId || String(o._id),
    placedAt: o.createdAt ? new Date(o.createdAt).toISOString() : '',
    completedAt: o.deliveryState?.deliveredAt ? new Date(o.deliveryState.deliveredAt).toISOString() : '',
    customer: o.customerName || o.deliveryAddress?.recipient || '',
    orderType: o.isPickup ? 'Pickup' : 'Delivery',
    orderMethod: o.orderMethod || '',
    payment: PAYMENT_LABEL[o.payment?.method] || o.payment?.method || '',
    items: (o.items || []).map(itemText).join('; '),
    itemCount: (o.items || []).reduce((s, it) => s + (Number(it.quantity) || 0), 0),
    subtotal: r2(p.subtotal),
    discount: r2(p.discount),
    couponCode: p.couponCode || '',
    packagingFee: r2(p.packagingFee),
    deliveryFee: r2(p.deliveryFee),
    platformFee: r2(p.platformFee),
    handlingFee: r2(p.handlingFee),
    taxable: g.taxable,
    gstRate: g.rate,
    cgst: g.cgst,
    sgst: g.sgst,
    total: r2(p.total),
    staff: crew.join(', '),
    rider: riderNames.get(String(o.dispatch?.deliveryPartnerId || '')) || '',
    rating: Number(o.ratings?.store?.rating) || '',
  };
}

export const EXPORT_COLUMNS = [
  ['orderId', 'Order ID'], ['placedAt', 'Placed at'], ['completedAt', 'Completed at'], ['customer', 'Customer'],
  ['orderType', 'Type'], ['orderMethod', 'Method'], ['payment', 'Payment'], ['items', 'Items'], ['itemCount', 'Item count'],
  ['subtotal', 'Food (Rs)'], ['discount', 'Discount (Rs)'], ['couponCode', 'Coupon'], ['packagingFee', 'Packaging (Rs)'],
  ['deliveryFee', 'Delivery fee (Rs)'], ['platformFee', 'Platform fee (Rs)'], ['handlingFee', 'Handling (Rs)'],
  ['taxable', 'Taxable value (Rs)'], ['gstRate', 'GST %'], ['cgst', 'CGST (Rs)'], ['sgst', 'SGST (Rs)'], ['total', 'Total (Rs)'],
  ['staff', 'Staff'], ['rider', 'Rider'], ['rating', 'Rating'],
];

// a cell a spreadsheet would run as a formula (=, +, -, @) is written as text
const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (rows) => [EXPORT_COLUMNS.map(([, h]) => h), ...rows.map((r) => EXPORT_COLUMNS.map(([k]) => r[k]))]
  .map((line) => line.map(csvCell).join(','))
  .join('\r\n');

/** GET /food/store/orders/export : completed orders of the caller's store in the range, oldest first. */
export async function completedOrdersReport(user, q = {}) {
  const storeId = requireStore(user);
  const { from, to, fromStr, toStr } = exportRange(q);
  const docs = await FoodOrder.find({
    storeId: new mongoose.Types.ObjectId(String(storeId)),
    orderStatus: { $in: COMPLETED },
    createdAt: { $gte: from, $lte: to },
  }).sort({ createdAt: 1 }).limit(MAX_ROWS + 1).lean();
  if (docs.length > MAX_ROWS) throw new ValidationError(`More than ${MAX_ROWS} orders in this range. Choose a shorter range.`);
  // the order keeps only the rider's id: their names come from the rider records
  const riderIds = [...new Set(docs.map((o) => String(o.dispatch?.deliveryPartnerId || '')).filter((id) => mongoose.isValidObjectId(id)))];
  const riders = riderIds.length ? await FoodDeliveryPartner.find({ _id: { $in: riderIds } }).select('name').lean() : [];
  const riderNames = new Map(riders.map((r) => [String(r._id), r.name || '']));
  const rows = docs.map((o) => exportRow(o, riderNames));
  const totals = rows.reduce((t, r) => ({
    orders: t.orders + 1, subtotal: r2(t.subtotal + r.subtotal), discount: r2(t.discount + r.discount),
    cgst: r2(t.cgst + r.cgst), sgst: r2(t.sgst + r.sgst), total: r2(t.total + r.total),
  }), { orders: 0, subtotal: 0, discount: 0, cgst: 0, sgst: 0, total: 0 });
  const store = await FoodStore.findById(storeId).select('storeName').lean();
  return {
    storeName: store?.storeName || '', from: fromStr, to: toStr, columns: EXPORT_COLUMNS.map(([key, label]) => ({ key, label })),
    rows, totals, fileName: `completed-orders_${fromStr}_to_${toStr}.csv`,
  };
}

/**
 * POST /food/store/orders/export/email : the same report as a CSV attachment, sent only to the signed-in manager's own
 * account email (never to an address typed in, so the panel cannot be used to send mail to anyone).
 */
export async function emailCompletedOrdersReport(user, q = {}) {
  const report = await completedOrdersReport(user, q);
  const me = await User.findById(user.userId).select('email name').lean();
  const to = String(me?.email || '').trim();
  if (!to) throw new ValidationError('Your account has no email address. Add one in your profile first.');
  if (!isEmailConfigured()) throw httpError('Email is not set up on the server yet. Download the file instead.', 503);
  const sent = await sendEmail({
    to,
    subject: `Completed orders ${report.from === report.to ? report.from : `${report.from} to ${report.to}`}${report.storeName ? ` · ${report.storeName}` : ''}`,
    text: `Hello ${me?.name || ''},\n\nThe completed orders report you asked for is attached.\nOrders: ${report.totals.orders}\nTotal billed: Rs ${report.totals.total}\n`,
    attachments: [{ filename: report.fileName, content: `\uFEFF${toCsv(report.rows)}`, contentType: 'text/csv; charset=utf-8' }],
  });
  if (!sent) throw httpError('The email could not be sent. Try again, or download the file instead.', 502);
  return { sentTo: to, orders: report.totals.orders };
}

/**
 * GET /food/store/orders/:orderId/invoice : the order's tax invoice. In the online payment flow the company (super admin)
 * collects every payment and the GST, so the invoice is issued in the company's name with its GSTIN (Business Settings);
 * the outlet that made the food is shown under it. Amounts and GST are exactly what was charged (gstReport.gstLine).
 */
export async function orderInvoice(user, orderId) {
  const storeId = requireStore(user);
  return buildInvoice((await findOrder(orderId, storeId)).toObject(), storeId);
}

/** The same invoice for a franchise admin: any order of their own stores (another franchise's order is 404). */
export async function franchiseOrderInvoice(user, orderId) {
  if (!user?.franchiseId) throw new ForbiddenError('No franchise on this account.');
  if (!mongoose.Types.ObjectId.isValid(String(orderId))) throw new NotFoundError('Order not found');
  const order = await FoodOrder.findOne({ _id: orderId, franchiseId: user.franchiseId }).lean();
  if (!order) throw new NotFoundError('Order not found');
  return buildInvoice(order, order.storeId);
}

async function buildInvoice(order, storeId) {
  if (CANCELLED.test(String(order.orderStatus || ''))) throw new ValidationError('A cancelled order has no invoice.');
  if (!order.pricing) throw new NotFoundError('This order has no bill.');
  const [settings, store] = await Promise.all([
    findBusinessSettings().lean(),
    FoodStore.findById(storeId).select('storeName address city state pincode phone').lean(),
  ]);
  const biz = toPublicBusinessInfo(settings);
  const p = order.pricing;
  const g = gstLine(order);
  const addr = order.deliveryAddress || {};
  return {
    invoiceNumber: `INV-${order.order_id || String(order._id)}`,
    invoiceDate: order.deliveryState?.deliveredAt || order.createdAt,
    orderNumber: order.order_id || String(order._id),
    orderStatus: order.orderStatus,
    placedAt: order.createdAt,
    seller: {
      name: biz.companyName, address: [biz.address, biz.state, biz.pincode].filter(Boolean).join(', '), state: biz.state,
      gstin: biz.gstin, fssai: biz.fssai, phone: biz.supportPhone, email: biz.supportEmail, logo: biz.logo?.url || '',
    },
    outlet: {
      name: store?.storeName || '', address: [store?.address, store?.city, store?.state, store?.pincode].filter(Boolean).join(', '),
      phone: store?.phone || '',
    },
    customer: {
      name: order.customerName || addr.recipient || '',
      phone: order.customerPhone || addr.phone || '',
      address: order.isPickup ? '' : [addr.houseNumber, addr.street, addr.landmark, addr.city, addr.state, addr.pincode].filter(Boolean).join(', '),
    },
    orderType: order.isPickup ? 'Pickup' : 'Delivery',
    payment: { method: PAYMENT_LABEL[order.payment?.method] || order.payment?.method || '', status: order.payment?.status || '' },
    sac: RESTAURANT_SAC,
    lines: (order.items || []).map((it) => ({
      name: it.name,
      details: [it.size, it.crust, ...(it.selectedAddons || []).map((a) => a.name)].filter(Boolean).join(', '),
      quantity: Number(it.quantity) || 1,
      rate: r2(it.price),
      amount: r2((Number(it.price) || 0) * (Number(it.quantity) || 1)),
    })),
    charges: {
      subtotal: r2(p.subtotal), discount: r2(p.discount), couponCode: p.couponCode || '', handlingFee: r2(p.handlingFee),
      taxable: g.taxable, gstRate: g.rate, cgst: g.cgst, sgst: g.sgst,
      packagingFee: r2(p.packagingFee), deliveryFee: r2(p.deliveryFee), platformFee: r2(p.platformFee),
      total: r2(p.total),
    },
    missing: [!biz.companyName && 'company name', !biz.gstin && 'GSTIN'].filter(Boolean),
  };
}
