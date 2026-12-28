import mongoose from 'mongoose';
import { FoodFranchise } from '../../franchise/models/franchise.model.js';
import { FoodDeliveryCashDeposit } from '../../delivery/models/foodDeliveryCashDeposit.model.js';
import { FranchiseCashPayment } from '../models/franchiseCashPayment.model.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../../../../core/auth/errors.js';
import { franchiseOf } from '../../payouts/services/payout.service.js';
import { franchiseBalance, HOLD_HOURS } from '../../payouts/services/payoutBalance.service.js';
import {
  createRazorpayOrder, getRazorpayKeyId, isRazorpayConfigured, verifyPaymentSignature,
} from '../../orders/helpers/razorpay.helper.js';
import { logger } from '../../../../utils/logger.js';
import { r2, expireStalePayments, PENDING_MINUTES } from './cashLedger.service.js';

// A franchise paying the super admin (cash at the counter, 2026-12-28).
//
//   A store keeps the cash it takes at the counter for a pickup order. The super admin's share of it (GST + platform fee
//   + commission) is first taken off what the super admin owes the franchise on its other orders (orderSplit.js
//   franchiseDue, payoutBalance.service.js). Only when the franchise then owes more than it is owed (owedToCompany > 0)
//   does it pay the difference:
//     - Pay to company: Razorpay on the super admin's keys from the franchise admin panel. The amount (at most what is
//       owed) is saved on a Pending row when the payment starts; verify and the webhook only complete that row.
//     - At the office: the super admin records a bank transfer / UPI / cash with its UTR or receipt number (never reused).
//   A completed payment is added to the franchise's earnings, so what it owes goes down by exactly that much.

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || '')) && /^[a-f0-9]{24}$/i.test(String(v));
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const roleOf = (u) => String(u?.role || '').trim().replace(/-/g, '_').toUpperCase();
const EPS = 0.005;
const MAX = 1000000;
const REF_RE = /^[A-Za-z0-9][A-Za-z0-9 \-/]{3,39}$/;
// Without a payment gateway a payment cannot be checked: only a dev server accepts it then (never production)
const canSkipSignature = () => !isRazorpayConfigured() && process.env.NODE_ENV !== 'production';

const paymentView = (p) => ({
  id: String(p._id), amount: r2(p.amount), status: p.status, source: p.source || 'app', method: p.method || '',
  reference: p.reference || p.razorpayPaymentId || '', by: p.source === 'office' ? p.adminName || '' : p.paidByName || '',
  note: p.note || '', date: p.completedAt || p.createdAt,
});

/**
 * Where a franchise stands with the super admin:
 * { owedToCompany, canPay, available, onHold, storeKeptCash, riderKeptCash, paidToCompany, payments }.
 * owedToCompany counts orders past the HOLD_HOURS hold, like every payout figure.
 */
export async function franchiseCompanyAccount(franchiseId, { payments = 20 } = {}) {
  const [b, list] = await Promise.all([
    franchiseBalance(franchiseId),
    payments ? FranchiseCashPayment.find({ franchiseId: oid(franchiseId), status: { $in: ['Completed', 'Pending'] } }).sort({ createdAt: -1 }).limit(payments).lean() : [],
  ]);
  return {
    owedToCompany: b.owedToCompany,
    canPay: b.owedToCompany >= 1,
    available: b.available,           // what the super admin owes the franchise now (Payouts)
    onHold: b.onHold,                 // orders of the last HOLD_HOURS: counted once the hold is over
    holdHours: HOLD_HOURS,
    storeKeptCash: b.storeKeptCash,   // all time: cash the stores took at the counter
    riderKeptCash: b.riderKeptCash,
    paidToCompany: b.paidToCompany,
    payments: list.map(paymentView),
  };
}

/** The receipt number / UTR of an office receipt is never used twice (riders' and franchises' receipts alike). */
export async function assertReferenceUnused(reference) {
  const escaped = reference.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^${escaped}$`, 'i');
  const [rider, franchise] = await Promise.all([
    FoodDeliveryCashDeposit.exists({ reference: re }),
    FranchiseCashPayment.exists({ reference: re }),
  ]);
  if (rider || franchise) throw new ValidationError('This receipt number / UTR was already recorded.');
}

function amountOf(raw, owed) {
  const amount = raw === undefined || raw === null || raw === '' ? owed : Math.round(Number(raw) * 100) / 100;
  if (!Number.isFinite(amount) || amount < 1) throw new ValidationError('Enter an amount of at least ₹1.');
  if (amount > MAX) throw new ValidationError('At most ₹10,00,000 at a time.');
  if (amount > owed + EPS) throw new ValidationError(`Your franchise owes the company ₹${owed.toFixed(2)}: pay at most that.`);
  return amount;
}

/** POST /food/franchise/cash-flow/pay : starts a Pay to company (Razorpay). The amount is checked and saved here. */
export async function startFranchisePayment(user, body = {}) {
  const franchise = await franchiseOf(user);
  await expireStalePayments();
  const { owedToCompany } = await franchiseCompanyAccount(franchise._id, { payments: 0 });
  if (!(owedToCompany >= 1)) throw new ValidationError('Your franchise owes the company nothing right now.');
  const amount = amountOf(body.amount, owedToCompany);
  const amountPaise = Math.round(amount * 100);

  let razorpay;
  if (!isRazorpayConfigured()) {
    if (!canSkipSignature()) throw new ValidationError('Online payment is not available right now. Please try again later.');
    razorpay = { key: getRazorpayKeyId() || 'rzp_test_dummy', orderId: `order_dev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, amount: amountPaise, currency: 'INR' };
  } else {
    const order = await createRazorpayOrder(amountPaise, 'INR', `fr_cash_${String(franchise._id).slice(-8)}_${Date.now()}`);
    razorpay = { key: getRazorpayKeyId(), orderId: String(order.id), amount: Number(order.amount) || amountPaise, currency: order.currency || 'INR' };
  }
  const row = await FranchiseCashPayment.create({
    franchiseId: franchise._id, amount: Math.round(razorpay.amount) / 100, status: 'Pending', source: 'app', method: 'razorpay',
    razorpayOrderId: razorpay.orderId, paidById: isId(user.userId) ? oid(user.userId) : undefined, paidByName: user.name || user.email || '',
  });
  return { paymentId: String(row._id), amount: row.amount, owedToCompany, expiresInMinutes: PENDING_MINUTES, razorpay };
}

/** Pending (or closed as Expired, when Razorpay still took the money) -> Completed, once. Null when it was neither. */
async function completePayment(rowId, paymentId) {
  try {
    return await FranchiseCashPayment.findOneAndUpdate(
      { _id: rowId, status: { $in: ['Pending', 'Expired'] } },
      { $set: { status: 'Completed', razorpayPaymentId: paymentId, completedAt: new Date() }, $unset: { expiredAt: 1 } },
      { new: true },
    ).lean();
  } catch (err) {
    if (err?.code === 11000) throw new ValidationError('This payment was already recorded.');
    throw err;
  }
}

/** POST /food/franchise/cash-flow/pay/verify : Razorpay's checkout handler. Only the saved row is completed. */
export async function verifyFranchisePayment(user, body = {}) {
  const franchise = await franchiseOf(user);
  const orderId = String(body.razorpayOrderId || '').trim();
  const paymentId = String(body.razorpayPaymentId || '').trim();
  const signature = String(body.razorpaySignature || '').trim();
  if (!orderId || !paymentId || !signature) throw new ValidationError('The payment details are missing.');
  const valid = isRazorpayConfigured() ? verifyPaymentSignature(orderId, paymentId, signature) : canSkipSignature();
  if (!valid) throw new ValidationError('Payment verification failed');

  // the same payment never counts twice, for anyone
  const [elsewhere, riderUse] = await Promise.all([
    FranchiseCashPayment.exists({ razorpayPaymentId: paymentId, razorpayOrderId: { $ne: orderId } }),
    FoodDeliveryCashDeposit.exists({ razorpayPaymentId: paymentId }),
  ]);
  if (elsewhere || riderUse) throw new ValidationError('This payment was already recorded.');

  const row = await FranchiseCashPayment.findOne({ franchiseId: franchise._id, razorpayOrderId: orderId }).lean();
  if (!row) throw new NotFoundError('Unknown payment. Start the payment again from Cash Flow.');
  const done = row.status === 'Completed' ? row : (await completePayment(row._id, paymentId)) || await FranchiseCashPayment.findById(row._id).lean();
  return { payment: paymentView(done), account: await franchiseCompanyAccount(franchise._id) };
}

/**
 * Razorpay webhook (payment.captured) for a franchise's Pay to company: completes the row even when the page was closed
 * before it could verify. The amount must match what was saved. True when the Razorpay order is one of these.
 */
export async function completeFranchisePaymentFromWebhook(razorpayOrderId, razorpayPaymentId, amountPaise) {
  if (!razorpayOrderId) return false;
  const row = await FranchiseCashPayment.findOne({ razorpayOrderId: String(razorpayOrderId) }).lean();
  if (!row) return false;
  if (row.status === 'Completed') return true;
  if (Math.round(Number(row.amount) * 100) !== Math.round(Number(amountPaise) || 0)) {
    logger.warn(`Franchise payment ${razorpayOrderId}: captured ${amountPaise} paise but ${row.amount} was expected; left for a check`);
    return true;
  }
  await completePayment(row._id, String(razorpayPaymentId || ''));
  logger.info(`Franchise payment ${razorpayOrderId} completed by webhook (₹${row.amount})`);
  return true;
}

/**
 * POST /food/admin/cash-flow/franchises/:franchiseId/receipts : the super admin records what a franchise paid by bank
 * transfer, UPI or cash. At most what the franchise owes; the UTR / receipt number is never reused.
 */
export async function recordFranchiseReceipt(user, franchiseId, body = {}) {
  if (!['SUPERADMIN', 'SUPER_ADMIN'].includes(roleOf(user))) throw new ForbiddenError('Only the super admin can do this.');
  if (!isId(franchiseId)) throw new NotFoundError('Franchise not found');
  const franchise = await FoodFranchise.findById(franchiseId).select('name companyName').lean();
  if (!franchise) throw new NotFoundError('Franchise not found');
  const name = franchise.name || franchise.companyName || 'This franchise';
  const method = String(body.method || '');
  if (!['cash', 'bank_transfer', 'upi'].includes(method)) throw new ValidationError('Choose how it was paid: bank transfer, UPI or cash.');
  const reference = String(body.reference || '').trim();
  if (!REF_RE.test(reference)) throw new ValidationError(method === 'cash' ? 'Enter the cash receipt number (4 to 40 letters or digits).' : 'Enter the UTR / transaction reference (4 to 40 letters or digits).');
  const { owedToCompany } = await franchiseCompanyAccount(franchiseId, { payments: 0 });
  if (!(owedToCompany >= 1)) throw new ValidationError(`${name} owes the company nothing right now.`);
  const amount = Math.round(Number(body.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount < 1) throw new ValidationError('Enter the amount received (at least ₹1).');
  if (amount > owedToCompany + EPS) throw new ValidationError(`${name} owes ₹${owedToCompany.toFixed(2)}. Record at most that.`);
  await assertReferenceUnused(reference);
  const row = await FranchiseCashPayment.create({
    franchiseId: franchise._id, amount, status: 'Completed', source: 'office', method, reference, completedAt: new Date(),
    adminId: isId(user.userId) ? oid(user.userId) : undefined, adminName: user.name || user.email || 'Super admin',
    note: String(body.note || '').trim().slice(0, 300),
  });
  return { receipt: paymentView(row), account: await franchiseCompanyAccount(franchiseId) };
}
