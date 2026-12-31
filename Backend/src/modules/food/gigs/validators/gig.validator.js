import { z } from 'zod';
import { ValidationError } from '../../../../core/auth/errors.js';

// Shapes and limits of the request bodies and queries; the booking rules are in services/gig.service.js.
const date = z.string().refine((v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v, 'Use a real date, YYYY-MM-DD');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 18:30');
const id = z.string().regex(/^[a-f0-9]{24}$/i, 'Not a valid id');
const rupees = z.number().min(0).max(5000).multipleOf(0.01);
const reason = z.string().trim().min(3, 'Give a reason (at least 3 letters)').max(300);

const slot = {
  name: z.string().trim().min(2, 'Give the slot a name').max(60),
  startTime: time,
  endTime: time,
  days: z.array(z.number().int().min(0).max(6)).min(1, 'Choose at least one day').transform((d) => [...new Set(d)].sort()),
  capacity: z.number().int('Riders must be a whole number').min(1).max(1000),
  franchiseId: id.nullable().optional(),
  isActive: z.boolean().optional(),
};

const schemas = {
  dayQuery: z.object({ date: date.optional() }),
  book: z.object({ slotId: id, date, noShowPenalty: z.number().min(0), lateCancelPenalty: z.number().min(0) }),
  cancel: z.object({ reason: z.string().trim().max(300).optional(), maxPenalty: z.number().min(0).optional() }),
  settings: z.object({
    enabled: z.boolean(), requireGigToGoOnline: z.boolean(),
    bookingDaysAhead: z.number().int().min(1).max(30), freeCancelHours: z.number().min(0).max(72),
    minOnlinePercent: z.number().int().min(1).max(100), noShowPenalty: rupees, lateCancelPenalty: rupees,
  }).partial(),
  slotCreate: z.object(slot),
  slotUpdate: z.object(slot).partial(),
  bookingsQuery: z.object({
    from: date.optional(), to: date.optional(), franchiseId: id.optional(),
    status: z.enum(['booked', 'completed', 'no_show', 'cancelled', 'released']).optional(),
    penalty: z.enum(['charged', 'waived']).optional(),
    search: z.string().trim().max(60).optional(), page: z.string().regex(/^\d{1,5}$/).optional(),
  }),
  reason: z.object({ reason }),
};

export function validateGig(name, input) {
  const result = schemas[name].safeParse(input || {});
  if (!result.success) {
    const issue = result.error.errors[0];
    throw new ValidationError(issue.path?.length ? `${issue.path.join('.')}: ${issue.message}` : issue.message);
  }
  return result.data;
}
