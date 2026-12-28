import mongoose from 'mongoose';
import { FoodPayout } from '../models/payout.model.js';
import { FoodStore } from '../../store/models/store.model.js';
import { FoodFranchise } from '../../franchise/models/franchise.model.js';
import { StoreManager } from '../../franchise/models/storeManager.model.js';
import { FoodDeliveryPartner } from '../../delivery/models/deliveryPartner.model.js';
import { getDeliveryCashLimitSettings } from '../../admin/services/admin.service.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../../../../core/auth/errors.js';
import { riderBalances, franchiseBalance, HOLD_HOURS } from './payoutBalance.service.js';
import { notifyPayout } from './payoutNotify.service.js';
import { ourPaymentProof } from './paymentProof.js';
import { findKitchenStaffRecord } from '../../store/services/kitchenStaffDirectory.js';

// Requests, payments, rejections and "not received" disputes for every level (see models/payout.model.js).
// Every list and action is scoped from the signed-in token: the super admin pays franchises; a franchise admin pays the
// riders, store managers and kitchen staff of its own stores; a store manager asks for salaries (salary.service.js) and
// pays nobody. A record outside the caller's scope is 404. "Not received" is decided one level above the payer.

export const BANK_CHANGE_HOLD_HOURS = 24;
export const DISPUTE_DAYS = 7;

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || '')) && /^[a-f0-9]{24}$/i.test(String(v));
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const roleOf = (u) => String(u?.role || '').trim().replace(/-/g, '_').toUpperCase();
const isSuper = (u) => ['SUPERADMIN', 'SUPER_ADMIN'].includes(roleOf(u));
export const actorOf = (user, name = '') => ({ role: roleOf(user), userId: isId(user?.userId) ? oid(user.userId) : null, name: name || user?.name || '', at: new Date() });
export const conflict = (message) => Object.assign(new ValidationError(message), { statusCode: 409 });
// a step of the old flow that no longer exists (online payment flow, 2026-12-25)
const gone = (message) => Object.assign(new ValidationError(message), { statusCode: 410 });
const SALARY_KINDS = ['staff_salary', 'manager_salary'];

// ----- what a viewer may see of a payout ----------------------------------------------------------------------------

const maskAccount = (v) => (v ? `${'•'.repeat(Math.max(0, String(v).length - 4))}${String(v).slice(-4)}` : '');

/**
 * The payout as the caller sees it. The payer (who sends the money) and the levels above see the full bank details; the
 * payee sees their own details masked.
 */
export function shapePayout(p, { fullBank = false } = {}) {
  const bank = p.bank || {};
  const paidAt = p.payment?.paidAt || null;
  const disputeOpenUntil = paidAt ? new Date(new Date(paidAt).getTime() + DISPUTE_DAYS * 86400000) : null;
  return {
    id: String(p._id),
    kind: p.kind,
    status: p.status,
    amount: p.amount,
    payee: { type: p.payeeType, id: String(p.payeeId), name: p.payeeName || '' },
    payer: { type: p.payerType, id: p.payerId ? String(p.payerId) : null },
    storeId: p.storeId ? String(p.storeId) : null,
    franchiseId: p.franchiseId ? String(p.franchiseId) : null,
    period: p.period || '',
    salarySheet: p.salarySheet?.workingDays || p.salarySheet?.suggested ? p.salarySheet : null,
    origin: p.origin,
    note: p.note || '',
    bank: fullBank ? { ...bank } : { ...bank, accountNumber: maskAccount(bank.accountNumber) },
    requestedBy: p.requestedBy || {},
    payment: { method: p.payment?.method || '', reference: p.payment?.reference || '', proofUrl: p.payment?.proofUrl || '', paidAt, paidBy: p.payment?.paidBy || {} },
    rejection: p.rejection?.reason ? { reason: p.rejection.reason, at: p.rejection.at, by: p.rejection.by } : null,
    dispute: p.dispute?.status && p.dispute.status !== 'none' ? p.dispute : null,
    canReportNotReceived: p.status === 'paid' && (!p.dispute || p.dispute.status === 'none') && disputeOpenUntil && disputeOpenUntil > new Date(),
    activity: p.activity || [],
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

// ----- bank details -------------------------------------------------------------------------------------------------

const ACCOUNT_RE = /^\d{9,18}$/;
const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const UPI_RE = /^[\w.-]{2,256}@[a-zA-Z]{2,64}$/;

/** Checks and normalises a payout account form; it must hold a bank account (number + IFSC) or a UPI ID. */
export function normalizeAccount(body = {}) {
  const a = {
    accountHolderName: String(body.accountHolderName || '').trim().slice(0, 100),
    accountNumber: String(body.accountNumber || '').replace(/\s/g, ''),
    ifscCode: String(body.ifscCode || '').trim().toUpperCase(),
    bankName: String(body.bankName || '').trim().slice(0, 100),
    upiId: String(body.upiId || '').trim(),
  };
  if (a.accountNumber && !ACCOUNT_RE.test(a.accountNumber)) throw new ValidationError('Account number must be 9 to 18 digits.');
  if (a.ifscCode && !IFSC_RE.test(a.ifscCode)) throw new ValidationError('IFSC code looks wrong (for example HDFC0001234).');
  if (a.upiId && !UPI_RE.test(a.upiId)) throw new ValidationError('UPI ID looks wrong (for example name@okhdfc).');
  if (Boolean(a.accountNumber) !== Boolean(a.ifscCode)) throw new ValidationError('Give both the account number and the IFSC code.');
  if (!a.accountNumber && !a.upiId) throw new ValidationError('Add a bank account or a UPI ID.');
  if (a.accountNumber && !a.accountHolderName) throw new ValidationError('Give the account holder name.');
  return a;
}

export const hasAccount = (a) => Boolean((a?.accountNumber && a?.ifscCode) || a?.upiId);
export const snapshot = (a = {}) => ({
  accountHolderName: a.accountHolderName || '', accountNumber: a.accountNumber || '', ifscCode: a.ifscCode || '', bankName: a.bankName || '', upiId: a.upiId || '',
});
export const accountView = (a) => (a ? {
  accountHolderName: a.accountHolderName || '', accountNumber: maskAccount(a.accountNumber), ifscCode: a.ifscCode || '', bankName: a.bankName || '',
  upiId: a.upiId || '', changedAt: a.changedAt || null, holdUntil: holdUntil(a.changedAt),
} : null);
const holdUntil = (changedAt) => (changedAt ? new Date(new Date(changedAt).getTime() + BANK_CHANGE_HOLD_HOURS * 3600000) : null);
export function assertNoBankHold(changedAt) {
  const until = holdUntil(changedAt);
  if (until && until > new Date()) {
    throw conflict(`Payout details were changed recently. For your safety, payouts can be requested after ${until.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}.`);
  }
}

/** Saves a payout account on a store / franchise / staff record; stamps changedAt when an existing account changes. */
export async function saveAccount(collectionModel, id, body) {
  const next = normalizeAccount(body);
  const doc = await collectionModel.findById(id).select('+payoutAccount').lean();
  if (!doc) throw new NotFoundError('Not found');
  const prev = doc.payoutAccount || {};
  const changed = hasAccount(prev) && ['accountNumber', 'ifscCode', 'upiId'].some((k) => String(prev[k] || '') !== String(next[k] || ''));
  const account = { ...next, changedAt: changed ? new Date() : prev.changedAt || null, updatedAt: new Date() };
  await collectionModel.updateOne({ _id: id }, { $set: { payoutAccount: account } });
  return accountView(account);
}

// ----- scope ----------------------------------------------------------------------------------------------------------

export async function managerStore(user) {
  if (roleOf(user) !== 'STORE_MANAGER') throw new ForbiddenError('Only the store manager can do this.');
  let storeId = user.storeId;
  if (!isId(storeId) && isId(user.userId)) storeId = (await StoreManager.findOne({ userId: user.userId }).select('storeId').lean())?.storeId;
  if (!isId(storeId)) throw new ForbiddenError('No store is linked to your account.');
  const store = await FoodStore.findById(storeId).select('storeName franchiseId +payoutAccount').lean();
  if (!store) throw new NotFoundError('Store not found');
  return store;
}

export async function franchiseOf(user) {
  if (roleOf(user) !== 'FRANCHISE_ADMIN') throw new ForbiddenError('Only the franchise admin can do this.');
  if (!isId(user.franchiseId)) throw new ForbiddenError('No franchise is linked to your account.');
  const franchise = await FoodFranchise.findById(user.franchiseId).select('name companyName +payoutAccount').lean();
  if (!franchise) throw new NotFoundError('Franchise not found');
  return franchise;
}

const STAFF_MANAGER_ROLES = ['STORE_MANAGER', 'store-manager', 'Store Manager'];
const isStaffRole = (role) => !STAFF_MANAGER_ROLES.includes(String(role || ''));

/** A kitchen staff record of the manager's store (kitchen staff have no login: the manager acts for them), or 404. */
async function storeStaffRecord(store, staffId) {
  if (!isId(staffId)) throw new NotFoundError('Staff member not found');
  const staff = await findKitchenStaffRecord(store._id, staffId);
  if (!staff || !isStaffRole(staff.role)) throw new NotFoundError('Staff member not found');
  return staff;
}

const franchiseName = (f) => f?.name || f?.companyName || 'Franchise';

// ----- creating requests ---------------------------------------------------------------------------------------------

export async function createPending(doc) {
  try {
    return await FoodPayout.create(doc);
  } catch (err) {
    if (err?.code === 11000) throw conflict('A payout request is already waiting. Wait for it to be paid or rejected first.');
    throw err;
  }
}

/**
 * The rider's "Withdraw" button: one request to each store that owes the rider something, together at least the minimum
 * withdrawal. A store that already has a waiting request from this rider is skipped.
 */
export async function requestRiderWithdrawals(riderId, { storeId } = {}) {
  const rider = await FoodDeliveryPartner.findById(riderId).select('name status bankAccountHolderName bankAccountNumber bankIfscCode bankName upiId payoutDetailsChangedAt').lean();
  if (!rider) throw new NotFoundError('Delivery partner not found');
  if (rider.status !== 'approved') throw new ForbiddenError('Your account is not active.');
  const bank = { accountHolderName: rider.bankAccountHolderName, accountNumber: rider.bankAccountNumber, ifscCode: rider.bankIfscCode, bankName: rider.bankName, upiId: rider.upiId };
  if (!hasAccount(bank)) throw new ValidationError('Add your bank account or UPI ID in Profile > Bank & Payments first.');
  assertNoBankHold(rider.payoutDetailsChangedAt);

  const balances = (await riderBalances(riderId)).filter((b) => b.available > 0 && (!storeId || b.storeId === String(storeId)));
  const waiting = new Set((await FoodPayout.find({ kind: 'rider_withdrawal', payeeId: oid(riderId), status: 'pending' }).select('storeId').lean()).map((p) => String(p.storeId)));
  const toAsk = balances.filter((b) => !waiting.has(b.storeId));
  const total = toAsk.reduce((n, b) => n + b.available, 0);
  const { deliveryWithdrawalLimit } = await getDeliveryCashLimitSettings();
  const minimum = Number(deliveryWithdrawalLimit) || 100;
  if (total <= 0) {
    if (waiting.size) throw conflict('Your withdrawal request is already waiting with the franchise.');
    throw new ValidationError('You have nothing to withdraw yet.');
  }
  if (total < minimum) throw new ValidationError(`Minimum withdrawal amount is ₹${minimum}.`);

  const created = [];
  for (const b of toAsk) {
    if (!b.franchiseId) continue;   // a store outside any franchise has nobody to pay its riders
    try {
      created.push(await createPending({
        kind: 'rider_withdrawal', payeeType: 'rider', payeeId: oid(riderId), payeeName: rider.name || '',
        // the store's franchise admin pays (online payment flow); one request per store keeps the rider app as it is
        payerType: 'franchise', payerId: oid(b.franchiseId), storeId: oid(b.storeId), franchiseId: oid(b.franchiseId),
        amount: r2(b.available), bank: snapshot(bank),
        requestedBy: { role: 'DELIVERY_PARTNER', userId: oid(riderId), name: rider.name || '', at: new Date() },
        activity: [{ action: 'requested', byRole: 'DELIVERY_PARTNER', byName: rider.name || '', note: `₹${r2(b.available)} from ${b.storeName}` }],
        activeKey: `rider:${riderId}:store:${b.storeId}`,
      }));
    } catch (err) {
      if (err?.statusCode !== 409) throw err;   // a request sent at the same moment won; skip that store
    }
  }
  if (!created.length) throw conflict('Your withdrawal request is already waiting with the franchise.');
  for (const p of created) await notifyPayout(p, 'requested');
  return created.map((p) => shapePayout(p.toObject()));
}

/** Retired: a store is no longer paid a share. The franchise keeps the revenue and pays the store manager a salary. */
export async function requestStorePayout() {
  throw gone('Stores are no longer paid a share. The franchise admin pays your salary: ask for it on the My salary tab.');
}

/** The franchise admin asks the platform (super admin) for what the franchise's stores are owed. */
export async function requestFranchisePayout(user, { amount, note } = {}) {
  const franchise = await franchiseOf(user);
  if (!hasAccount(franchise.payoutAccount)) throw new ValidationError('Add the franchise\'s bank account or UPI ID first.');
  assertNoBankHold(franchise.payoutAccount?.changedAt);
  if (await FoodPayout.exists({ kind: 'franchise_payout', payeeId: franchise._id, status: 'pending' })) throw conflict('A payout request is already waiting with the super admin.');
  const balance = await franchiseBalance(franchise._id);
  const ask = amount === undefined || amount === null || amount === '' ? balance.available : r2(amount);
  if (!(ask >= 1)) throw new ValidationError(balance.available >= 1 ? 'Enter an amount of at least ₹1.' : 'The franchise has nothing to request yet.');
  if (ask > balance.available) throw new ValidationError(`You can request at most ₹${balance.available}.`);
  const p = await createPending({
    kind: 'franchise_payout', payeeType: 'franchise', payeeId: franchise._id, payeeName: franchiseName(franchise),
    payerType: 'platform', payerId: null, franchiseId: franchise._id,
    amount: ask, bank: snapshot(franchise.payoutAccount), note: String(note || '').slice(0, 500),
    requestedBy: actorOf(user),
    activity: [{ action: 'requested', byRole: 'FRANCHISE_ADMIN', byName: user.name || '', note: String(note || '') }],
    activeKey: `franchise:${franchise._id}:platform`,
  });
  await notifyPayout(p, 'requested');
  return shapePayout(p.toObject());
}

// ----- salaries: see salary.service.js (the franchise admin pays; the store manager asks) ----------------------------

/** Retired: the store manager no longer pays salaries; they ask the franchise admin for them. */
export async function recordStaffSalary() {
  throw gone('Salaries are paid by the franchise admin now. Ask for the salary on the Staff salaries tab instead.');
}

/** The store manager saves a kitchen staff member's bank / UPI details (same 24 h hold after a change as everyone else). */
export async function saveStaffAccount(user, staffId, body) {
  const store = await managerStore(user);
  const staff = await storeStaffRecord(store, staffId);
  return saveAccount(StoreManager, staff._id, body);
}

// ----- paying and rejecting ------------------------------------------------------------------------------------------

const REF_RE = /^[A-Za-z0-9][A-Za-z0-9 \-/]{3,39}$/;
/**
 * How a payout was paid: method, reference (UTR / receipt number) and the proof the person paid will see: a screenshot
 * of the transfer, or a photo of the signed receipt for cash. The proof is required and must be an image the payer
 * uploaded through this app (paymentProof.js).
 */
export function paymentOf({ method, reference, proofUrl } = {}, user = null) {
  const m = String(method || '').trim();
  if (!['bank_transfer', 'upi', 'cash'].includes(m)) throw new ValidationError('Choose how it was paid: bank transfer, UPI or cash.');
  const ref = String(reference || '').trim();
  if (!REF_RE.test(ref)) throw new ValidationError(m === 'cash' ? 'Enter the cash receipt number (4 to 40 letters or digits).' : 'Enter the UTR / transaction reference (4 to 40 letters or digits).');
  const raw = String(proofUrl || '').trim();
  if (!raw) {
    throw new ValidationError(m === 'cash'
      ? 'Attach a photo of the receipt the person signed for the cash. They will see it as proof of payment.'
      : 'Attach a screenshot of the payment (it must show the UTR / reference). The person you paid will see it as proof.');
  }
  const proof = ourPaymentProof(raw, user);
  if (!proof) throw new ValidationError('Upload the payment screenshot here, from this page. Links to other sites are not accepted.');
  return { method: m, reference: ref, referenceKey: `${m}:${ref.replace(/[\s\-/]/g, '').toUpperCase()}`, proofUrl: proof };
}

/** One screenshot proves one payment: the same image cannot be attached to another payout. */
export async function assertProofUnused(proofUrl, exceptId = null) {
  const used = await FoodPayout.exists({ 'payment.proofUrl': proofUrl, ...(exceptId ? { _id: { $ne: exceptId } } : {}) });
  if (used) throw new ValidationError('This screenshot is already the proof of another payout. Attach the screenshot of this payment.');
}

/** The filter a payer may act on: a payout addressed to the caller. */
async function payerScope(user) {
  if (isSuper(user)) return { kind: 'franchise_payout', payerType: 'platform' };
  if (roleOf(user) === 'FRANCHISE_ADMIN') {
    const f = await franchiseOf(user);
    // its stores' riders, managers and staff (also requests a store was due to pay before the change), and old store payouts
    return { franchiseId: f._id, $or: [{ kind: { $in: ['rider_withdrawal', ...SALARY_KINDS] } }, { kind: 'store_payout', payerType: 'franchise', payerId: f._id }] };
  }
  if (roleOf(user) === 'STORE_MANAGER') throw gone('Riders and salaries are paid by the franchise admin now.');
  throw new ForbiddenError('You cannot pay payouts.');
}
const ALL_KINDS = ['franchise_payout', 'store_payout', 'rider_withdrawal', 'staff_salary', 'manager_salary'];

/**
 * Marks a waiting payout paid. One atomic update on "still pending and addressed to you": two clicks (or two admins) can
 * never pay it twice. A salary request's amount may be set here (a deduction needs a note).
 */
export async function payPayout(user, id, body = {}) {
  if (!isId(id)) throw new NotFoundError('Payout not found');
  const scope = await payerScope(user);
  const current = await FoodPayout.findOne({ _id: id, ...scope }).lean();
  if (!current) throw new NotFoundError('Payout not found');
  if (current.status !== 'pending') throw conflict(`This payout is already ${current.status}.`);
  const pay = paymentOf(body, user);
  await assertProofUnused(pay.proofUrl, current._id);
  let amount = current.amount;
  let note = '';
  if (SALARY_KINDS.includes(current.kind) && body.amount !== undefined && body.amount !== null && body.amount !== '') {
    amount = r2(body.amount);
    if (!(amount >= 1) || amount > 1000000) throw new ValidationError('Enter the salary amount paid (₹1 to ₹10,00,000).');
    note = String(body.note || '').trim();
    if (current.amount > 0 && amount !== current.amount && note.length < 5) throw new ValidationError('Explain why the amount differs from the requested salary (for example: advance taken, bonus).');
  }
  if (!(amount >= 1)) throw new ValidationError('Enter the amount paid.');
  const actor = actorOf(user);
  const unset = SALARY_KINDS.includes(current.kind) ? {} : { activeKey: '' };   // a paid salary keeps its month taken
  let updated;
  try {
    updated = await FoodPayout.findOneAndUpdate(
      { _id: id, ...scope, status: 'pending' },
      {
        $set: { status: 'paid', amount, payment: { ...pay, paidAt: new Date(), paidBy: actor } },
        ...(Object.keys(unset).length ? { $unset: unset } : {}),
        $push: { activity: { at: new Date(), action: 'paid', byRole: actor.role, byName: actor.name, note: `${pay.method === 'cash' ? 'Receipt' : 'UTR'} ${pay.reference} · proof attached${note ? ` · ${note}` : ''}` } },
      },
      { new: true }
    ).lean();
  } catch (err) {
    if (err?.code === 11000) throw conflict('This payment reference is already used for another payout. Enter the reference of this payment.');
    throw err;
  }
  if (!updated) throw conflict('This payout was just paid or rejected by someone else.');
  await notifyPayout(updated, 'paid');
  return shapePayout(updated, { fullBank: true });
}

/** Rejects a waiting payout with a reason the requester sees; the amount goes back to their balance. */
export async function rejectPayout(user, id, { reason } = {}) {
  if (!isId(id)) throw new NotFoundError('Payout not found');
  const why = String(reason || '').trim();
  if (why.length < 5 || why.length > 300) throw new ValidationError('Give a reason for rejecting (5 to 300 characters).');
  const scope = await payerScope(user);
  const actor = actorOf(user);
  const updated = await FoodPayout.findOneAndUpdate(
    { _id: id, ...scope, status: 'pending' },
    {
      $set: { status: 'rejected', rejection: { reason: why, at: new Date(), by: actor } },
      $unset: { activeKey: '' },
      $push: { activity: { at: new Date(), action: 'rejected', byRole: actor.role, byName: actor.name, note: why } },
    },
    { new: true }
  ).lean();
  if (!updated) {
    const exists = await FoodPayout.findOne({ _id: id, ...scope }).select('status').lean();
    if (!exists) throw new NotFoundError('Payout not found');
    throw conflict(`This payout is already ${exists.status}.`);
  }
  await notifyPayout(updated, 'rejected');
  return shapePayout(updated, { fullBank: true });
}

// ----- "not received" disputes ---------------------------------------------------------------------------------------

/** The filter for payouts the caller received (as rider, staff, store manager or franchise admin). */
async function payeeScope(user) {
  const role = roleOf(user);
  if (role === 'DELIVERY_PARTNER') return { kind: 'rider_withdrawal', payeeId: oid(user.userId) };
  if (role === 'STORE_MANAGER') {
    const store = await managerStore(user);
    const me = isId(user.userId) ? await StoreManager.findOne({ userId: oid(user.userId), storeId: String(store._id) }).select('_id').lean() : null;
    return { $or: [{ kind: 'store_payout', payeeId: store._id }, ...(me ? [{ kind: 'manager_salary', payeeId: me._id }] : [])] };
  }
  if (role === 'FRANCHISE_ADMIN') return { kind: 'franchise_payout', payeeId: (await franchiseOf(user))._id };
  throw new ForbiddenError('You do not receive payouts.');
}

/** The payee says a payout marked paid never arrived (within DISPUTE_DAYS of it being marked paid). */
export async function reportNotReceived(user, id, { note } = {}) {
  if (!isId(id)) throw new NotFoundError('Payout not found');
  const text = String(note || '').trim();
  if (text.length < 10 || text.length > 500) throw new ValidationError('Tell us what happened (10 to 500 characters), for example which account you checked.');
  const scope = await payeeScope(user);
  const since = new Date(Date.now() - DISPUTE_DAYS * 86400000);
  const updated = await FoodPayout.findOneAndUpdate(
    { _id: id, ...scope, status: 'paid', 'dispute.status': 'none', 'payment.paidAt': { $gte: since } },
    {
      $set: { 'dispute.status': 'open', 'dispute.note': text, 'dispute.raisedAt': new Date() },
      $push: { activity: { at: new Date(), action: 'not_received', byRole: roleOf(user), byName: user.name || '', note: text } },
    },
    { new: true }
  ).lean();
  if (!updated) {
    const p = await FoodPayout.findOne({ _id: id, ...scope }).lean();
    if (!p) throw new NotFoundError('Payout not found');
    if (p.status !== 'paid') throw conflict('Only a payout marked paid can be reported.');
    if (p.dispute?.status && p.dispute.status !== 'none') throw conflict('You already reported this payout.');
    throw conflict(`A payout can be reported within ${DISPUTE_DAYS} days of being marked paid.`);
  }
  await notifyPayout(updated, 'disputed');
  return shapePayout(updated);
}

/**
 * Who decides a dispute: one level above the payer. The super admin decides any (the franchise admin pays riders and
 * salaries now); a franchise admin only those its stores paid before the change.
 */
async function resolverScope(user) {
  if (isSuper(user)) return {};
  if (roleOf(user) === 'FRANCHISE_ADMIN') {
    const f = await franchiseOf(user);
    return { kind: { $in: ['rider_withdrawal', 'staff_salary'] }, franchiseId: f._id, payerType: 'store' };
  }
  throw new ForbiddenError('Only the franchise admin or super admin decides a dispute.');
}

/**
 * Decides a "not received" report. paid_confirmed: the payment was made (keeps it paid). not_paid: the payout is
 * reversed, the amount goes back to the payee's balance and can be requested (or, for a salary, paid) again.
 */
export async function resolveDispute(user, id, { outcome, resolution } = {}) {
  if (!isId(id)) throw new NotFoundError('Payout not found');
  if (!['paid_confirmed', 'not_paid'].includes(String(outcome))) throw new ValidationError('Choose: payment confirmed, or not paid.');
  const text = String(resolution || '').trim();
  if (text.length < 5 || text.length > 500) throw new ValidationError('Write what you checked (5 to 500 characters).');
  const scope = await resolverScope(user);
  const actor = actorOf(user);
  const set = { 'dispute.status': 'resolved', 'dispute.outcome': outcome, 'dispute.resolution': text, 'dispute.resolvedAt': new Date(), 'dispute.resolvedBy': actor };
  if (outcome === 'not_paid') set.status = 'reversed';
  const updated = await FoodPayout.findOneAndUpdate(
    { _id: id, ...scope, status: 'paid', 'dispute.status': 'open' },
    {
      $set: set,
      ...(outcome === 'not_paid' ? { $unset: { activeKey: '' } } : {}),
      $push: { activity: { at: new Date(), action: outcome === 'not_paid' ? 'reversed' : 'confirmed', byRole: actor.role, byName: actor.name, note: text } },
    },
    { new: true }
  ).lean();
  if (!updated) {
    const p = await FoodPayout.findOne({ _id: id, ...scope }).select('dispute.status').lean();
    if (!p) throw new NotFoundError('Payout not found');
    throw conflict('This report was already decided.');
  }
  await notifyPayout(updated, outcome === 'not_paid' ? 'reversed' : 'confirmed');
  return shapePayout(updated, { fullBank: true });
}

// ----- lists -----------------------------------------------------------------------------------------------------------

const listFilter = (q = {}) => {
  const f = {};
  if (q.status && ['pending', 'paid', 'rejected', 'reversed'].includes(String(q.status))) f.status = String(q.status);
  if (q.dispute === 'open') f['dispute.status'] = 'open';
  return f;
};
const find = (filter, limit = 300) => FoodPayout.find(filter).sort({ createdAt: -1 }).limit(limit).lean();

/** Rider: balance per store, totals and their requests. */
export async function riderPayouts(riderId) {
  const [balances, payouts, rider] = await Promise.all([
    riderBalances(riderId),
    find({ kind: 'rider_withdrawal', payeeId: oid(riderId) }, 100),
    FoodDeliveryPartner.findById(riderId).select('payoutDetailsChangedAt').lean(),
  ]);
  const { deliveryWithdrawalLimit } = await getDeliveryCashLimitSettings();
  const total = (k) => r2(balances.reduce((n, b) => n + b[k], 0));
  return {
    stores: balances,
    totals: { earned: total('earned'), onHold: total('onHold'), paid: total('paid'), pending: total('pending'), available: total('available') },
    minimum: Number(deliveryWithdrawalLimit) || 100,
    bankHoldUntil: holdUntil(rider?.payoutDetailsChangedAt) > new Date() ? holdUntil(rider.payoutDetailsChangedAt) : null,
    holdHours: HOLD_HOURS,
    payouts: payouts.map((p) => shapePayout(p)),
  };
}

/**
 * Franchise admin: what the super admin owes it (revenue after commission), its account and requests to the super admin,
 * and what it has to pay: rider withdrawals and salary requests of its stores. Disputes on those go to the super admin.
 */
export async function franchisePayoutDesk(user, q = {}) {
  const franchise = await franchiseOf(user);
  const toPay = { franchiseId: franchise._id, $or: [{ kind: { $in: ['rider_withdrawal', ...SALARY_KINDS] } }, { kind: 'store_payout', payerType: 'franchise', payerId: franchise._id }] };
  const [balance, mine, incoming, disputes] = await Promise.all([
    franchiseBalance(franchise._id),
    find({ kind: 'franchise_payout', payeeId: franchise._id }, 100),
    find({ ...toPay, ...listFilter(q) }),
    find({ ...toPay, 'dispute.status': { $in: ['open', 'resolved'] } }, 200),
  ]);
  return {
    franchise: { id: String(franchise._id), name: franchiseName(franchise) },
    balance, holdHours: HOLD_HOURS,
    account: accountView(franchise.payoutAccount),
    myRequests: mine.map((p) => shapePayout(p)),
    incoming: incoming.map((p) => shapePayout(p, { fullBank: true })),
    disputes: disputes.map((p) => shapePayout(p, { fullBank: true })),
  };
}

/** Super admin: franchise requests to pay, every dispute, and every payout (read-only) with filters. */
export async function platformPayoutDesk(user, q = {}) {
  if (!isSuper(user)) throw new ForbiddenError('Only the super admin can do this.');
  const all = {};
  if (q.kind && ALL_KINDS.includes(String(q.kind))) all.kind = String(q.kind);
  if (isId(q.franchiseId)) all.franchiseId = oid(q.franchiseId);
  if (isId(q.storeId)) all.storeId = oid(q.storeId);
  const [incoming, disputes, everything] = await Promise.all([
    find({ kind: 'franchise_payout', payerType: 'platform', ...listFilter(q) }),
    find({ 'dispute.status': { $in: ['open', 'resolved'] } }, 200),
    find({ ...all, ...listFilter(q) }, 500),
  ]);
  const totals = await FoodPayout.aggregate([{ $group: { _id: { kind: '$kind', status: '$status' }, amount: { $sum: '$amount' }, count: { $sum: 1 } } }]);
  return {
    incoming: incoming.map((p) => shapePayout(p, { fullBank: true })),
    disputes: disputes.map((p) => shapePayout(p, { fullBank: true })),
    all: everything.map((p) => shapePayout(p, { fullBank: true })),
    totals: totals.map((t) => ({ kind: t._id.kind, status: t._id.status, amount: r2(t.amount), count: t.count })),
    holdHours: HOLD_HOURS,
  };
}

// ----- payout accounts --------------------------------------------------------------------------------------------------

/** Retired with store payouts: the store manager's own salary account is saved on the My salary tab. */
export async function saveStoreAccount() {
  throw gone('The store payout account is no longer used. Save your own salary account on the My salary tab.');
}
export async function saveFranchiseAccount(user, body) {
  const franchise = await franchiseOf(user);
  return saveAccount(FoodFranchise, franchise._id, body);
}

