// Payouts in the online payment flow (client decision 2026-12-25, modules/food/payouts):
//   super admin -> franchise (its revenue after commission) -> riders, store managers and kitchen staff.
// Amounts come only from orders and attendance; one open request per payee and payer; paid / rejected once, with a
// reference that cannot be reused; scoped to the caller's own store / franchise; payouts wait 24 hours after payout
// details change; "not received" is decided one level above the payer. Store A and B are in different franchises; one
// rider delivers for both.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, mongoose } from './helpers/fixture.js';

let fx; let A; let B; let rider; let kitchen;
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const ok = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.body)); return res.body.data; };
const DAY = 86400000;
const BANK = { accountHolderName: 'Store Owner', accountNumber: '123456789012', ifscCode: 'HDFC0001234', bankName: 'HDFC' };
const ym = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const monthsAgo = (n) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - n); return ym(d); };
const daysIn = (period) => { const [y, m] = period.split('-').map(Number); return new Date(y, m, 0).getDate(); };
let seq = 0;

// food 400 + packaging 20 + delivery 30 = franchise revenue 450; 10% commission 45; franchise net 405
async function delivered(f, riderId, { riderEarning, ago = 2 * DAY }) {
    const at = new Date(Date.now() - ago);
    await fx.models.FoodOrder.collection.insertOne({
        order_id: `PO${fx.ts}${++seq}`, userId: oid(f.customerId), storeId: oid(f.storeId), franchiseId: oid(f.franchiseId), orderStatus: 'delivered',
        dispatch: { status: 'accepted', deliveryPartnerId: oid(riderId) }, deliveryState: { deliveredAt: at }, riderEarning, payment: { method: 'razorpay', status: 'paid' },
        pricing: { subtotal: 400, discount: 0, packagingFee: 20, deliveryFee: 30, platformFee: 10, tax: 20, commissionType: 'percent', commissionValue: 10, total: 480 },
        items: [], createdAt: at, updatedAt: at,
    });
}

async function attendance(f, staffId, period, { present = 0, half = 0, leave = 0 }) {
    const rows = [];
    let day = 1;
    const add = (status, n) => { for (let i = 0; i < n; i++) rows.push({ storeId: oid(f.storeId), franchiseId: oid(f.franchiseId), staffId: oid(staffId), date: `${period}-${String(day++).padStart(2, '0')}`, status, source: 'manager', createdAt: new Date(), updatedAt: new Date() }); };
    add('present', present); add('half_day', half); add('leave', leave);
    await mongoose.connection.collection('food_store_attendance').insertMany(rows);
}

const R = '/v1/food/delivery/payouts';
const S = '/v1/food/store/payouts';
const FR = '/v1/food/franchise/payouts';
const P = '/v1/food/admin/payouts';
const pay = (token, base, id, ref = `UTR${++seq}${fx.ts}`, extra = {}) => fx.call('POST', `${base}/${id}/pay`, token, { method: 'bank_transfer', reference: ref, proofUrl: fx.proof(token), ...extra });

before(async () => {
    fx = await createFixture(); A = fx.F.A; B = fx.F.B;
    rider = await fx.partner('approved', { franchiseId: oid(A.franchiseId) });
    await delivered(A, rider.id, { riderEarning: 80 });                       // cleared at store A
    await delivered(A, rider.id, { riderEarning: 30, ago: 60 * 60 * 1000 });  // delivered an hour ago: on hold
    await delivered(B, rider.id, { riderEarning: 60 });                       // cleared at store B
    kitchen = await fx.staff('A', 'Pizza Maker', 'paystaff', { clockIn: false });
});
after(async () => { await fx?.teardown(); });

describe('rider withdrawals (paid by the franchise admin of each store)', () => {
    let reqA; let reqB;
    test('balance per store from delivered orders; the last hour is on hold', async () => {
        const d = ok(await fx.call('GET', R, rider.token));
        const at = (f) => d.stores.find((s) => s.storeId === f.storeId);
        assert.deepEqual([at(A).available, at(A).onHold, at(B).available], [80, 30, 60]);
        assert.equal(d.totals.available, 140);
    });
    test('Withdraw makes one request per store, addressed to its franchise; pressing again is refused while they wait', async () => {
        const made = ok(await fx.call('POST', R, rider.token, {}), 201).requests;
        assert.equal(made.length, 2);
        reqA = made.find((p) => p.storeId === A.storeId); reqB = made.find((p) => p.storeId === B.storeId);
        assert.deepEqual([reqA.amount, reqB.amount], [80, 60]);
        assert.deepEqual([reqA.payer.type, reqA.payer.id], ['franchise', A.franchiseId]);
        assert.match(reqA.bank.accountNumber, /^•+\d{4}$/, 'the rider sees their own account masked');
        assert.equal((await fx.call('POST', R, rider.token, {})).status, 409);
    });
    test('two Withdraw presses at the same moment make one request per store, never two', async () => {
        const fast = await fx.partner('approved');
        await delivered(A, fast.id, { riderEarning: 200 });
        const results = await Promise.all([1, 2, 3].map(() => fx.call('POST', R, fast.token, {})));
        assert.equal(results.filter((r) => r.status === 201).length, 1, JSON.stringify(results.map((r) => r.status)));
    });
    test('only that store\'s franchise admin sees and pays it; the store manager pays nobody now', async () => {
        const incoming = ok(await fx.call('GET', FR, A.adminToken)).incoming;
        assert.ok(incoming.some((p) => p.id === reqA.id) && !incoming.some((p) => p.id === reqB.id));
        assert.equal(incoming.find((p) => p.id === reqA.id).bank.accountNumber, '123456789012', 'the payer sees the full account');
        assert.equal((await pay(B.adminToken, FR, reqA.id)).status, 404);
        assert.equal((await pay(A.managerToken, S, reqA.id)).status, 410);
        assert.equal((await pay(fx.SA, P, reqA.id)).status, 404, 'the super admin pays franchises only');
        for (const t of [kitchen.token, A.customerToken, rider.token]) assert.equal((await pay(t, FR, reqA.id)).status, 403);
    });
    test('paying needs proof: a screenshot the payer uploaded here, never a link elsewhere or someone else\'s image', async () => {
        const noProof = await fx.call('POST', `${FR}/${reqA.id}/pay`, A.adminToken, { method: 'bank_transfer', reference: 'UTRPROOF01' });
        assert.equal(noProof.status, 400);
        assert.match(noProof.body.message || noProof.body.error, /screenshot/);
        const cashNoProof = await fx.call('POST', `${FR}/${reqA.id}/pay`, A.adminToken, { method: 'cash', reference: 'RCPTPROOF1' });
        assert.match(cashNoProof.body.message || cashNoProof.body.error, /receipt/);
        for (const proofUrl of [
            'https://evil.example.com/paid.jpg',                                                    // another site
            `http://res.cloudinary.com/test/image/upload/v1/franchises/${A.franchiseId}/uploads/a.jpg`,   // not https
            `https://res.cloudinary.com/other/image/upload/v1/franchises/${A.franchiseId}/uploads/a.jpg`, // another cloud
            fx.proof(B.adminToken),                                                                  // franchise B's upload
            fx.proof(fx.SA),                                                                         // the super admin's upload
            `https://res.cloudinary.com/test/image/upload/v1/franchises/${A.franchiseId}/uploads/%2e%2e/%2e%2e/uploads/a.jpg`,
        ]) assert.equal((await pay(A.adminToken, FR, reqA.id, 'UTRPROOF02', { proofUrl })).status, 400, proofUrl);
        assert.equal(ok(await fx.call('GET', R, rider.token)).payouts.find((p) => p.id === reqA.id).status, 'pending', 'nothing was paid');
    });
    test('paying needs a method and a reference; it is paid once; a reference cannot be reused', async () => {
        assert.equal((await fx.call('POST', `${FR}/${reqA.id}/pay`, A.adminToken, { method: 'bank_transfer' })).status, 400);
        const proofUrl = fx.proof(A.adminToken);
        ok(await pay(A.adminToken, FR, reqA.id, 'UTRFRA0001', { proofUrl }));
        // the rider sees the proof next to the UTR (Payouts and the wallet history in the app)
        assert.equal(ok(await fx.call('GET', R, rider.token)).payouts.find((p) => p.id === reqA.id).payment.proofUrl, proofUrl);
        const tx = ok(await fx.call('GET', '/v1/food/delivery/wallet', rider.token)).wallet.transactions.find((t) => String(t.id) === reqA.id);
        assert.deepEqual([tx.proofUrl, tx.reference], [proofUrl, 'UTRFRA0001']);
        assert.equal((await pay(A.adminToken, FR, reqA.id, 'UTRFRA0002')).status, 409);
        assert.equal(ok(await fx.call('GET', R, rider.token)).stores.find((s) => s.storeId === A.storeId).available, 0);
        const again = await fx.partner('approved');
        await delivered(A, again.id, { riderEarning: 120 });
        const [req] = ok(await fx.call('POST', R, again.token, {}), 201).requests;
        assert.equal((await pay(A.adminToken, FR, req.id, 'UTR-FRA-0001')).status, 409, 'spaces and dashes do not make it new');
        const reused = await pay(A.adminToken, FR, req.id, 'UTRFRA0009', { proofUrl });
        assert.equal(reused.status, 400, 'one screenshot proves one payment');
        assert.match(reused.body.message || reused.body.error, /already the proof/);
    });
    test('rejecting needs a reason; the amount returns to the balance', async () => {
        assert.equal((await fx.call('POST', `${FR}/${reqB.id}/reject`, B.adminToken, { reason: 'no' })).status, 400);
        ok(await fx.call('POST', `${FR}/${reqB.id}/reject`, B.adminToken, { reason: 'Bank account name does not match' }));
        assert.equal(ok(await fx.call('GET', R, rider.token)).stores.find((s) => s.storeId === B.storeId).available, 60);
    });
    test('"not received": the rider reports, the super admin decides (one level above the franchise)', async () => {
        ok(await fx.call('POST', `${R}/${reqA.id}/not-received`, rider.token, { note: 'Checked my HDFC account, nothing came in.' }));
        const decide = (t, base) => fx.call('POST', `${base}/${reqA.id}/resolve-dispute`, t, { outcome: 'not_paid', resolution: 'Bank statement shows no transfer.' });
        assert.equal((await decide(A.adminToken, FR)).status, 404, 'the payer does not decide its own payment');
        assert.equal(ok(await decide(fx.SA, P)).payout.status, 'reversed');
        assert.equal(ok(await fx.call('GET', R, rider.token)).stores.find((s) => s.storeId === A.storeId).available, 80);
    });
});

describe('franchise payouts: the franchise revenue after the super admin\'s commission', () => {
    test('stores are no longer paid a share (410)', async () => {
        assert.equal((await fx.call('POST', `${S}/request`, A.managerToken, {})).status, 410);
        assert.equal((await fx.call('PUT', `${S}/account`, A.managerToken, BANK)).status, 410);
    });
    test('the balance is revenue minus commission of cleared orders; only the super admin pays it', async () => {
        const desk = ok(await fx.call('GET', FR, A.adminToken));
        const b = desk.balance;
        assert.ok(b.revenue > 0 && b.commission > 0);
        assert.equal(b.commission, Math.round(b.revenue * 0.1 * 100) / 100, '10% of the franchise revenue');
        assert.equal(b.earned, Math.round((b.revenue - b.commission) * 100) / 100);
        assert.equal(b.onHold, 405, 'the order delivered an hour ago');
        ok(await fx.call('PUT', `${FR}/account`, A.adminToken, { accountHolderName: 'Franchise A', upiId: 'franchisea@okhdfc' }));
        const req = ok(await fx.call('POST', `${FR}/request`, A.adminToken, {}), 201).payout;
        assert.equal(req.amount, b.available);
        assert.equal((await pay(A.adminToken, FR, req.id)).status, 404, 'a franchise cannot pay itself');
        assert.equal((await pay(fx.SA, P, req.id, 'NEFTSA0001', { method: 'upi', proofUrl: fx.proof(A.adminToken) })).status, 400, 'the super admin uploads its own proof');
        const proofUrl = fx.proof(fx.SA);
        ok(await pay(fx.SA, P, req.id, 'NEFTSA0001', { method: 'upi', proofUrl }));
        const after = ok(await fx.call('GET', FR, A.adminToken));
        assert.equal(after.balance.available, 0);
        assert.equal(after.myRequests.find((p) => p.id === req.id).payment.proofUrl, proofUrl, 'the franchise admin sees the proof');
    });
});

describe('salaries: the franchise admin pays store managers and kitchen staff, by attendance', () => {
    const last = monthsAgo(1);
    const older = monthsAgo(2);
    let mineReq; let staffReq;
    before(async () => {
        const joined = new Date(Date.now() - 120 * DAY);
        await mongoose.connection.collection('storemanagers').updateOne({ _id: oid(A.managerId) }, { $set: { joinedDate: joined, 'personalDetails.salary': 30000, 'personalDetails.salaryType': 'Monthly' } });
        await mongoose.connection.collection('storemanagers').updateOne({ _id: oid(kitchen.staffId) }, { $set: { joinedDate: joined, 'personalDetails.salary': 12000, 'personalDetails.salaryType': 'Monthly' } });
        await attendance(A, A.managerId, last, { present: 20, half: 2, leave: 2 });
        await attendance(A, kitchen.staffId, last, { present: 10 });
        await attendance(A, kitchen.staffId, older, { present: 15 });
    });
    test('the store manager sees their own month: attendance and the suggested pro-rated salary', async () => {
        const me = ok(await fx.call('GET', S, A.managerToken)).me;
        const m = me.months.find((x) => x.period === last);
        assert.deepEqual([m.sheet.present, m.sheet.halfDay, m.sheet.leave, m.sheet.paidDays, m.sheet.workingDays], [20, 2, 2, 23, daysIn(last)]);
        assert.equal(m.sheet.suggested, Math.round(30000 * 23 / daysIn(last)));
        assert.equal(m.state, 'due');
    });
    test('the manager asks for their salary (needs their own account); one request a month', async () => {
        assert.equal((await fx.call('POST', `${S}/my-salary/request`, A.managerToken, { period: last })).status, 400);
        ok(await fx.call('PUT', `${S}/my-account`, A.managerToken, BANK));
        assert.equal((await fx.call('POST', `${S}/my-salary/request`, A.managerToken, { period: monthsAgo(-1) })).status, 400, 'not a future month');
        mineReq = ok(await fx.call('POST', `${S}/my-salary/request`, A.managerToken, { period: last }), 201).payout;
        assert.deepEqual([mineReq.kind, mineReq.amount, mineReq.payer.type], ['manager_salary', Math.round(30000 * 23 / daysIn(last)), 'franchise']);
        assert.equal((await fx.call('POST', `${S}/my-salary/request`, A.managerToken, { period: last })).status, 409);
    });
    test('the manager asks for a kitchen staff member\'s salary; another store cannot', async () => {
        staffReq = ok(await fx.call('POST', `${S}/staff/${kitchen.staffId}/request`, A.managerToken, { period: last }), 201).payout;
        assert.deepEqual([staffReq.kind, staffReq.amount], ['staff_salary', Math.round(12000 * 10 / daysIn(last))]);
        assert.equal((await fx.call('POST', `${S}/staff/${kitchen.staffId}/request`, B.managerToken, { period: last })).status, 404);
        const staff = ok(await fx.call('GET', `${S}/staff`, A.managerToken)).staff.find((s) => s.staffId === kitchen.staffId);
        assert.equal(staff.info.name, kitchen.name);
        assert.equal(staff.months.find((m) => m.period === last).state, 'pending');
    });
    test('the franchise admin sees everyone of its stores with personal details and attendance for the month', async () => {
        const d = ok(await fx.call('GET', `${FR}/salaries?period=${last}`, A.adminToken));
        const mgr = d.people.find((p) => p.staffId === A.managerId);
        const cook = d.people.find((p) => p.staffId === kitchen.staffId);
        assert.deepEqual([mgr.type, cook.type], ['manager', 'staff']);
        assert.equal(mgr.months[0].state, 'pending');
        assert.equal(mgr.months[0].sheet.days.length, 24);
        assert.ok(mgr.info.phone && cook.info.storeName);
        assert.equal(ok(await fx.call('GET', `${FR}/salaries?period=${last}`, B.adminToken)).people.some((p) => p.staffId === A.managerId), false);
    });
    test('paying a salary request: a different amount needs a note; other franchises and the manager cannot', async () => {
        assert.equal((await pay(B.adminToken, FR, mineReq.id)).status, 404);
        assert.equal((await pay(A.managerToken, S, mineReq.id)).status, 410);
        assert.equal((await pay(A.adminToken, FR, mineReq.id, 'SALFR0001', { amount: 25000 })).status, 400);
        const paid = ok(await pay(A.adminToken, FR, mineReq.id, 'SALFR0002', { amount: 25000, note: 'Advance of 2000 taken in the month' })).payout;
        assert.deepEqual([paid.status, paid.amount], ['paid', 25000]);
        ok(await pay(A.adminToken, FR, staffReq.id, 'SALFR0003'));
        // the store manager sees the proof of their own salary and of their kitchen staff's
        const me = ok(await fx.call('GET', S, A.managerToken)).me;
        assert.match(me.payouts.find((p) => p.id === mineReq.id).payment.proofUrl, new RegExp(`/franchises/${A.franchiseId}/uploads/`));
        const cook = ok(await fx.call('GET', `${S}/staff`, A.managerToken)).staff.find((s) => s.staffId === kitchen.staffId);
        assert.ok(cook.payouts.find((p) => p.id === staffReq.id).payment.proofUrl);
    });
    test('the manager can report their salary not received; the super admin decides', async () => {
        ok(await fx.call('POST', `${S}/${mineReq.id}/not-received`, A.managerToken, { note: 'Nothing arrived in my HDFC account.' }));
        assert.equal((await fx.call('POST', `${FR}/${mineReq.id}/resolve-dispute`, A.adminToken, { outcome: 'paid_confirmed', resolution: 'Checked' })).status, 404);
        ok(await fx.call('POST', `${P}/${mineReq.id}/resolve-dispute`, fx.SA, { outcome: 'paid_confirmed', resolution: 'Bank statement shows the transfer.' }));
    });
    test('the franchise admin records a salary it paid without a request; a month is paid once', async () => {
        const suggested = Math.round(12000 * 15 / daysIn(older));
        const rec = (extra) => fx.call('POST', `${FR}/salaries`, A.adminToken, { staffId: kitchen.staffId, period: older, method: 'upi', reference: `SALREC${++seq}`, proofUrl: fx.proof(A.adminToken), ...extra });
        assert.equal((await rec({ amount: suggested + 500 })).status, 400, 'a different amount needs a note');
        assert.equal((await rec({ amount: suggested, proofUrl: '' })).status, 400, 'a recorded salary needs proof too');
        assert.equal((await fx.call('POST', `${FR}/salaries`, B.adminToken, { staffId: kitchen.staffId, period: older, amount: suggested, method: 'cash', reference: 'RCPT0001', proofUrl: fx.proof(B.adminToken) })).status, 404);
        const p = ok(await rec({ amount: suggested }), 201).payout;
        assert.deepEqual([p.status, p.kind], ['paid', 'staff_salary']);
        assert.equal((await rec({ amount: suggested })).status, 409);
        assert.equal((await rec({ amount: suggested, period: last })).status, 409, 'last month was already paid on request');
    });
    test('the old salary steps are retired (410); an old kitchen staff token is refused (403)', async () => {
        assert.equal((await fx.call('POST', `${S}/salaries`, A.managerToken, { staffId: kitchen.staffId, period: older, amount: 1, method: 'cash', reference: 'RCPT0002' })).status, 410);
        assert.equal((await fx.call('GET', S, kitchen.token)).status, 403);
        assert.equal((await fx.call('GET', '/v1/food/store/my-salary', A.managerToken)).status, 410);
    });
});

describe('old approval endpoints', () => {
    test('the super admin can no longer approve withdrawals outside the Payouts flow', async () => {
        assert.equal((await fx.call('PATCH', '/v1/food/admin/delivery/withdrawals/64b000000000000000000001', fx.SA, { status: 'approved' })).status, 410);
        assert.equal((await fx.call('PATCH', '/v1/food/admin/withdrawals/64b000000000000000000001', fx.SA, { status: 'approved' })).status, 410);
    });
});
