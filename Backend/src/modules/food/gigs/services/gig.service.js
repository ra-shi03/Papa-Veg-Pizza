import mongoose from 'mongoose';
import { RiderGigSettings } from '../models/gigSettings.model.js';
import { RiderGigSlot } from '../models/gigSlot.model.js';
import { RiderGigBooking } from '../models/gigBooking.model.js';
import { FoodDeliveryPartner } from '../../delivery/models/deliveryPartner.model.js';
import { FoodFranchise } from '../../franchise/models/franchise.model.js';
import { NotFoundError, ValidationError } from '../../../../core/auth/errors.js';
import { logger } from '../../../../utils/logger.js';
import { onlineMinutes, recordOnlineState } from './onlineTime.service.js';
import { notifyGig } from './gigNotify.service.js';

// Gig booking for delivery partners (docs/gig-booking.md): riders book a date and a slot; one who is then not available,
// or cancels late, is charged the penalty they agreed to when booking. Penalties are read by the rider's wallet
// (cashflow/services/cashLedger.service.js).

export const ONLINE_EARLY_MINUTES = 30;    // how long before a booked gig a rider may go online when a gig is needed
const REMIND_MINUTES = 30;
const PAGE = 50;
const HOUR = 60 * 60 * 1000;
const IST = 5.5 * HOUR;

const isId = (v) => /^[a-f0-9]{24}$/i.test(String(v || ''));
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const conflict = (message, code, data = {}) => Object.assign(new Error(message), { name: 'ConflictError', statusCode: 409, publicCode: code, publicData: data });

// ----- dates (India) --------------------------------------------------------------------------------------------------

export const istDate = (d = new Date()) => new Date(d.getTime() + IST).toISOString().slice(0, 10);
const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 24 * HOUR).toISOString().slice(0, 10);
const weekday = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();
export const slotTimes = (slot, date) => {
  const startsAt = new Date(`${date}T${slot.startTime}:00+05:30`);
  let endsAt = new Date(`${date}T${slot.endTime}:00+05:30`);
  if (endsAt <= startsAt) endsAt = new Date(endsAt.getTime() + 24 * HOUR);
  return { startsAt, endsAt };
};

// ----- settings -------------------------------------------------------------------------------------------------------

const SETTING_KEYS = ['enabled', 'requireGigToGoOnline', 'bookingDaysAhead', 'freeCancelHours', 'minOnlinePercent', 'noShowPenalty', 'lateCancelPenalty'];

export async function getSettings() {
  const doc = await RiderGigSettings.findOne({ key: 'default' }).lean() || new RiderGigSettings().toObject();
  return Object.fromEntries(SETTING_KEYS.map((k) => [k, doc[k]]));
}

export async function updateSettings(body) {
  await RiderGigSettings.findOneAndUpdate({ key: 'default' }, { $set: body }, { upsert: true, setDefaultsOnInsert: true, runValidators: true });
  return getSettings();
}

// ----- shared ---------------------------------------------------------------------------------------------------------

const freeCancelUntil = (b) => new Date(b.startsAt.getTime() - (b.terms?.freeCancelHours || 0) * HOUR);

const bookingView = (b, now = new Date()) => ({
  id: String(b._id), slotId: String(b.slotId), slotName: b.slotName, date: b.date, startsAt: b.startsAt, endsAt: b.endsAt,
  status: b.status, running: b.status === 'booked' && b.startsAt <= now && b.endsAt > now,
  terms: b.terms, freeCancelUntil: freeCancelUntil(b), canCancel: b.status === 'booked' && b.startsAt > now,
  cancelCost: b.status === 'booked' && now > freeCancelUntil(b) ? r2(b.terms?.lateCancelPenalty) : 0,
  onlineMinutes: b.onlineMinutes == null ? null : Math.round(b.onlineMinutes),
  cancelReason: b.cancelReason || '',
  penalty: {
    status: b.penalty?.status || 'none', kind: b.penalty?.kind || null, amount: r2(b.penalty?.amount),
    chargedAt: b.penalty?.chargedAt || null, waiveReason: b.penalty?.waiveReason || '',
  },
});

const charge = (kind, amount, now) => (amount > 0
  ? { status: 'charged', kind, amount: r2(amount), chargedAt: now, waivedAt: null, waivedBy: null, waiveReason: '' }
  : { status: 'none', kind: null, amount: 0, chargedAt: null, waivedAt: null, waivedBy: null, waiveReason: '' });

/** Ends one booking without a penalty (not the rider's doing). */
async function release(filter, reason, now = new Date()) {
  const rows = await RiderGigBooking.find({ ...filter, status: 'booked' }).select('_id').lean();
  const released = [];
  for (const { _id } of rows) {
    const b = await RiderGigBooking.findOneAndUpdate({ _id, status: 'booked' }, { $set: { status: 'released', closedAt: now, cancelReason: reason } }, { new: true }).lean();
    if (b) { released.push(b); void notifyGig(b, 'released'); }
  }
  return released;
}

/** A rider was blocked: their gigs that have not ended are given back, without a penalty. */
export async function releaseRiderGigs(riderId, reason = 'Your account was blocked') {
  try {
    return (await release({ riderId: oid(riderId), endsAt: { $gt: new Date() } }, reason)).length;
  } catch (err) {
    logger.error(`Gigs of blocked rider ${riderId} not released: ${err.message}`);
    return 0;
  }
}

// ----- deciding gigs that ended ---------------------------------------------------------------------------------------

/** Decides every gig that has ended (or one rider's): attended, or a no-show with its penalty. Each is decided once. */
export async function settleDueGigs({ riderId = null, now = new Date() } = {}) {
  const due = await RiderGigBooking.find({ status: 'booked', endsAt: { $lte: now }, ...(riderId ? { riderId: oid(riderId) } : {}) })
    .sort({ endsAt: 1 }).limit(500).lean();
  if (!due.length) return 0;
  const riders = await FoodDeliveryPartner.find({ _id: { $in: due.map((b) => b.riderId) } }).select('status').lean();
  const approved = new Set(riders.filter((r) => r.status === 'approved').map((r) => String(r._id)));
  let done = 0;
  for (const b of due) {
    if (!approved.has(String(b.riderId))) { done += (await release({ _id: b._id }, 'Your account was not active', now)).length; continue; }
    const minutes = await onlineMinutes(b.riderId, b.startsAt, b.endsAt);
    const needed = ((b.endsAt - b.startsAt) / 60000) * ((b.terms?.minOnlinePercent || 0) / 100);
    const attended = minutes + 0.01 >= needed;
    const saved = await RiderGigBooking.findOneAndUpdate(
      { _id: b._id, status: 'booked' },
      { $set: { status: attended ? 'completed' : 'no_show', onlineMinutes: r2(minutes), closedAt: now, penalty: charge('no_show', attended ? 0 : b.terms?.noShowPenalty, now) } },
      { new: true },
    ).lean();
    if (!saved) continue;
    done += 1;
    if (!attended) void notifyGig(saved, 'no_show');
  }
  return done;
}

async function remindUpcoming(now = new Date()) {
  const soon = await RiderGigBooking.find({ status: 'booked', remindedAt: null, startsAt: { $gt: now, $lte: new Date(now.getTime() + REMIND_MINUTES * 60000) } }).select('_id').limit(500).lean();
  for (const { _id } of soon) {
    const b = await RiderGigBooking.findOneAndUpdate({ _id, status: 'booked', remindedAt: null }, { $set: { remindedAt: now } }, { new: true }).lean();
    if (b) await notifyGig(b, 'reminder');
  }
}

/** Once a minute (server.js). */
export async function runGigJobs(now = new Date()) {
  await settleDueGigs({ now });
  await remindUpcoming(now);
}

// ----- rider ----------------------------------------------------------------------------------------------------------

async function riderOf(user) {
  const rider = await FoodDeliveryPartner.findById(user.userId).select('franchiseId status availabilityStatus').lean();
  if (!rider) throw new NotFoundError('Delivery partner not found');
  return rider;
}

const slotScope = (rider) => ({ deletedAt: null, isActive: true, franchiseId: { $in: [null, ...(rider.franchiseId ? [rider.franchiseId] : [])] } });

/** GET /food/delivery/gigs?date= : the rules, the days that can be booked, and that day's slots. */
export async function listGigs(user, q = {}) {
  const [rider, settings] = await Promise.all([riderOf(user), getSettings()]);
  const now = new Date();
  const today = istDate(now);
  const dates = Array.from({ length: settings.bookingDaysAhead }, (_, i) => addDays(today, i));
  const date = dates.includes(q.date) ? q.date : today;
  if (!settings.enabled) return { enabled: false, settings, dates: [], date, slots: [] };

  const [slots, mine] = await Promise.all([
    RiderGigSlot.find(slotScope(rider)).sort({ startTime: 1, name: 1 }).lean(),
    RiderGigBooking.find({ riderId: rider._id, status: 'booked' }).lean(),
  ]);
  const ofDay = slots.filter((s) => s.days.includes(weekday(date)));
  const counts = await RiderGigBooking.aggregate([
    { $match: { slotId: { $in: ofDay.map((s) => s._id) }, date, status: 'booked' } },
    { $group: { _id: '$slotId', n: { $sum: 1 } } },
  ]);
  const taken = new Map(counts.map((c) => [String(c._id), c.n]));
  return {
    enabled: true,
    settings,
    dates: dates.map((d) => ({ date: d, slots: slots.filter((s) => s.days.includes(weekday(d))).length, booked: mine.filter((b) => b.date === d).length })),
    date,
    slots: ofDay.map((s) => {
      const { startsAt, endsAt } = slotTimes(s, date);
      const own = mine.find((b) => String(b.slotId) === String(s._id) && b.date === date);
      const left = Math.max(0, s.capacity - (taken.get(String(s._id)) || 0));
      const clash = !own && mine.some((b) => b.startsAt < endsAt && b.endsAt > startsAt);
      const state = own ? 'booked' : startsAt <= now ? 'started' : left === 0 ? 'full' : clash ? 'clash' : 'open';
      const free = new Date(startsAt.getTime() - settings.freeCancelHours * HOUR);
      return {
        id: String(s._id), name: s.name, startsAt, endsAt, spotsLeft: left, state,
        bookingId: own ? String(own._id) : null, freeCancelUntil: free, freeCancelNow: free > now,
      };
    }),
  };
}

/** GET /food/delivery/gigs/mine : upcoming gigs, past ones, and the penalties charged. */
export async function myGigs(user) {
  const rider = await riderOf(user);
  await settleDueGigs({ riderId: rider._id });
  const now = new Date();
  const [upcoming, past, counts] = await Promise.all([
    RiderGigBooking.find({ riderId: rider._id, status: 'booked' }).sort({ startsAt: 1 }).lean(),
    RiderGigBooking.find({ riderId: rider._id, status: { $ne: 'booked' } }).sort({ startsAt: -1 }).limit(PAGE).lean(),
    RiderGigBooking.aggregate([
      { $match: { riderId: rider._id } },
      { $group: { _id: '$status', n: { $sum: 1 }, penalties: { $sum: { $cond: [{ $eq: ['$penalty.status', 'charged'] }, '$penalty.amount', 0] } } } },
    ]),
  ]);
  const n = (s) => counts.find((c) => c._id === s)?.n || 0;
  return {
    upcoming: upcoming.map((b) => bookingView(b, now)),
    past: past.map((b) => bookingView(b, now)),
    summary: { completed: n('completed'), missed: n('no_show'), penalties: r2(counts.reduce((t, c) => t + c.penalties, 0)) },
  };
}

/** POST /food/delivery/gigs : the rider confirms a date and a slot, with the penalties the app showed them. */
export async function bookGig(user, { slotId, date, noShowPenalty, lateCancelPenalty }) {
  const [rider, settings] = await Promise.all([riderOf(user), getSettings()]);
  if (!settings.enabled) throw conflict('Gig booking is closed right now.', 'GIGS_CLOSED');
  const now = new Date();
  const today = istDate(now);
  if (date < today || date > addDays(today, settings.bookingDaysAhead - 1)) throw new ValidationError(`You can book gigs from today up to ${settings.bookingDaysAhead} day(s).`);
  if (noShowPenalty < settings.noShowPenalty || lateCancelPenalty < settings.lateCancelPenalty) {
    throw conflict('The penalty for this gig has changed. Check it and confirm again.', 'GIG_TERMS_CHANGED', { settings });
  }

  // One booking at a time per slot and per rider: both documents are written first, so two bookings at the same moment
  // run one after the other (the database retries the later one) and the limit and overlap checks always hold.
  let booking;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const slot = await RiderGigSlot.findOneAndUpdate({ _id: oid(slotId), ...slotScope(rider) }, { $inc: { bookSeq: 1 } }, { session, new: true, timestamps: false }).lean();
      if (!slot || !slot.days.includes(weekday(date))) throw new NotFoundError('This gig is not available any more.');
      const { startsAt, endsAt } = slotTimes(slot, date);
      if (startsAt <= now) throw conflict('This gig has already started.', 'GIG_STARTED');
      await FoodDeliveryPartner.collection.updateOne({ _id: rider._id }, { $inc: { gigBookSeq: 1 } }, { session });
      const clash = await RiderGigBooking.findOne({ riderId: rider._id, status: 'booked', startsAt: { $lt: endsAt }, endsAt: { $gt: startsAt } }).select('_id').session(session).lean();
      if (clash) throw conflict('You already have a gig booked at this time.', 'GIG_CLASH');
      const taken = await RiderGigBooking.countDocuments({ slotId: slot._id, date, status: 'booked' }).session(session);
      if (taken >= slot.capacity) throw conflict('This gig is full. Pick another one.', 'GIG_FULL');
      [booking] = await RiderGigBooking.create([{
        riderId: rider._id, slotId: slot._id, franchiseId: rider.franchiseId || null, slotName: slot.name, date, startsAt, endsAt,
        terms: {
          freeCancelHours: settings.freeCancelHours, minOnlinePercent: settings.minOnlinePercent,
          noShowPenalty: settings.noShowPenalty, lateCancelPenalty: settings.lateCancelPenalty,
        },
      }], { session });
    });
  } finally {
    await session.endSession();
  }
  // already online when booking (even from before online time was recorded): make sure that time counts
  if (rider.availabilityStatus === 'online') await recordOnlineState(rider._id, true, now);
  return bookingView(booking.toObject(), now);
}

/** PATCH /food/delivery/gigs/:id/cancel : free until the agreed time, then with the late cancellation penalty. */
export async function cancelGig(user, bookingId, { reason = '', maxPenalty } = {}) {
  if (!isId(bookingId)) throw new NotFoundError('Gig not found');
  const mine = { _id: oid(bookingId), riderId: oid(user.userId) };
  const b = await RiderGigBooking.findOne(mine).lean();
  if (!b) throw new NotFoundError('Gig not found');
  if (b.status !== 'booked') throw conflict('This gig is already closed.', 'GIG_CLOSED');
  const now = new Date();
  if (b.startsAt <= now) throw conflict('This gig has started, so it cannot be cancelled.', 'GIG_STARTED');
  const amount = now > freeCancelUntil(b) ? b.terms.lateCancelPenalty : 0;
  // the free time ran out while the rider was looking at the confirm sheet
  if (maxPenalty !== undefined && amount > maxPenalty) throw conflict(`Free cancellation has ended. Cancelling now costs ₹${amount}.`, 'GIG_TERMS_CHANGED', { cancelCost: amount });
  const saved = await RiderGigBooking.findOneAndUpdate(
    { ...mine, status: 'booked' },
    { $set: { status: 'cancelled', closedAt: now, cancelReason: reason, penalty: charge('late_cancel', amount, now) } },
    { new: true },
  ).lean();
  if (!saved) throw conflict('This gig is already closed.', 'GIG_CLOSED');
  if (saved.penalty.status === 'charged') void notifyGig(saved, 'late_cancel');
  return bookingView(saved, now);
}

/** Going online: refused outside a booked gig when the super admin asks for one. */
export async function assertGigToGoOnline(riderId, now = new Date()) {
  const s = await getSettings();
  if (!s.enabled || !s.requireGigToGoOnline) return;
  const ok = await RiderGigBooking.exists({ riderId: oid(riderId), status: 'booked', startsAt: { $lte: new Date(now.getTime() + ONLINE_EARLY_MINUTES * 60000) }, endsAt: { $gt: now } });
  if (!ok) {
    throw Object.assign(new Error(`Book a gig first. You can go online from ${ONLINE_EARLY_MINUTES} minutes before it starts.`), { name: 'ValidationError', statusCode: 400, publicCode: 'GIG_REQUIRED' });
  }
}

// ----- super admin ----------------------------------------------------------------------------------------------------

const upcomingOf = (slotId) => ({ slotId: oid(slotId), status: 'booked', endsAt: { $gt: new Date() } });

export async function listSlots() {
  const slots = await RiderGigSlot.find({ deletedAt: null }).sort({ startTime: 1, name: 1 }).lean();
  const [counts, franchises] = await Promise.all([
    RiderGigBooking.aggregate([{ $match: { status: 'booked', endsAt: { $gt: new Date() } } }, { $group: { _id: '$slotId', n: { $sum: 1 } } }]),
    FoodFranchise.find({}).select('name companyName').sort({ name: 1 }).lean(),
  ]);
  const n = new Map(counts.map((c) => [String(c._id), c.n]));
  const list = franchises.map((f) => ({ id: String(f._id), name: f.name || f.companyName || 'Franchise' }));
  const nameOf = new Map(list.map((f) => [f.id, f.name]));
  return {
    slots: slots.map((s) => ({
      id: String(s._id), name: s.name, startTime: s.startTime, endTime: s.endTime, days: s.days, capacity: s.capacity, isActive: s.isActive,
      franchiseId: s.franchiseId ? String(s.franchiseId) : null, franchiseName: s.franchiseId ? nameOf.get(String(s.franchiseId)) || 'Franchise' : 'All riders',
      upcoming: n.get(String(s._id)) || 0,
    })),
    franchises: list,
  };
}

const slotResult = async (id) => (await listSlots()).slots.find((s) => s.id === String(id));
async function assertFranchise(id) {
  if (id && !(await FoodFranchise.exists({ _id: oid(id) }))) throw new ValidationError('Franchise not found');
}

export async function createSlot(body) {
  await assertFranchise(body.franchiseId);
  if (body.startTime === body.endTime) throw new ValidationError('The end time must be different from the start time.');
  const slot = await RiderGigSlot.create(body);
  return slotResult(slot._id);
}

export async function updateSlot(id, body) {
  const slot = isId(id) ? await RiderGigSlot.findOne({ _id: oid(id), deletedAt: null }) : null;
  if (!slot) throw new NotFoundError('Slot not found');
  await assertFranchise(body.franchiseId);
  const changed = (k) => body[k] !== undefined && String(body[k] ?? '') !== String(slot[k] ?? '');
  if (['startTime', 'endTime', 'days', 'franchiseId'].some(changed)) {
    const booked = await RiderGigBooking.countDocuments(upcomingOf(id));
    if (booked) throw conflict(`${booked} rider booking(s) are on this slot, so its time, days and franchise cannot change. Add a new slot, or remove this one.`, 'SLOT_BOOKED');
  }
  Object.assign(slot, body);
  if (slot.startTime === slot.endTime) throw new ValidationError('The end time must be different from the start time.');
  await slot.save();
  return slotResult(id);
}

/** Removes a slot; riders booked on it are released without a penalty. */
export async function deleteSlot(id) {
  const slot = isId(id) ? await RiderGigSlot.findOneAndUpdate({ _id: oid(id), deletedAt: null }, { $set: { deletedAt: new Date(), isActive: false } }).lean() : null;
  if (!slot) throw new NotFoundError('Slot not found');
  const released = await release(upcomingOf(id), 'This slot was removed');
  return { released: released.length };
}

/** GET /food/admin/gigs/bookings : bookings of a date range, with totals for the same filters. */
export async function listBookings(q = {}) {
  await settleDueGigs();
  const today = istDate();
  const from = q.from || today;
  const to = q.to || addDays(from > today ? from : today, 7);
  const match = { date: { $gte: from, $lte: to } };
  if (isId(q.franchiseId)) match.franchiseId = oid(q.franchiseId);
  if (q.search) {
    const rx = new RegExp(q.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    match.riderId = { $in: await FoodDeliveryPartner.distinct('_id', { $or: [{ name: rx }, { phone: rx }] }) };
  }
  const filter = { ...match, ...(q.status ? { status: q.status } : {}), ...(q.penalty ? { 'penalty.status': q.penalty } : {}) };
  const page = Math.max(1, Number(q.page) || 1);
  const sumIf = (s) => ({ $sum: { $cond: [{ $eq: ['$penalty.status', s] }, '$penalty.amount', 0] } });
  const [rows, total, groups] = await Promise.all([
    RiderGigBooking.find(filter).sort({ startsAt: -1, _id: -1 }).skip((page - 1) * PAGE).limit(PAGE).populate('riderId', 'name phone availabilityStatus').lean(),
    RiderGigBooking.countDocuments(filter),
    RiderGigBooking.aggregate([{ $match: match }, { $group: { _id: '$status', n: { $sum: 1 }, charged: sumIf('charged'), waived: sumIf('waived') } }]),
  ]);
  const n = (s) => groups.find((g) => g._id === s)?.n || 0;
  const now = new Date();
  return {
    range: { from, to },
    totals: {
      booked: n('booked'), completed: n('completed'), noShow: n('no_show'), cancelled: n('cancelled'), released: n('released'),
      charged: r2(groups.reduce((t, g) => t + g.charged, 0)), waived: r2(groups.reduce((t, g) => t + g.waived, 0)),
    },
    rows: rows.map((b) => ({
      ...bookingView(b, now),
      rider: { id: b.riderId ? String(b.riderId._id) : null, name: b.riderId?.name || 'Deleted rider', phone: b.riderId?.phone || '', online: b.riderId?.availabilityStatus === 'online' },
    })),
    page, pages: Math.max(1, Math.ceil(total / PAGE)), total,
  };
}

/** Takes a charged penalty off the rider's wallet. */
export async function waivePenalty(user, id, reason) {
  const b = isId(id) ? await RiderGigBooking.findById(id).lean() : null;
  if (!b) throw new NotFoundError('Booking not found');
  const saved = await RiderGigBooking.findOneAndUpdate(
    { _id: b._id, 'penalty.status': 'charged' },
    { $set: { 'penalty.status': 'waived', 'penalty.waivedAt': new Date(), 'penalty.waivedBy': isId(user.userId) ? oid(user.userId) : null, 'penalty.waiveReason': reason } },
    { new: true },
  ).lean();
  if (!saved) throw conflict('There is no penalty to waive on this booking.', 'NO_PENALTY');
  void notifyGig(saved, 'waived');
  return bookingView(saved);
}

/** Lets a rider off a booked gig without a penalty (they told the office, an emergency...). */
export async function releaseBooking(id, reason) {
  if (!isId(id) || !(await RiderGigBooking.exists({ _id: oid(id) }))) throw new NotFoundError('Booking not found');
  await settleDueGigs();   // a gig that already ended is a no-show: waive its penalty instead
  const [b] = await release({ _id: oid(id) }, reason);
  if (!b) throw conflict('This gig is already closed. If a penalty was charged, waive it.', 'GIG_CLOSED');
  return bookingView(b);
}
