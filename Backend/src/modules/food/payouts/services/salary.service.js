import mongoose from 'mongoose';
import { FoodPayout } from '../models/payout.model.js';
import { FoodStore } from '../../store/models/store.model.js';
import { StoreManager } from '../../franchise/models/storeManager.model.js';
import { StoreAttendance } from '../../store/models/attendance.model.js';
import { kitchenStaffFilter } from '../../store/services/kitchenStaffDirectory.js';
import { NotFoundError, ValidationError } from '../../../../core/auth/errors.js';
import { notifyPayout } from './payoutNotify.service.js';
import {
  shapePayout, accountView, snapshot, hasAccount, assertNoBankHold, paymentOf, assertProofUnused, actorOf, conflict, createPending,
  managerStore, franchiseOf, saveAccount,
} from './payout.service.js';

// Salaries of store managers and kitchen staff (online payment flow, client decision 2026-12-25): the franchise admin pays
// both. The store manager asks for their own month and for their kitchen staff (who have no login); the franchise admin
// pays a request or records a salary it paid without one. Every month shows the person's attendance and a suggested
// amount worked out from it (the franchise admin may pay a different amount with a note):
//   Monthly salary: salary x paid days / working days (at most the full salary)
//   Daily rate:     rate x paid days            Hourly rate: rate x hours worked
//   paid days    = present + half days / 2 + leave (approved leave becomes 'leave' attendance)
//   working days = the days of the month on the person's weekly working days (all days if none are set), from the day
//                  they joined
// A month can be paid once (activeKey salary:<person>:<month> stays while the payout is waiting or paid).

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || '')) && /^[a-f0-9]{24}$/i.test(String(v));
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const PERIOD_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const MANAGER_ROLE = /^store[\s_-]*manager$/i;
const LIVE = { $nin: ['DELETED', 'Rejected', 'Pending Approval'] };
const SALARY_KINDS = ['staff_salary', 'manager_salary'];
const PEOPLE_FIELDS = 'name role employeeCode phone email storeId storeName status joinedDate createdAt userId staffKind profileImage personalDetails +payoutAccount';
const DAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

const pad = (n) => String(n).padStart(2, '0');
const ymOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const ymdOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const startOfDay = (v) => { const d = new Date(v); d.setHours(0, 0, 0, 0); return d; };
export const salaryKey = (personId, period) => `salary:${personId}:${period}`;

function assertPeriod(period, now = new Date()) {
  if (!PERIOD_RE.test(String(period || ''))) throw new ValidationError('Choose the month the salary is for.');
  if (String(period) > ymOf(now)) throw new ValidationError('A salary cannot be paid for a month that has not started.');
}

/** The months a person can be paid for: from the month they joined up to this month, newest first, at most 12. */
export function salaryMonths(person, now = new Date()) {
  const joined = new Date(person.joinedDate || person.createdAt || now);
  const first = new Date(joined.getFullYear(), joined.getMonth(), 1);
  const out = [];
  const d = new Date(now.getFullYear(), now.getMonth(), 1);
  while (d >= first && out.length < 12) { out.push(ymOf(d)); d.setMonth(d.getMonth() - 1); }
  return out;
}

/**
 * One month of a person's attendance and the salary it suggests. `records` are their attendance records (any months).
 * -> { period, monthlySalary, salaryType, workingDays, present, halfDay, leave, absent, paidDays, hours, suggested,
 *      finished, days: [{ date, status, late }] }
 */
export function salarySheet(person, period, records = [], now = new Date()) {
  const [y, m] = period.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const last = new Date(y, m, 0);
  const joined = startOfDay(person.joinedDate || person.createdAt || first);
  const from = joined > first ? joined : first;
  const today = startOfDay(now);
  const wanted = (person.personalDetails?.weeklyWorkingDays || []).map((d) => String(d).slice(0, 3).toLowerCase()).filter((d) => DAY_NAMES.includes(d));
  const isWorkDay = (d) => !wanted.length || wanted.includes(DAY_NAMES[d.getDay()]);
  let workingDays = 0;
  let elapsedWorkingDays = 0;
  for (const d = new Date(from); d <= last; d.setDate(d.getDate() + 1)) {
    if (!isWorkDay(d)) continue;
    workingDays += 1;
    if (d < today) elapsedWorkingDays += 1;   // today is not over: an unmarked today is not an absence yet
  }
  const mine = records.filter((r) => String(r.date || '').startsWith(period));
  const count = (s) => mine.filter((r) => r.status === s).length;
  const present = count('present');
  const halfDay = count('half_day');
  const leave = count('leave');
  const absentMarked = count('absent');
  const hours = r2(mine.reduce((n, r) => n + (Number(r.totalHours) || 0), 0));
  const marked = present + halfDay + leave + absentMarked;
  const absent = absentMarked + Math.max(0, elapsedWorkingDays - marked);
  const paidDays = present + halfDay / 2 + leave;
  const monthlySalary = Math.max(0, Number(person.personalDetails?.salary) || 0);
  const salaryType = person.personalDetails?.salaryType || 'Monthly';
  const t = String(salaryType).toLowerCase();
  let suggested;
  if (t.startsWith('daily')) suggested = monthlySalary * paidDays;
  else if (t.startsWith('hour')) suggested = monthlySalary * hours;
  else suggested = workingDays > 0 ? monthlySalary * Math.min(1, paidDays / workingDays) : 0;
  return {
    period, monthlySalary, salaryType, workingDays, present, halfDay, leave, absent, paidDays, hours,
    suggested: Math.round(suggested), finished: last < today,
    days: mine.map((r) => ({ date: r.date, status: r.status, late: Boolean(r.late) })).sort((a, b) => a.date.localeCompare(b.date)),
  };
}

const sheetSnapshot = (s) => ({
  monthlySalary: s.monthlySalary, workingDays: s.workingDays, paidDays: s.paidDays, present: s.present, halfDay: s.halfDay,
  leave: s.leave, absent: s.absent, suggested: s.suggested,
});

const info = (p) => ({
  name: p.name || '', role: p.role || '', employeeCode: p.employeeCode || '', phone: p.phone || '', email: p.email || '',
  status: p.status || '', joinedDate: p.joinedDate || p.createdAt || null, profileImage: p.profileImage || '',
  storeId: p.storeId ? String(p.storeId) : null, storeName: p.storeName || '',
  address: p.personalDetails?.address || '', gender: p.personalDetails?.gender || '', dateOfBirth: p.personalDetails?.dateOfBirth || '',
  emergencyContact: p.personalDetails?.emergencyContact || '', emergencyContactName: p.personalDetails?.emergencyContactName || '',
  shiftType: p.personalDetails?.shiftType || '', startTime: p.personalDetails?.startTime || '', endTime: p.personalDetails?.endTime || '',
  weeklyWorkingDays: p.personalDetails?.weeklyWorkingDays || [],
});

/** The store managers and kitchen staff of some stores: [{ person, type: 'manager' | 'staff' }]. */
export async function peopleOfStores(storeIds) {
  const ids = storeIds.map(String);
  if (!ids.length) return [];
  const kitchen = await kitchenStaffFilter(ids.map(oid));
  const staff = (await StoreManager.find({ $and: [kitchen, { storeId: { $in: ids }, status: LIVE }] }).select(PEOPLE_FIELDS).lean())
    .filter((s) => !MANAGER_ROLE.test(s.role || ''));
  const staffIds = new Set(staff.map((s) => String(s._id)));
  // a store manager signs in (userId); one made by store approval has no title. Kitchen supervisors are retired.
  const managers = (await StoreManager.find({ storeId: { $in: ids }, status: LIVE, staffKind: { $ne: 'kitchen_staff' }, userId: { $ne: null } }).select(PEOPLE_FIELDS).lean())
    .filter((p) => !staffIds.has(String(p._id)) && !/supervisor/i.test(p.role || '') && (MANAGER_ROLE.test(p.role || '') || !p.role));
  return [...managers.map((person) => ({ person, type: 'manager' })), ...staff.map((person) => ({ person, type: 'staff' }))];
}

async function attendanceOf(people, now) {
  if (!people.length) return new Map();
  const oldest = people.reduce((min, p) => { const ms = salaryMonths(p, now); const o = ms[ms.length - 1] || ymOf(now); return o < min ? o : min; }, ymOf(now));
  const rows = await StoreAttendance.find({ staffId: { $in: people.map((p) => p._id) }, date: { $gte: `${oldest}-01` } })
    .select('staffId date status totalHours late').lean();
  const by = new Map();
  for (const r of rows) {
    const k = String(r.staffId);
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(r);
  }
  return by;
}

async function salaryPayoutsOf(people) {
  if (!people.length) return [];
  return FoodPayout.find({ kind: { $in: SALARY_KINDS }, payeeId: { $in: people.map((p) => p._id) } }).sort({ createdAt: -1 }).lean();
}

/** A person with every payable month: its attendance, suggested amount and state (paid / pending / due / running). */
function personView({ person, type }, records, payouts, now, { fullBank = true, period = null } = {}) {
  const mine = payouts.filter((p) => String(p.payeeId) === String(person._id));
  const current = ymOf(now);
  const months = (period ? [period] : salaryMonths(person, now)).map((ym) => {
    const live = mine.find((p) => p.period === ym && ['pending', 'paid'].includes(p.status));
    const sheet = salarySheet(person, ym, records, now);
    const state = live ? live.status : ym > current ? 'upcoming' : ym === current ? 'running' : 'due';
    // a paid month's attendance is locked (store/services/attendanceLock.js)
    return { period: ym, state, locked: live?.status === 'paid', payoutId: live ? String(live._id) : null, amount: live ? live.amount : null, sheet };
  });
  return {
    staffId: String(person._id), type, info: info(person),
    salary: Math.max(0, Number(person.personalDetails?.salary) || 0), salaryType: person.personalDetails?.salaryType || 'Monthly',
    account: accountView(person.payoutAccount),
    months,
    payouts: mine.map((p) => shapePayout(p, { fullBank })),
  };
}

// ----- store manager -----------------------------------------------------------------------------------------------

async function myRecord(user, store) {
  if (!isId(user?.userId)) throw new NotFoundError('Your staff record was not found.');
  const me = await StoreManager.findOne({ userId: oid(user.userId), storeId: String(store._id), status: { $ne: 'DELETED' } }).select(PEOPLE_FIELDS).lean();
  if (!me) throw new NotFoundError('Your staff record was not found. Ask your franchise admin.');
  return me;
}

/** Store manager: their own salary months and their kitchen staff's (with personal details and attendance). */
export async function storeSalaryDesk(user) {
  const store = await managerStore(user);
  const now = new Date();
  const me = await myRecord(user, store);
  const staff = (await peopleOfStores([store._id])).filter((p) => p.type === 'staff');
  const everyone = [me, ...staff.map((s) => s.person)];
  const [att, payouts] = await Promise.all([attendanceOf(everyone, now), salaryPayoutsOf(everyone)]);
  return {
    store: { id: String(store._id), name: store.storeName },
    // the manager sees their own bank details masked, and their staff's in full (they keep them: staff have no login)
    me: personView({ person: me, type: 'manager' }, att.get(String(me._id)) || [], payouts, now, { fullBank: false }),
    staff: staff.map((s) => personView(s, att.get(String(s.person._id)) || [], payouts, now)),
  };
}

async function createSalaryRequest(user, store, person, type, { period, note }) {
  const now = new Date();
  assertPeriod(period, now);
  if (!isId(store.franchiseId)) throw new ValidationError('This store is not linked to a franchise.');
  if (!(Number(person.personalDetails?.salary) > 0)) {
    throw new ValidationError(type === 'manager' ? 'Your salary is not set yet. Ask your franchise admin to add it to your profile.' : 'This staff member has no salary set. Add it to their profile first.');
  }
  if (hasAccount(person.payoutAccount)) assertNoBankHold(person.payoutAccount?.changedAt);
  else if (type === 'manager') throw new ValidationError('Add your bank account or UPI ID first, so the franchise knows where to pay.');
  const records = await StoreAttendance.find({ staffId: person._id, date: { $regex: `^${period}` } }).select('date status totalHours late').lean();
  const sheet = salarySheet(person, period, records, now);
  if (!(sheet.suggested >= 1)) throw new ValidationError(`No attendance worth paying is recorded for ${period} yet.`);
  const kind = type === 'manager' ? 'manager_salary' : 'staff_salary';
  let p;
  try {
    p = await createPending({
      kind, payeeType: type, payeeId: person._id, payeeName: person.name || '', staffUserId: person.userId || null,
      payerType: 'franchise', payerId: oid(store.franchiseId), storeId: store._id, franchiseId: oid(store.franchiseId),
      period: String(period), amount: sheet.suggested, salarySheet: sheetSnapshot(sheet), bank: snapshot(person.payoutAccount),
      note: String(note || '').slice(0, 500), requestedBy: actorOf(user),
      activity: [{ action: 'requested', byRole: 'STORE_MANAGER', byName: user.name || '', note: `Salary for ${period}: ${sheet.paidDays} paid days of ${sheet.workingDays}${note ? ` · ${note}` : ''}` }],
      activeKey: salaryKey(person._id, period),
    });
  } catch (err) {
    if (err?.statusCode === 409) throw conflict(`The salary for ${period} is already requested or paid.`);
    throw err;
  }
  await notifyPayout(p, 'requested');
  return shapePayout(p.toObject());
}

/** The store manager asks the franchise for their own salary for a month (amount from attendance). */
export async function requestMySalary(user, body = {}) {
  const store = await managerStore(user);
  const me = await myRecord(user, store);
  return createSalaryRequest(user, store, me, 'manager', body);
}

/** The store manager asks the franchise to pay a kitchen staff member's salary for a month. */
export async function requestStaffSalary(user, staffId, body = {}) {
  const store = await managerStore(user);
  if (!isId(staffId)) throw new NotFoundError('Staff member not found');
  const person = (await peopleOfStores([store._id])).find((p) => p.type === 'staff' && String(p.person._id) === String(staffId));
  if (!person) throw new NotFoundError('Staff member not found');
  return createSalaryRequest(user, store, person.person, 'staff', body);
}

/** The store manager saves their own salary payout account. */
export async function saveMyAccount(user, body) {
  const store = await managerStore(user);
  const me = await myRecord(user, store);
  return saveAccount(StoreManager, me._id, body);
}

// ----- franchise admin ---------------------------------------------------------------------------------------------

/** Franchise admin: everyone it pays a salary to, for one month (default this month), with attendance and state. */
export async function franchiseSalaries(user, q = {}) {
  const franchise = await franchiseOf(user);
  const now = new Date();
  const period = PERIOD_RE.test(String(q.period || '')) ? String(q.period) : ymOf(now);
  const stores = await FoodStore.find({ franchiseId: franchise._id }).select('storeName').lean();
  const pick = isId(q.storeId) ? stores.filter((s) => String(s._id) === String(q.storeId)) : stores;
  const people = await peopleOfStores(pick.map((s) => s._id));
  const all = people.map((p) => p.person);
  const [att, payouts] = await Promise.all([attendanceOf(all, now), salaryPayoutsOf(all)]);
  const storeName = new Map(stores.map((s) => [String(s._id), s.storeName]));
  const rows = people.map((p) => {
    const v = personView(p, att.get(String(p.person._id)) || [], payouts, now, { period });
    v.info.storeName = storeName.get(String(p.person.storeId)) || v.info.storeName;
    return v;
  });
  const sum = (fn) => r2(rows.reduce((n, r) => n + (fn(r.months[0]) || 0), 0));
  return {
    period,
    stores: stores.map((s) => ({ id: String(s._id), name: s.storeName })),
    people: rows,
    totals: {
      suggested: sum((m) => (m.state === 'paid' || m.state === 'pending' ? 0 : m.sheet.suggested)),
      pending: sum((m) => (m.state === 'pending' ? m.amount : 0)),
      paid: sum((m) => (m.state === 'paid' ? m.amount : 0)),
    },
  };
}

/** Franchise admin records a salary it paid (no request needed). A different amount than suggested needs a note. */
export async function recordSalaryByFranchise(user, { staffId, period, amount, method, reference, proofUrl, note } = {}) {
  const franchise = await franchiseOf(user);
  const now = new Date();
  if (!isId(staffId)) throw new NotFoundError('Staff member not found');
  assertPeriod(period, now);
  const stores = await FoodStore.find({ franchiseId: franchise._id }).select('_id').lean();
  const found = (await peopleOfStores(stores.map((s) => s._id))).find((p) => String(p.person._id) === String(staffId));
  if (!found) throw new NotFoundError('Staff member not found');
  const { person, type } = found;
  const waiting = await FoodPayout.findOne({ activeKey: salaryKey(person._id, period) }).select('status').lean();
  if (waiting) throw conflict(waiting.status === 'pending' ? `The salary for ${period} is already requested. Pay that request instead.` : `The salary for ${period} is already paid.`);
  const pay = paymentOf({ method, reference, proofUrl }, user);
  await assertProofUnused(pay.proofUrl);
  const value = r2(amount);
  if (!(value >= 1) || value > 1000000) throw new ValidationError('Enter the salary amount paid (₹1 to ₹10,00,000).');
  const records = await StoreAttendance.find({ staffId: person._id, date: { $regex: `^${period}` } }).select('date status totalHours late').lean();
  const sheet = salarySheet(person, period, records, now);
  const why = String(note || '').trim();
  if (value !== sheet.suggested && why.length < 5) throw new ValidationError(`Explain why the amount differs from the suggested ₹${sheet.suggested} (for example: festival bonus, advance taken).`);
  const store = await FoodStore.findById(person.storeId).select('_id').lean();
  const actor = actorOf(user);
  let p;
  try {
    p = await FoodPayout.create({
      kind: type === 'manager' ? 'manager_salary' : 'staff_salary', payeeType: type, payeeId: person._id, payeeName: person.name || '',
      staffUserId: person.userId || null, payerType: 'franchise', payerId: franchise._id, storeId: store?._id || null, franchiseId: franchise._id,
      period: String(period), amount: value, status: 'paid', origin: 'recorded', note: why.slice(0, 500), salarySheet: sheetSnapshot(sheet),
      bank: snapshot(person.payoutAccount), requestedBy: actor, payment: { ...pay, paidAt: new Date(), paidBy: actor },
      activity: [{ action: 'paid', byRole: 'FRANCHISE_ADMIN', byName: user.name || '', note: `Salary for ${period} · ${pay.method === 'cash' ? 'Receipt' : 'UTR'} ${pay.reference} · proof attached${why ? ` · ${why}` : ''}` }],
      activeKey: salaryKey(person._id, period),
    });
  } catch (err) {
    if (err?.code === 11000) {
      if (String(err.message).includes('activeKey')) throw conflict(`The salary for ${period} is already paid or requested.`);
      throw conflict('This payment reference is already used for another payout.');
    }
    throw err;
  }
  await notifyPayout(p, 'paid');
  return shapePayout(p.toObject(), { fullBank: true });
}
