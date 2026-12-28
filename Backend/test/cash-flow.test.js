// Cash flow (client decision 2026-12-26, modules/food/cashflow, prepaid model "A"):
//   - on a cash order the rider keeps their own pay out of the cash and owes the super admin the rest;
//   - the rider pays it ("Pay to company", Razorpay on the super admin's keys) or hands it over at the office (recorded
//     by the super admin); payments clear the oldest cash orders first;
//   - the rider's pay on a cash order is not paid again by the franchise, and the franchise's payout is reduced by it;
//   - a cash order is taken only when the wallet covers it, counting the cash orders being carried;
//   - each panel sees its own slice: rider, store, franchise (dues on its own orders only), super admin (everything).
// Store A and B are in different franchises; one rider delivers for both.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, mongoose } from './helpers/fixture.js';

let fx; let A; let B; let rider; let pizza;
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const ok = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.body)); return res.body.data; };
const deposits = () => mongoose.connection.collection('food_delivery_cash_deposits');
const DAY = 86400000;
let seq = 0;

// food 400 + packaging 20 + delivery 30 + platform fee 10 + GST 20 = 480. Franchise revenue 450, 10% commission 45,
// franchise net 405. Rider pay 40: kept out of the cash, so the rider owes 440 and the franchise is due 365.
async function cashDelivered(f, riderId, { riderEarning = 40, ago = 2 * DAY, legacy = false } = {}) {
    const at = new Date(Date.now() - ago);
    const total = 480;
    const doc = {
        order_id: `CF${fx.ts}${++seq}`, orderId: `CF${fx.ts}${seq}`, userId: oid(f.customerId), storeId: oid(f.storeId), franchiseId: oid(f.franchiseId),
        orderStatus: 'delivered', dispatch: { status: 'accepted', deliveryPartnerId: oid(riderId) }, deliveryState: { deliveredAt: at }, riderEarning,
        payment: { method: 'cash', status: 'paid' },
        pricing: { subtotal: 400, discount: 0, packagingFee: 20, deliveryFee: 30, platformFee: 10, tax: 20, commissionType: 'percent', commissionValue: 10, total },
        items: [], createdAt: at, updatedAt: at,
    };
    if (!legacy) doc.cashSettlement = { version: 2, collected: total, riderKept: riderEarning, payable: total - riderEarning, recordedAt: at };
    const r = await fx.models.FoodOrder.collection.insertOne(doc);
    return String(r.insertedId);
}

const W = '/v1/food/delivery/cash-flow';
const S = '/v1/food/store/cash-flow';
const F = '/v1/food/franchise/cash-flow';
const P = '/v1/food/admin/cash-flow';
const range = '?from=2020-01-01&to=2099-12-31';

before(async () => {
    fx = await createFixture(); A = fx.F.A; B = fx.F.B;
    rider = await fx.partner('approved', { franchiseId: oid(A.franchiseId) });
    const { Product } = await import('../src/modules/food/admin/models/product.model.js');
    pizza = await Product.create({ name: 'Margherita', categoryId: new mongoose.Types.ObjectId(), status: 'Active', sizes: [{ size: 'Regular', price: 200 }], price: 200 });
    await deposits().insertOne({ deliveryPartnerId: oid(rider.id), amount: 2000, purpose: 'wallet_recharge', status: 'Completed', paymentMethod: 'razorpay', razorpayOrderId: 'o_seed', ledgerVersion: 2, createdAt: new Date(Date.now() - 5 * DAY), updatedAt: new Date() });
    await cashDelivered(A, rider.id, { ago: 3 * DAY });   // oldest
    await cashDelivered(A, rider.id, { ago: 2 * DAY });
    await cashDelivered(B, rider.id, { ago: 1.5 * DAY });  // the same rider, franchise B
});
after(async () => { await fx?.teardown(); });

describe('the rider keeps their pay; the rest is owed to the super admin', () => {
    test('rider view: wallet, dues, each cash order and the Pay amount', async () => {
        const d = ok(await fx.call('GET', W, rider.token));
        assert.deepEqual([d.wallet.dues, d.wallet.keptFromCash, d.wallet.cashCollected], [1320, 120, 1440]);
        assert.equal(d.wallet.balance, 2000 - 1320);
        assert.equal(d.wallet.deposit, 2000, 'deposit = balance + dues');
        assert.deepEqual([d.pay.dues, d.pay.canPay], [1320, true]);
        assert.equal(d.orders.length, 3);
        assert.ok(d.orders.every((o) => o.collected === 480 && o.riderKept === 40 && o.payable === 440 && o.status === 'pending'));
    });
    test('the franchise does not pay the rider again for cash orders, and its payout is cut by the pay the rider kept', async () => {
        const desk = ok(await fx.call('GET', '/v1/food/delivery/payouts', rider.token));
        const at = (f) => desk.stores.find((s) => s.storeId === f.storeId);
        assert.deepEqual([at(A).available, at(A).keptFromCash, at(B).available], [0, 80, 0]);
        const fdesk = ok(await fx.call('GET', '/v1/food/franchise/payouts', A.adminToken));
        assert.deepEqual([fdesk.balance.earned, fdesk.balance.riderKeptCash], [2 * (405 - 40), 80]);
        const rev = ok(await fx.call('GET', `/v1/food/admin/revenue${range}`, fx.SA));
        assert.deepEqual([rev.totals.franchiseNet, rev.totals.riderKeptCash, rev.totals.franchiseDue], [3 * 405, 120, 3 * 365]);
        assert.equal(rev.cashWithRiders.dues, 1320);
        const frev = ok(await fx.call('GET', `/v1/food/franchise/revenue${range}`, A.adminToken));
        assert.deepEqual([frev.totals.net, frev.totals.riderKeptCash, frev.totals.due], [810, 80, 730]);
    });
});

describe('Pay to company (Razorpay): the amount is the server\'s, never the app\'s', () => {
    let rzOrder;
    test('the payment is started for at most the dues, saved Pending with its amount', async () => {
        assert.equal((await fx.call('POST', '/v1/food/delivery/wallet/deposit/order', rider.token, { amount: 1321 })).status, 400);
        const start = ok(await fx.call('POST', '/v1/food/delivery/wallet/deposit/order', rider.token, { amount: 500 }), 201);
        rzOrder = start.razorpay.orderId;
        assert.equal(start.purpose, 'cod_settlement');
        const row = await deposits().findOne({ razorpayOrderId: rzOrder });
        assert.deepEqual([row.status, row.amount, row.ledgerVersion], ['Pending', 500, 2]);
        // a payment started and never finished is not money in
        assert.equal(ok(await fx.call('GET', W, rider.token)).wallet.dues, 1320);
    });
    test('verify credits the saved amount even when the app sends another; a second verify changes nothing', async () => {
        const body = { razorpay_order_id: rzOrder, razorpay_payment_id: `pay_${fx.ts}`, razorpay_signature: 'dev', amount: 500000, purpose: 'wallet_recharge' };
        ok(await fx.call('POST', '/v1/food/delivery/wallet/deposit/verify', rider.token, body));
        ok(await fx.call('POST', '/v1/food/delivery/wallet/deposit/verify', rider.token, body));
        const rows = await deposits().find({ razorpayOrderId: rzOrder }).toArray();
        assert.equal(rows.length, 1);
        assert.deepEqual([rows[0].status, rows[0].amount, rows[0].purpose], ['Completed', 500, 'cod_settlement']);
        const d = ok(await fx.call('GET', W, rider.token));
        assert.equal(d.wallet.dues, 820);
        // the oldest order is paid, the next one part paid (60 of 440)
        const oldestFirst = d.orders.slice().reverse();
        assert.deepEqual(oldestFirst.map((o) => o.status), ['paid', 'part_paid', 'pending']);
        assert.equal(oldestFirst[1].paid, 60);
    });
    test('the same Razorpay payment cannot be used for another payment', async () => {
        const start = ok(await fx.call('POST', '/v1/food/delivery/wallet/deposit/order', rider.token, { amount: 100 }), 201);
        const res = await fx.call('POST', '/v1/food/delivery/wallet/deposit/verify', rider.token, { razorpay_order_id: start.razorpay.orderId, razorpay_payment_id: `pay_${fx.ts}`, razorpay_signature: 'dev' });
        assert.equal(res.status, 400);
    });
    test('the webhook completes a payment the app never verified, only for the amount that was saved', async () => {
        const { completeDepositFromWebhook } = await import('../src/modules/food/delivery/services/deliveryFinance.service.js');
        const a = ok(await fx.call('POST', '/v1/food/delivery/wallet/deposit/order', rider.token, { amount: 200 }), 201).razorpay.orderId;
        const b = ok(await fx.call('POST', '/v1/food/delivery/wallet/deposit/order', rider.token, { amount: 20 }), 201).razorpay.orderId;
        assert.equal(await completeDepositFromWebhook(a, 'pay_hook_a', 20000), true);
        assert.equal(await completeDepositFromWebhook(b, 'pay_hook_b', 999), true);
        assert.equal((await deposits().findOne({ razorpayOrderId: a })).status, 'Completed');
        assert.equal((await deposits().findOne({ razorpayOrderId: b })).status, 'Pending', 'a different amount is left for a check');
        assert.equal(await completeDepositFromWebhook('order_not_ours', 'pay_x', 100), false);
        assert.equal(ok(await fx.call('GET', W, rider.token)).wallet.dues, 620);
    });
});

describe('each panel sees its own slice', () => {
    test('store manager: its own store\'s cash orders with the rider, no wallet figures', async () => {
        const d = ok(await fx.call('GET', `${S}${range}`, A.managerToken));
        assert.equal(d.rows.length, 2);
        assert.deepEqual([d.totals.collected, d.totals.riderKept, d.totals.payable], [960, 80, 880]);
        assert.equal(d.totals.paid + d.totals.pending, 880);
        assert.equal(d.byRider[0].rider.name, 'Test Rider');
        assert.ok(!JSON.stringify(d).includes('"balance"') && !JSON.stringify(d).includes('"deposit"'), 'no rider wallet');
        const dB = ok(await fx.call('GET', `${S}${range}`, B.managerToken));
        assert.equal(dB.rows.length, 1, 'store B sees only its own order');
        // ₹700 paid so far clears the oldest order (440) and 260 of the next (FIFO)
        const pending = ok(await fx.call('GET', `${S}${range}&status=pending`, A.managerToken)).rows;
        assert.deepEqual(pending.map((r) => [r.status, r.paid, r.pending]), [['part_paid', 260, 180]]);
        assert.equal(ok(await fx.call('GET', `${S}${range}&status=paid`, A.managerToken)).rows.length, 1);
    });
    test('franchise admin: its stores, the rider\'s dues on its own orders only, masked phone, the payout effect', async () => {
        const dA = ok(await fx.call('GET', `${F}${range}`, A.adminToken));
        assert.equal(dA.byRider.length, 1);
        assert.equal(dA.byRider[0].pending, 180);
        assert.match(dA.byRider[0].rider.phone, /\*/);
        assert.equal(dA.payoutEffect.riderKeptCash, 80);
        const dB = ok(await fx.call('GET', `${F}${range}`, B.adminToken));
        assert.deepEqual([dB.byRider[0].pending, dB.totals.orders], [440, 1], 'B sees what the rider owes on B\'s order, not the total dues');
        assert.equal(ok(await fx.call('GET', W, rider.token)).wallet.dues, 620, 'the rider\'s total dues: 180 (A) + 440 (B)');
    });
    test('super admin: every rider\'s wallet, dues and the oldest unpaid order; payments; by franchise', async () => {
        const d = ok(await fx.call('GET', `${P}${range}`, fx.SA));
        const r = d.riders.find((x) => x.riderId === rider.id);
        assert.equal(r.dues, 620);
        assert.ok(r.oldestPendingAt);
        assert.equal(d.outstanding.dues, 620);
        assert.ok(d.payments.some((p) => p.amount === 500 && p.purpose === 'cod_settlement'));
        assert.equal(d.byFranchise.length, 2);
    });
    test('roles: nobody sees another panel\'s page', async () => {
        for (const [path, tokens] of [[S, [A.adminToken, fx.SA, rider.token, A.customerToken]], [F, [A.managerToken, fx.SA, rider.token]], [P, [A.adminToken, A.managerToken, rider.token]], [W, [A.managerToken, A.customerToken]]]) {
            for (const t of tokens) assert.equal((await fx.call('GET', path, t)).status, 403, path);
        }
    });
});

describe('cash handed over at the office (super admin)', () => {
    const rec = (body, token = fx.SA) => fx.call('POST', `${P}/riders/${rider.id}/receipts`, token, body);
    test('recorded with a receipt number; at most the dues; the number is never reused', async () => {
        assert.equal((await rec({ amount: 621, method: 'cash', reference: 'RCPT-1001' })).status, 400, 'more than the dues');
        assert.equal((await rec({ amount: 100, method: 'cheque', reference: 'RCPT-1001' })).status, 400);
        const d = ok(await rec({ amount: 620, method: 'cash', reference: 'RCPT-1001', note: 'Counted at the Indore office' }), 201);
        assert.deepEqual([d.wallet.dues, d.receipt.reference], [0, 'RCPT-1001']);
        assert.equal((await rec({ amount: 100, method: 'cash', reference: 'rcpt-1001', purpose: 'wallet_recharge' })).status, 400, 'reused (any case)');
        assert.equal((await rec({ amount: 1, method: 'cash', reference: 'RCPT-1002' })).status, 400, 'nothing owed now');
        ok(await rec({ amount: 300, method: 'upi', reference: 'UTR123456789', purpose: 'wallet_recharge' }), 201);
        const payments = ok(await fx.call('GET', W, rider.token)).payments;
        assert.ok(payments.some((p) => p.source === 'office' && p.reference === 'RCPT-1001'));
        for (const t of [A.adminToken, A.managerToken, rider.token]) assert.equal((await rec({ amount: 1, method: 'cash', reference: 'RCPT-9' }, t)).status, 403);
    });
});

describe('prepaid: the wallet must cover every cash order being carried', () => {
    const placeReady = async (f) => {
        const res = await fx.call('POST', '/v1/food/orders', f.customerToken, {
            items: [{ itemId: String(pizza._id), name: 'Margherita', price: 200, quantity: 1, size: 'Regular', kind: 'product' }],
            address: { street: '1 Test Street', city: 'Indore', state: 'MP' }, storeId: f.storeId, paymentMethod: 'cash',
        });
        assert.equal(res.status, 201, JSON.stringify(res.body));
        const id = String(res.body.data.order._id);
        ok(await fx.call('PATCH', `/v1/food/store/orders/${id}/accept`, f.managerToken, { estimatedPreparationTime: 15 }));
        await fx.runKitchen(id, f === A ? 'A' : 'B');
        return id;
    };
    test('enough for one cash order, not two: the second is refused while the first is carried', async () => {
        const r = await fx.partner('approved', { franchiseId: oid(A.franchiseId) });
        const first = await placeReady(A);
        const second = await placeReady(A);
        const payable = (await fx.models.FoodOrder.findById(first).lean()).pricing.total - ((await fx.models.FoodOrder.findById(first).lean()).riderEarning || 0);
        await deposits().insertOne({ deliveryPartnerId: oid(r.id), amount: payable + 1, purpose: 'wallet_recharge', status: 'Completed', paymentMethod: 'razorpay', razorpayOrderId: `o_${fx.ts}_two`, ledgerVersion: 2, createdAt: new Date(), updatedAt: new Date() });
        for (const id of [first, second]) await fx.models.FoodOrder.updateOne({ _id: id }, { $set: { 'dispatch.status': 'assigned', 'dispatch.deliveryPartnerId': oid(r.id), 'dispatch.manual': true } });
        ok(await fx.call('PATCH', `/v1/food/delivery/orders/${first}/accept`, r.token, {}));
        const res = await fx.call('PATCH', `/v1/food/delivery/orders/${second}/accept`, r.token, {});
        assert.equal(res.status, 400);
        assert.equal(res.body.code, 'WALLET_RECHARGE_REQUIRED');
        assert.equal(res.body.data.carrying, payable);
        // the store sees the cash being carried now
        const d = ok(await fx.call('GET', S, A.managerToken));
        assert.ok(d.carrying.list.some((o) => o.id === first));
    });
});
