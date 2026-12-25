import mongoose from 'mongoose';
import { FoodOrder } from '../../orders/models/order.model.js';
import { FoodTransaction } from '../../orders/models/foodTransaction.model.js';
import { FoodStore } from '../../store/models/store.model.js';
import { FoodFranchise } from '../../franchise/models/franchise.model.js';
import { FoodBusinessSettings } from '../../admin/models/businessSettings.model.js';
import { ForbiddenError, ValidationError } from '../../../../core/auth/errors.js';
import { paymentChannel, r2 } from './orderSplit.js';

// GST report for filing (super admin; the super admin collects the GST in the online payment flow).
// What it shows is exactly what was charged on each order (orders/services/order-pricing.service.js):
//   taxable value = food after the coupon discount + handling charge
//   GST           = the tax on the order, shown as CGST + SGST in equal halves (the bill shows it the same way)
//   other charges = packaging, delivery and platform fees, which were billed without GST
// One row per delivered order, dated by its delivery (when the supply was completed), at the rate it was placed with.
// Orders fully refunded after delivery are listed apart and not counted. Items the kitchen could not make were already
// taken off the order's bill and tax. Cancelled orders carry no GST.

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || '')) && /^[a-f0-9]{24}$/i.test(String(v));
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const roleOf = (u) => String(u?.role || '').trim().replace(/-/g, '_').toUpperCase();
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const RESTAURANT_SAC = '996331';   // restaurant / food serving services
const MAX_DAYS = 366;

function rangeOf(q = {}) {
  const now = new Date();
  if (MONTH_RE.test(String(q.month || ''))) {
    const [y, m] = q.month.split('-').map(Number);
    return { from: new Date(y, m - 1, 1), to: new Date(y, m, 0, 23, 59, 59, 999), label: q.month };
  }
  const from = DATE_RE.test(String(q.from || '')) ? new Date(`${q.from}T00:00:00`) : new Date(now.getFullYear(), now.getMonth(), 1);
  const to = DATE_RE.test(String(q.to || '')) ? new Date(`${q.to}T23:59:59.999`) : now;
  if (to < from) throw new ValidationError('The end date cannot be before the start date.');
  if ((to - from) / 86400000 > MAX_DAYS) throw new ValidationError('Choose at most one year.');
  return { from, to, label: `${from.toISOString().slice(0, 10)} to ${to.toISOString().slice(0, 10)}` };
}

const deliveredAt = (o) => o.deliveryState?.deliveredAt || o.updatedAt || o.createdAt;

/** One order's GST line. */
export function gstLine(o) {
  const p = o.pricing || {};
  const taxable = r2(Math.max(0, (Number(p.subtotal) || 0) - (Number(p.discount) || 0)) + (Number(p.handlingFee) || 0));
  const tax = r2(Number(p.tax) || 0);
  const cgst = r2(tax / 2);
  const sgst = r2(tax - cgst);
  const invoiceValue = r2(Number(p.total) || 0);
  return {
    taxable, rate: Number(p.gstRate) || 0, cgst, sgst, tax, invoiceValue,
    otherCharges: r2(Math.max(0, invoiceValue - taxable - tax)),
  };
}

async function scopeFilter(q) {
  if (isId(q.storeId)) return { storeId: oid(q.storeId) };
  if (isId(q.franchiseId)) {
    const stores = await FoodStore.find({ franchiseId: oid(q.franchiseId) }).select('_id').lean();
    return { storeId: { $in: stores.map((s) => s._id) } };
  }
  return {};
}

/** The report: totals, by rate, by store, by month, every invoice line, and refunded orders apart. */
export async function gstReport(user, q = {}) {
  if (!['SUPERADMIN', 'SUPER_ADMIN'].includes(roleOf(user))) throw new ForbiddenError('Only the super admin can see the GST report.');
  const { from, to, label } = rangeOf(q);
  const orders = await FoodOrder.find({
    ...(await scopeFilter(q)),
    orderStatus: 'delivered',
    $or: [
      { 'deliveryState.deliveredAt': { $gte: from, $lte: to } },
      { 'deliveryState.deliveredAt': null, updatedAt: { $gte: from, $lte: to } },
    ],
  }).select('orderId order_id storeId orderStatus payment.method payment.status pricing deliveryState.deliveredAt createdAt updatedAt').lean();
  orders.sort((a, b) => new Date(deliveredAt(a)) - new Date(deliveredAt(b)));

  const refundedIds = new Set(orders.length
    ? (await FoodTransaction.find({ orderId: { $in: orders.map((o) => o._id) }, status: 'refunded' }).select('orderId').lean()).map((t) => String(t.orderId))
    : []);
  const storeIds = [...new Set(orders.map((o) => String(o.storeId || '')).filter(isId))];
  const stores = storeIds.length ? await FoodStore.find({ _id: { $in: storeIds.map(oid) } }).select('storeName city state franchiseId').lean() : [];
  const storeBy = new Map(stores.map((s) => [String(s._id), s]));
  const franchiseIds = [...new Set(stores.map((s) => String(s.franchiseId || '')).filter(isId))];
  const franchises = franchiseIds.length ? await FoodFranchise.find({ _id: { $in: franchiseIds.map(oid) } }).select('name companyName gstNumber').lean() : [];
  const franchiseBy = new Map(franchises.map((f) => [String(f._id), f]));
  const business = await FoodBusinessSettings.findOne().select('companyName gstin').lean();

  const lines = [];
  const refunded = [];
  for (const o of orders) {
    const store = storeBy.get(String(o.storeId)) || {};
    const franchise = franchiseBy.get(String(store.franchiseId || '')) || {};
    const row = {
      id: String(o._id), invoiceNo: o.orderId || o.order_id || String(o._id), date: deliveredAt(o),
      storeName: store.storeName || '', state: store.state || '', city: store.city || '',
      franchiseId: store.franchiseId ? String(store.franchiseId) : null, franchiseName: franchise.name || franchise.companyName || '', franchiseGstin: franchise.gstNumber || '',
      payment: paymentChannel(o), sac: RESTAURANT_SAC, ...gstLine(o),
    };
    if (refundedIds.has(String(o._id)) || o.payment?.status === 'refunded') refunded.push(row);
    else lines.push(row);
  }

  const zero = () => ({ invoices: 0, taxable: 0, cgst: 0, sgst: 0, tax: 0, otherCharges: 0, invoiceValue: 0 });
  const add = (t, l) => { t.invoices += 1; t.taxable += l.taxable; t.cgst += l.cgst; t.sgst += l.sgst; t.tax += l.tax; t.otherCharges += l.otherCharges; t.invoiceValue += l.invoiceValue; };
  const round = (t) => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, typeof v === 'number' ? r2(v) : v]));
  const totals = zero();
  const byRate = new Map(); const byStore = new Map(); const byState = new Map(); const byMonth = new Map();
  for (const l of lines) {
    add(totals, l);
    const group = (map, key, extra) => { if (!map.has(key)) map.set(key, { ...extra, ...zero() }); add(map.get(key), l); };
    group(byRate, l.rate, { rate: l.rate });
    group(byStore, l.storeName + l.state, { storeName: l.storeName, state: l.state, franchiseId: l.franchiseId, franchiseName: l.franchiseName, franchiseGstin: l.franchiseGstin });
    group(byState, l.state || 'Unknown', { state: l.state || 'Unknown' });
    const d = new Date(l.date);
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    group(byMonth, month, { month });
  }
  return {
    period: { from, to, label },
    supplier: { name: business?.companyName || '', gstin: business?.gstin || '' },
    sac: RESTAURANT_SAC,
    totals: round(totals),
    byRate: [...byRate.values()].map(round).sort((a, b) => a.rate - b.rate),
    byState: [...byState.values()].map(round).sort((a, b) => b.tax - a.tax),
    byStore: [...byStore.values()].map(round).sort((a, b) => b.tax - a.tax),
    byMonth: [...byMonth.values()].map(round).sort((a, b) => a.month.localeCompare(b.month)),
    lines,
    refunded: { count: refunded.length, tax: r2(refunded.reduce((n, l) => n + l.tax, 0)), lines: refunded },
  };
}

const csvCell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  // keep spreadsheet formulas out of exported text (=, +, -, @ at the start)
  const safe = /^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const ymd = (v) => { const d = new Date(v); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** The invoice lines as CSV (one row per order), with refunded orders marked. */
export function gstReportCsv(report) {
  const head = ['Invoice no', 'Invoice date', 'Store', 'City', 'State (place of supply)', 'Franchise', 'Franchise GSTIN', 'SAC', 'GST rate %', 'Taxable value', 'CGST', 'SGST', 'Total GST', 'Other charges (no GST)', 'Invoice value', 'Payment', 'Status'];
  const row = (l, status) => [l.invoiceNo, ymd(l.date), l.storeName, l.city, l.state, l.franchiseName, l.franchiseGstin, l.sac, l.rate, l.taxable, l.cgst, l.sgst, l.tax, l.otherCharges, l.invoiceValue, l.payment, status];
  const rows = [head, ...report.lines.map((l) => row(l, 'Counted')), ...report.refunded.lines.map((l) => row(l, 'Refunded (not counted)'))];
  const t = report.totals;
  rows.push([], ['Total (counted)', '', '', '', '', '', '', '', '', t.taxable, t.cgst, t.sgst, t.tax, t.otherCharges, t.invoiceValue, '', `${t.invoices} invoices`]);
  return `\uFEFF${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
