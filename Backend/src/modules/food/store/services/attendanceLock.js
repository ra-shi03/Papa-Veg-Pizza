import { FoodPayout } from '../../payouts/models/payout.model.js';
import { ValidationError } from '../../../../core/auth/errors.js';

// A month's attendance is locked for a person once their salary for that month is paid (a store manager's or a kitchen
// staff member's salary, paid by the franchise admin or by a store before the online payment flow). Marks, leave,
// leave approvals and deletions on a locked month are refused, so the record cannot be changed after it was paid on.
// A payment reversed by a "not received" decision unlocks the month again.
// Clocking in and out for today is never blocked (nobody is stopped from working); it does not change a paid amount.

const SALARY_KINDS = ['staff_salary', 'manager_salary'];
const monthOf = (date) => String(date || '').slice(0, 7);

/** The months (YYYY-MM) among `dates` whose salary is paid for this person. */
export async function lockedMonths(staffId, dates = []) {
  const months = [...new Set(dates.map(monthOf).filter((m) => /^\d{4}-\d{2}$/.test(m)))];
  if (!staffId || !months.length) return [];
  const paid = await FoodPayout.find({ kind: { $in: SALARY_KINDS }, payeeId: staffId, period: { $in: months }, status: 'paid' }).select('period').lean();
  return [...new Set(paid.map((p) => p.period))].sort();
}

/** Throws 409 when any of `dates` falls in a month whose salary is already paid. */
export async function assertAttendanceOpen(staffId, dates = [], name = 'This person') {
  const locked = await lockedMonths(staffId, Array.isArray(dates) ? dates : [dates]);
  if (locked.length) {
    throw Object.assign(
      new ValidationError(`${name}'s salary for ${locked.join(', ')} is already paid, so that month's attendance is locked and cannot be changed.`),
      { statusCode: 409, code: 'ATTENDANCE_LOCKED' },
    );
  }
}
