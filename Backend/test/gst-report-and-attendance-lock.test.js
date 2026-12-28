// GST report for filing (super admin) and the attendance lock: once a month's salary is paid, that month's attendance
// cannot be marked, put on leave or deleted (clocking in and out for today still works).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, mongoose } from './helpers/fixture.js';

let fx; let A; let B; let cook;
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const ok = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.body)); return res.body.data; };
const DAY = 86400000;
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
let seq = 0;

async function order(f, { status = 'delivered', at = new Date(), pricing, paymentStatus = 'paid', method = 'razorpay' }) {
    const r = await fx.models.FoodOrder.collection.insertOne({
        order_id: `GST${fx.ts}${++seq}`, orderId: `GST${fx.ts}${seq}`, userId: oid(f.customerId), storeId: oid(f.storeId), franchiseId: oid(f.franchiseId),
        orderStatus: status, deliveryState: { deliveredAt: at }, payment: { method, status: paymentStatus }, pricing, items: [], createdAt: at, updatedAt: at,
    });
    return String(r.insertedId);
}

before(async () => {
    fx = await createFixture(); A = fx.F.A; B = fx.F.B;
    cook = await fx.staff('A', 'Pizza Maker', 'lockcook', { clockIn: false });
});
after(async () => { await fx?.teardown(); });

describe('GST report', () => {
    const now = new Date();
    const month = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
    before(async () => {
        // food 400 - coupon 40 + handling 20 = taxable 380; GST 5% = 19; other charges (packaging 10 + delivery 30 + platform 5) = 45
        await order(A, { pricing: { subtotal: 400, discount: 40, handlingFee: 20, packagingFee: 10, deliveryFee: 30, platformFee: 5, tax: 19, gstRate: 5, total: 444 } });
        await order(B, { method: 'razorpay_qr', pricing: { subtotal: 200, discount: 0, handlingFee: 0, packagingFee: 0, deliveryFee: 0, platformFee: 0, tax: 10, gstRate: 5, total: 210 } });
        await order(A, { paymentStatus: 'refunded', pricing: { subtotal: 100, tax: 5, gstRate: 5, total: 105 } });          // refunded after delivery: listed apart
        await order(A, { status: 'cancelled_by_user', pricing: { subtotal: 300, tax: 15, gstRate: 5, total: 315, cancellationFeeCharged: 30 } }); // no GST
        await order(A, { at: new Date(Date.now() - 70 * DAY), pricing: { subtotal: 999, tax: 50, gstRate: 5, total: 1049 } });   // an earlier month
    });
    test('taxable value, CGST / SGST halves and other charges per order; totals for the month', async () => {
        const r = ok(await fx.call('GET', `/v1/food/admin/gst-report?month=${month}`, fx.SA));
        assert.deepEqual([r.totals.invoices, r.totals.taxable, r.totals.tax, r.totals.cgst, r.totals.sgst, r.totals.otherCharges, r.totals.invoiceValue], [2, 580, 29, 14.5, 14.5, 45, 654]);
        const a = r.lines.find((l) => l.taxable === 380);
        assert.deepEqual([a.cgst, a.sgst, a.otherCharges, a.sac, a.rate], [9.5, 9.5, 45, '996331', 5]);
        assert.equal(r.lines.find((l) => l.taxable === 200).payment, 'cod_online');
        assert.deepEqual([r.refunded.count, r.refunded.tax], [1, 5]);
        assert.deepEqual(r.byRate.map((x) => [x.rate, x.tax]), [[5, 29]]);
        assert.equal(r.byStore.length, 2);
    });
    test('filters by franchise; the CSV has one row per order and the total; only the super admin', async () => {
        const fa = ok(await fx.call('GET', `/v1/food/admin/gst-report?month=${month}&franchiseId=${A.franchiseId}`, fx.SA));
        assert.equal(fa.totals.tax, 19);
        const csv = await fx.call('GET', `/v1/food/admin/gst-report?month=${month}&format=csv`, fx.SA);
        assert.equal(csv.status, 200);
        assert.match(csv.headers['content-type'], /text\/csv/);
        const text = csv.text || String(csv.body);
        assert.match(text, /Invoice no,Invoice date/);
        assert.match(text, /Refunded \(not counted\)/);
        assert.match(text, /Total \(counted\).*580,14\.5,14\.5,29,45,654/);
        for (const t of [A.adminToken, A.managerToken, A.customerToken]) assert.equal((await fx.call('GET', '/v1/food/admin/gst-report', t)).status, 403);
        assert.equal((await fx.call('GET', '/v1/food/admin/gst-report?from=2026-12-10&to=2026-12-01', fx.SA)).status, 400);
    });
});

describe('a paid month\'s attendance is locked', () => {
    const now = new Date();
    const month = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
    const today = ymd(now);
    const ATT = '/v1/store/attendance';
    let baker; let markId;
    before(async () => {
        baker = await fx.staff('A', 'Pizza Maker', 'lockbaker', { clockIn: false });
        await mongoose.connection.collection('storemanagers').updateOne({ _id: oid(baker.staffId) }, { $set: { joinedDate: new Date(Date.now() - 120 * DAY), 'personalDetails.salary': 12000 } });
    });
    test('before the salary is paid, the month can be corrected', async () => {
        const mark = await fx.call('POST', ATT, A.managerToken, { staffId: baker.staffId, date: today, status: 'absent', notes: 'Did not come in' });
        assert.equal(mark.status, 201, JSON.stringify(mark.body));
        markId = mark.body.data._id || mark.body.data.id;
    });
    test('once paid: marking, leave and deleting a mark in that month are refused (409)', async () => {
        ok(await fx.call('POST', '/v1/food/franchise/payouts/salaries', A.adminToken, { staffId: baker.staffId, period: month, amount: 3000, method: 'upi', reference: `LOCK${fx.ts}`, proofUrl: fx.proof(A.adminToken), note: 'Advance for this month' }), 201);
        const del = await fx.call('DELETE', `${ATT}/${markId}`, A.managerToken);
        assert.equal(del.status, 409, JSON.stringify(del.body));
        assert.match(del.body.message || del.body.error, /locked/);
        assert.equal((await fx.call('POST', ATT, A.managerToken, { staffId: baker.staffId, date: today, status: 'present', notes: 'Came in late', checkIn: '09:00' })).status, 409);
        assert.equal((await fx.call('POST', `${ATT}/leave`, A.managerToken, { staffId: baker.staffId, from: today, to: today, reason: 'Sick leave' })).status, 409);
        assert.equal((await fx.call('POST', `${ATT}/leave?storeId=${A.storeId}`, A.adminToken, { staffId: baker.staffId, from: today, to: today, reason: 'Sick leave' })).status, 409, 'the franchise admin too');
        const desk = ok(await fx.call('GET', `/v1/food/franchise/payouts/salaries?period=${month}`, A.adminToken));
        assert.equal(desk.people.find((p) => p.staffId === baker.staffId).months[0].locked, true);
        assert.equal(desk.people.find((p) => p.staffId === cook.staffId).months[0].locked, false, 'only the paid person is locked');
    });
    test('another person\'s attendance and clocking in for today still work', async () => {
        assert.equal((await fx.call('POST', `${ATT}/staff/${cook.staffId}/clock-in`, A.managerToken)).status, 201);
    });
    test('a payment reversed as "not received" unlocks the month', async () => {
        const { FoodPayout } = await import('../src/modules/food/payouts/models/payout.model.js');
        await FoodPayout.updateOne({ payeeId: oid(baker.staffId), period: month }, { $set: { status: 'reversed' }, $unset: { activeKey: '' } });
        ok(await fx.call('DELETE', `${ATT}/${markId}`, A.managerToken));
    });
});
