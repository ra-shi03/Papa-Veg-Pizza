// Gig booking (docs/gig-booking.md): riders book a date + slot; not being available, or cancelling late, costs the
// penalty they agreed to. The super admin sets slots and rules, waives penalties and releases riders. Penalties are part
// of what the rider owes the company (delivery wallet).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, mongoose } from './helpers/fixture.js';

let fx; let gig; let allDay;
const RIDER = '/v1/food/delivery/gigs';
const ADMIN = '/v1/food/admin/gigs';
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const col = (n) => mongoose.connection.collection(n);
const bookings = () => col('food_rider_gig_bookings');
const sessions = () => col('food_rider_online_sessions');
const ok = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.body)); return res.body.data; };
const refused = (res, status, code) => { assert.equal(res.status, status, JSON.stringify(res.body)); if (code) assert.equal(res.body.code, code); };
const HOUR = 3600000;
const dayFrom = (n) => gig.istDate(new Date(Date.now() + n * 24 * HOUR));
const slotBody = (o = {}) => ({ name: 'Dinner', startTime: '18:00', endTime: '22:00', days: [0, 1, 2, 3, 4, 5, 6], capacity: 5, franchiseId: null, ...o });
const addSlot = async (o) => ok(await fx.call('POST', `${ADMIN}/slots`, fx.SA, slotBody(o)), 201);
const book = (r, slotId, date, terms = {}) => fx.call('POST', RIDER, r.token, { slotId, date, noShowPenalty: 50, lateCancelPenalty: 25, ...terms });
const wallet = async (r) => ok(await fx.call('GET', '/v1/food/delivery/wallet', r.token)).wallet;
const setRules = async (o) => ok(await fx.call('PUT', `${ADMIN}/settings`, fx.SA, o));
/** Moves a booking so that it ran from `from` to `to` hours from now. */
const move = (id, from, to) => bookings().updateOne({ _id: oid(id) }, { $set: { startsAt: new Date(Date.now() + from * HOUR), endsAt: new Date(Date.now() + to * HOUR) } });
const wasOnline = (r, from, to) => sessions().insertOne({ riderId: oid(r.id), onAt: new Date(Date.now() + from * HOUR), offAt: new Date(Date.now() + to * HOUR) });
let phoneSeq = 0;   // the fixture's random phone can repeat when many riders are made at once
const offlineRider = (o = {}) => fx.partner('approved', { availabilityStatus: 'offline', phone: `97${String(++phoneSeq).padStart(8, '0')}`, ...o });

before(async () => {
    fx = await createFixture();
    gig = await import('../src/modules/food/gigs/services/gig.service.js');
    allDay = await addSlot({ name: 'Lunch', startTime: '12:00', endTime: '16:00', capacity: 50 });
});
after(async () => { await fx?.teardown(); });

describe('who can do what', () => {
    test('only the super admin manages gigs; only riders book', async () => {
        const r = await offlineRider();
        for (const token of [r.token, fx.F.A.adminToken, fx.F.A.managerToken, fx.F.A.customerToken]) {
            refused(await fx.call('GET', `${ADMIN}/settings`, token), 403);
            refused(await fx.call('POST', `${ADMIN}/slots`, token, slotBody()), 403);
            refused(await fx.call('GET', `${ADMIN}/bookings`, token), 403);
        }
        refused(await fx.call('GET', RIDER, fx.F.A.managerToken), 403);
        refused(await fx.call('GET', RIDER, null), 401);
    });
    test('another rider cannot cancel my gig', async () => {
        const [a, b] = [await offlineRider(), await offlineRider()];
        const mine = ok(await book(a, allDay.id, dayFrom(2)), 201);
        refused(await fx.call('PATCH', `${RIDER}/${mine.id}/cancel`, b.token, {}), 404);
    });
    test('bad input is 400', async () => {
        const r = await offlineRider();
        refused(await fx.call('POST', `${ADMIN}/slots`, fx.SA, slotBody({ startTime: '25:00' })), 400);
        refused(await fx.call('POST', `${ADMIN}/slots`, fx.SA, slotBody({ startTime: '10:00', endTime: '10:00' })), 400);
        refused(await fx.call('POST', `${ADMIN}/slots`, fx.SA, slotBody({ days: [] })), 400);
        refused(await fx.call('PUT', `${ADMIN}/settings`, fx.SA, { noShowPenalty: -1 }), 400);
        refused(await book(r, allDay.id, '2026-02-31'), 400);
        refused(await book(r, allDay.id, dayFrom(-1)), 400);
        refused(await book(r, allDay.id, dayFrom(7)), 400);   // 7 days, today included
    });
});

describe('booking', () => {
    test('the rider sees the day, books it, and it shows as booked', async () => {
        const r = await offlineRider();
        const date = dayFrom(1);
        const before_ = ok(await fx.call('GET', `${RIDER}?date=${date}`, r.token));
        assert.equal(before_.dates.length, 7);
        assert.equal(before_.slots.find((s) => s.id === allDay.id).state, 'open');
        const b = ok(await book(r, allDay.id, date), 201);
        assert.equal(b.startsAt, `${date}T06:30:00.000Z`);   // 12:00 in India
        assert.equal(b.terms.noShowPenalty, 50);
        const s = ok(await fx.call('GET', `${RIDER}?date=${date}`, r.token)).slots.find((x) => x.id === allDay.id);
        assert.equal(s.state, 'booked');
        assert.equal(ok(await fx.call('GET', `${RIDER}/mine`, r.token)).upcoming.length, 1);
        refused(await book(r, allDay.id, date), 409, 'GIG_CLASH');
    });
    test('overlapping slots are refused; a slot past midnight ends the next day', async () => {
        const r = await offlineRider();
        const night = await addSlot({ name: 'Night', startTime: '22:00', endTime: '02:00' });
        const early = await addSlot({ name: 'Early', startTime: '01:00', endTime: '05:00' });
        const b = ok(await book(r, night.id, dayFrom(2)), 201);
        assert.equal(new Date(b.endsAt) - new Date(b.startsAt), 4 * HOUR);
        refused(await book(r, early.id, dayFrom(3)), 409, 'GIG_CLASH');
        ok(await book(r, early.id, dayFrom(4)), 201);
    });
    test('the rider limit holds when many book at the same moment', async () => {
        const small = await addSlot({ name: 'Small', startTime: '06:00', endTime: '08:00', capacity: 2 });
        for (const n of [1, 2, 3, 4, 5, 6]) {
            const riders = await Promise.all(Array.from({ length: 8 }, () => offlineRider()));
            const res = await Promise.all(riders.map((r) => book(r, small.id, dayFrom(n))));
            assert.equal(await bookings().countDocuments({ slotId: oid(small.id), date: dayFrom(n), status: 'booked' }), 2);
            assert.equal(res.filter((x) => x.status === 201).length, 2);
            for (const x of res.filter((y) => y.status !== 201)) refused(x, 409, 'GIG_FULL');
        }
    });
    test('one rider booking two overlapping slots at the same moment gets one', async () => {
        const [x, y] = [await addSlot({ name: 'First', startTime: '06:00', endTime: '09:00' }), await addSlot({ name: 'Second', startTime: '08:00', endTime: '10:00' })];
        for (const n of [1, 2, 3, 4, 5]) {
            const r = await offlineRider();
            const res = await Promise.all([x, y, x, y].map((s) => book(r, s.id, dayFrom(n))));
            assert.equal(res.filter((q) => q.status === 201).length, 1, JSON.stringify(res.map((q) => q.body)));
            assert.equal(await bookings().countDocuments({ riderId: oid(r.id), status: 'booked' }), 1);
        }
    });
    test('a franchise slot is only for its riders; days of the week count', async () => {
        const own = await addSlot({ name: 'Only A', startTime: '08:00', endTime: '09:00', franchiseId: fx.F.A.franchiseId });
        const date = dayFrom(1);
        const a = await offlineRider({ franchiseId: oid(fx.F.A.franchiseId) });
        const b = await offlineRider({ franchiseId: oid(fx.F.B.franchiseId) });
        refused(await book(b, own.id, date), 404);
        ok(await book(a, own.id, date), 201);
        const otherDay = await addSlot({ name: 'Other day', startTime: '09:00', endTime: '10:00', days: [(new Date(`${date}T00:00:00Z`).getUTCDay() + 1) % 7] });
        refused(await book(a, otherDay.id, date), 404);
    });
    test('a penalty that went up while confirming is refused; one agreed to stays', async () => {
        const r = await offlineRider();
        const b = ok(await book(r, allDay.id, dayFrom(1)), 201);
        await setRules({ noShowPenalty: 200 });
        refused(await book(r, allDay.id, dayFrom(2)), 409, 'GIG_TERMS_CHANGED');
        await move(b.id, -3, -1);
        await gig.settleDueGigs();
        assert.equal((await bookings().findOne({ _id: oid(b.id) })).penalty.amount, 50);
        await setRules({ noShowPenalty: 50 });
    });
    test('switched off: nothing to book', async () => {
        const r = await offlineRider();
        await setRules({ enabled: false });
        assert.equal(ok(await fx.call('GET', RIDER, r.token)).enabled, false);
        refused(await book(r, allDay.id, dayFrom(1)), 409, 'GIGS_CLOSED');
        await setRules({ enabled: true });
    });
});

describe('attendance and penalties', () => {
    const finished = async (r) => { const b = ok(await book(r, allDay.id, dayFrom(1)), 201); await move(b.id, -5, -1); return b.id; };
    test('online for enough of the gig: completed, no penalty', async () => {
        const r = await offlineRider();
        const id = await finished(r);
        await wasOnline(r, -6, -4);      // 1 of the 4 hours
        await wasOnline(r, -3, -1.5);    // 1.5 more: 62%
        await gig.settleDueGigs();
        const b = await bookings().findOne({ _id: oid(id) });
        assert.deepEqual([b.status, Math.round(b.onlineMinutes), b.penalty.status], ['completed', 150, 'none']);
        assert.equal((await wallet(r)).deliveryWallet.dues, 0);
    });
    test('not available: penalty charged once and owed to the company; Pay to company clears it', async () => {
        const r = await offlineRider();
        const id = await finished(r);
        await wasOnline(r, -5, -4);      // 25%
        await Promise.all([gig.settleDueGigs(), gig.settleDueGigs(), fx.call('GET', `${RIDER}/mine`, r.token)]);
        assert.equal((await bookings().findOne({ _id: oid(id) })).status, 'no_show');
        let w = await wallet(r);
        assert.deepEqual([w.deliveryWallet.balance, w.deliveryWallet.dues, w.deliveryWallet.penaltyDue, w.deliveryWallet.deposit], [-50, 50, 50, 0]);
        assert.equal(w.transactions.find((t) => t.type === 'penalty').amount, 50);
        assert.equal(w.deliveryWallet.canTakeCashOrders, false);
        assert.ok(ok(await fx.call('GET', '/v1/food/admin/cash-flow', fx.SA)).riders.some((x) => x.riderId === r.id && x.dues === 50 && x.penaltyDue === 50));
        refused(await fx.call('POST', `/v1/food/admin/cash-flow/riders/${r.id}/receipts`, fx.SA, { amount: 51, method: 'cash', reference: 'RCPT-G1' }), 400);
        ok(await fx.call('POST', `/v1/food/admin/cash-flow/riders/${r.id}/receipts`, fx.SA, { amount: 50, method: 'cash', reference: 'RCPT-G2' }), 201);
        w = (await wallet(r)).deliveryWallet;
        assert.deepEqual([w.balance, w.dues, w.penaltyDue], [0, 0, 0]);
        // waived after it was paid: the money stays theirs, as a deposit
        ok(await fx.call('PATCH', `${ADMIN}/bookings/${id}/waive`, fx.SA, { reason: 'App was down' }));
        w = (await wallet(r)).deliveryWallet;
        assert.deepEqual([w.balance, w.dues, w.deposit], [50, 0, 50]);
        refused(await fx.call('PATCH', `${ADMIN}/bookings/${id}/waive`, fx.SA, { reason: 'Twice' }), 409, 'NO_PENALTY');
    });
    test('the app toggle is what counts as online', async () => {
        const r = await offlineRider();
        const status = (s) => fx.call('PATCH', '/v1/food/delivery/availability', r.token, { status: s });
        ok(await status('online')); ok(await status('online'));
        assert.equal(await sessions().countDocuments({ riderId: oid(r.id), offAt: null }), 1);
        ok(await fx.call('PATCH', '/v1/food/delivery/availability', r.token, { latitude: 22.7, longitude: 75.8 }));
        assert.equal(await sessions().countDocuments({ riderId: oid(r.id), offAt: null }), 1, 'a GPS fix changes nothing');
        ok(await status('offline'));
        assert.equal(await sessions().countDocuments({ riderId: oid(r.id), offAt: null }), 0);
    });
    test('a gig that is still running is not decided', async () => {
        const r = await offlineRider();
        const b = ok(await book(r, allDay.id, dayFrom(1)), 201);
        await move(b.id, -1, 1);
        await gig.settleDueGigs();
        assert.equal((await bookings().findOne({ _id: oid(b.id) })).status, 'booked');
        refused(await fx.call('PATCH', `${RIDER}/${b.id}/cancel`, r.token, {}), 409, 'GIG_STARTED');
    });
});

describe('cancelling', () => {
    test('early is free; late costs the late penalty; the place is free again', async () => {
        const r = await offlineRider();
        const free = ok(await book(r, allDay.id, dayFrom(2)), 201);
        assert.equal(ok(await fx.call('PATCH', `${RIDER}/${free.id}/cancel`, r.token, {})).penalty.status, 'none');
        const again = ok(await book(r, allDay.id, dayFrom(2)), 201);
        await move(again.id, 2, 6);
        refused(await fx.call('PATCH', `${RIDER}/${again.id}/cancel`, r.token, { maxPenalty: 0 }), 409, 'GIG_TERMS_CHANGED');
        const late = ok(await fx.call('PATCH', `${RIDER}/${again.id}/cancel`, r.token, { maxPenalty: 25 }));
        assert.deepEqual([late.status, late.penalty.kind, late.penalty.amount], ['cancelled', 'late_cancel', 25]);
        assert.equal((await wallet(r)).deliveryWallet.dues, 25);
        refused(await fx.call('PATCH', `${RIDER}/${again.id}/cancel`, r.token, {}), 409, 'GIG_CLOSED');
    });
});

describe('not the rider\'s doing: no penalty', () => {
    test('released by the super admin, slot removed, rider blocked', async () => {
        const slot = await addSlot({ name: 'To remove', startTime: '10:00', endTime: '11:00' });
        const [a, b, c] = [await offlineRider(), await offlineRider(), await offlineRider()];
        const [ba, bb, bc] = [ok(await book(a, slot.id, dayFrom(1)), 201), ok(await book(b, slot.id, dayFrom(1)), 201), ok(await book(c, allDay.id, dayFrom(1)), 201)];
        refused(await fx.call('PATCH', `${ADMIN}/bookings/${ba.id}/release`, fx.SA, {}), 400);
        ok(await fx.call('PATCH', `${ADMIN}/bookings/${ba.id}/release`, fx.SA, { reason: 'Rider is ill' }));
        refused(await fx.call('PATCH', `${ADMIN}/slots/${slot.id}`, fx.SA, { startTime: '09:00' }), 409, 'SLOT_BOOKED');
        assert.equal(ok(await fx.call('PATCH', `${ADMIN}/slots/${slot.id}`, fx.SA, { capacity: 9 })).capacity, 9);
        assert.equal(ok(await fx.call('DELETE', `${ADMIN}/slots/${slot.id}`, fx.SA)).released, 1);
        ok(await fx.call('PATCH', `/v1/food/admin/delivery/${c.id}/suspend`, fx.SA, { reason: 'test' }));
        for (const x of [ba, bb, bc]) {
            const row = await bookings().findOne({ _id: oid(x.id) });
            assert.deepEqual([row.status, row.penalty.status], ['released', 'none']);
        }
    });
});

describe('a booked gig is needed to go online (off by default)', () => {
    test('refused without one, allowed from 30 minutes before; an online rider is not affected', async () => {
        await setRules({ requireGigToGoOnline: true });
        const r = await offlineRider();
        const go = () => fx.call('PATCH', '/v1/food/delivery/availability', r.token, { status: 'online' });
        refused(await go(), 400, 'GIG_REQUIRED');
        const b = ok(await book(r, allDay.id, dayFrom(1)), 201);
        await move(b.id, 1, 5);
        refused(await go(), 400, 'GIG_REQUIRED');
        await move(b.id, 0.4, 5);
        ok(await go());
        await move(b.id, 10, 12);
        ok(await go());
        await setRules({ requireGigToGoOnline: false });
    });
});

test('bookings list: filters, search and totals', async () => {
    const r = await offlineRider({ name: 'Zed Findme' });
    const b = ok(await book(r, allDay.id, dayFrom(1)), 201);
    const list = ok(await fx.call('GET', `${ADMIN}/bookings?search=findme&status=booked&from=${dayFrom(0)}&to=${dayFrom(6)}`, fx.SA));
    assert.deepEqual([list.total, list.rows[0].id, list.rows[0].rider.name, list.totals.booked], [1, b.id, 'Zed Findme', 1]);
    assert.ok(ok(await fx.call('GET', `${ADMIN}/bookings?penalty=charged&from=${dayFrom(0)}&to=${dayFrom(6)}`, fx.SA)).totals.charged > 0);
});
