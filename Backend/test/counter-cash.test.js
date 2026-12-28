// Cash at the counter (cash flow, 2026-12-28, modules/food/cashflow): a pickup order paid in cash at the store.
//   - the store keeps the cash (order.counterCash, written when it hands the order over);
//   - the super admin's share of it (GST + platform fee + commission) comes off what the super admin owes the franchise;
//   - when the franchise owes more than it is owed, it pays the rest: Pay to company (Razorpay, amount saved on the
//     server) or a bank transfer / UPI / cash the super admin records (reference never reused);
//   - a payment started and not finished in 30 minutes is closed as Expired, and still completed if Razorpay took it.
// Also here: the old /food/admin/delivery/wallets list is gone, and a "QR at the door" order counts as a cash order.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, mongoose } from './helpers/fixture.js';

let fx; let A; let B; let pizza; let FoodOrder;
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const ok = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.body)); return res.body.data; };
const payments = () => mongoose.connection.collection('food_franchise_cash_payments');
const DAY = 86400000;
let seq = 0;

const S = '/v1/food/store/cash-flow';
const F = '/v1/food/franchise/cash-flow';
const P = '/v1/food/admin/cash-flow';
const range = '?from=2020-01-01&to=2099-12-31';

// food 400 + packaging 20 + platform fee 10 + GST 20 = 450, no delivery fee. Franchise revenue 420, 10% commission 42,
// franchise net 378. The store keeps 450, so the franchise owes the super admin 450 - 378 = 72 for it.
async function counterOrder(f, { ago = 2 * DAY } = {}) {
    const at = new Date(Date.now() - ago);
    const r = await FoodOrder.collection.insertOne({
        order_id: `CC${fx.ts}${++seq}`, orderId: `CC${fx.ts}${seq}`, userId: oid(f.customerId), storeId: oid(f.storeId), franchiseId: oid(f.franchiseId),
        orderStatus: 'delivered', isPickup: true, orderMethod: 'takeaway', deliveryState: { deliveredAt: at }, riderEarning: 0,
        payment: { method: 'cash', status: 'paid' }, customerName: 'Asha',
        pricing: { subtotal: 400, discount: 0, packagingFee: 20, deliveryFee: 0, platformFee: 10, tax: 20, commissionType: 'percent', commissionValue: 10, total: 450 },
        counterCash: { collected: 450, recordedAt: at }, items: [], createdAt: at, updatedAt: at,
    });
    return String(r.insertedId);
}
// an online order delivered by a rider: food 400 + packaging 20 + delivery 30 -> franchise net 405, nothing kept
async function onlineOrder(f, { ago = 2 * DAY } = {}) {
    const at = new Date(Date.now() - ago);
    await FoodOrder.collection.insertOne({
        order_id: `CO${fx.ts}${++seq}`, orderId: `CO${fx.ts}${seq}`, userId: oid(f.customerId), storeId: oid(f.storeId), franchiseId: oid(f.franchiseId),
        orderStatus: 'delivered', deliveryState: { deliveredAt: at }, riderEarning: 40, payment: { method: 'razorpay', status: 'paid' },
        pricing: { subtotal: 400, discount: 0, packagingFee: 20, deliveryFee: 30, platformFee: 10, tax: 20, commissionType: 'percent', commissionValue: 10, total: 480 },
        items: [], createdAt: at, updatedAt: at,
    });
}
const owed = async () => ok(await fx.call('GET', F, B.adminToken)).company.owedToCompany;
const pay = (amount) => fx.call('POST', `${F}/pay`, B.adminToken, amount === undefined ? {} : { amount });
const verify = (orderId, paymentId) => fx.call('POST', `${F}/pay/verify`, B.adminToken, { razorpayOrderId: orderId, razorpayPaymentId: paymentId, razorpaySignature: 'dev' });

before(async () => {
    fx = await createFixture(); A = fx.F.A; B = fx.F.B;
    ({ FoodOrder } = await import('../src/modules/food/orders/models/order.model.js'));
    const { Product } = await import('../src/modules/food/admin/models/product.model.js');
    pizza = await Product.create({ name: 'Margherita', categoryId: new mongoose.Types.ObjectId(), status: 'Active', sizes: [{ size: 'Regular', price: 200 }], basePrice: 200, price: 200 });
    for (let i = 0; i < 3; i++) await counterOrder(B);
});
after(async () => { await fx?.teardown(); });

describe('the store keeps the cash it takes at the counter', () => {
    test('handing a pay-at-store pickup order over records the cash; a prepaid one records nothing', async () => {
        const place = (paymentMethod) => fx.call('POST', '/v1/food/orders', A.customerToken, {
            items: [{ itemId: String(pizza._id), name: 'Margherita', price: 200, quantity: 1, size: 'Regular', kind: 'product' }], storeId: A.storeId,
            address: { label: 'Home', name: 'Asha', phone: '9812345678', street: '1 Test Street', city: 'Indore', state: 'MP' },
            customerName: 'Asha', customerPhone: '9812345678', paymentMethod, orderMethod: 'takeaway',
        });
        const cash = ok(await place('cash'), 201).order;
        await FoodOrder.updateOne({ _id: cash._id }, { $set: { orderStatus: 'ready_for_pickup' } });
        ok(await fx.call('PATCH', `/v1/store/orders/${cash._id}/pickup`, A.managerToken, {}));
        const done = await FoodOrder.findById(cash._id).lean();
        assert.equal(done.orderStatus, 'delivered');
        assert.equal(done.counterCash.collected, done.pricing.total);
        assert.ok(done.counterCash.recordedAt && done.counterCash.recordedById);
        assert.match(done.statusHistory.at(-1).note, /cash taken at the counter/);

        const online = ok(await place('razorpay'), 201).order;
        await FoodOrder.updateOne({ _id: online._id }, { $set: { orderStatus: 'ready_for_pickup', 'payment.status': 'paid' } });
        ok(await fx.call('PATCH', `/v1/store/orders/${online._id}/pickup`, A.managerToken, {}));
        assert.equal((await FoodOrder.findById(online._id).lean()).counterCash, undefined, 'prepaid: no cash at the counter');

        // the store sees what it took (no company share, no commission); a just-handed-over order is still on hold
        const s = ok(await fx.call('GET', `${S}${range}`, A.managerToken));
        assert.equal(s.counter.totals.orders, 1);
        assert.equal(s.counter.rows[0].collected, done.pricing.total);
        assert.ok(!('forCompany' in s.counter.rows[0]) && !('franchiseKeeps' in s.counter.rows[0]));
        assert.equal(ok(await fx.call('GET', F, A.adminToken)).company.owedToCompany, 0, 'counted after the 24 h hold');
    });

    test('the company\'s share comes off the franchise payout; past the payout the franchise owes it', async () => {
        const f = ok(await fx.call('GET', `${F}${range}`, B.adminToken));
        assert.deepEqual(f.counter.totals, { orders: 3, collected: 1350, franchiseKeeps: 1134, forCompany: 216 });
        assert.equal(f.counter.byStore[0].forCompany, 216);
        assert.deepEqual([f.company.owedToCompany, f.company.canPay, f.company.storeKeptCash, f.company.available], [216, true, 1350, 0]);
        const desk = ok(await fx.call('GET', '/v1/food/franchise/payouts', B.adminToken));
        assert.deepEqual([desk.balance.earned, desk.balance.storeKeptCash, desk.balance.owedToCompany], [-216, 1350, 216]);
        const rev = ok(await fx.call('GET', `/v1/food/franchise/revenue${range}`, B.adminToken));
        assert.deepEqual([rev.totals.net, rev.totals.storeKeptCash, rev.totals.due], [3 * 378, 1350, -216]);
        const pr = ok(await fx.call('GET', `/v1/food/admin/revenue${range}`, fx.SA));
        assert.equal(pr.byFranchise.find((x) => x.franchiseId === B.franchiseId).storeKeptCash, 1350);
    });
});

describe('Pay to company (franchise, Razorpay): the amount is the server\'s', () => {
    let first;
    test('at most what is owed; started Pending with the saved amount; verify completes it once', async () => {
        assert.equal((await pay(217)).status, 400);
        assert.equal((await pay(0.5)).status, 400);
        const start = ok(await pay(100), 201);
        first = start.razorpay.orderId;
        const row = await payments().findOne({ razorpayOrderId: first });
        assert.deepEqual([row.status, row.amount, row.source, String(row.franchiseId)], ['Pending', 100, 'app', B.franchiseId]);
        assert.equal(await owed(), 216, 'a started payment is not money in');
        ok(await verify(first, `payfr_${fx.ts}`));
        ok(await verify(first, `payfr_${fx.ts}`));
        assert.equal(await payments().countDocuments({ razorpayOrderId: first }), 1);
        assert.equal(await owed(), 116);
    });
    test('a payment id is never used twice; another franchise cannot verify it', async () => {
        const start = ok(await pay(10), 201);
        assert.equal((await verify(start.razorpay.orderId, `payfr_${fx.ts}`)).status, 400);
        const other = await fx.call('POST', `${F}/pay/verify`, A.adminToken, { razorpayOrderId: start.razorpay.orderId, razorpayPaymentId: 'pay_other', razorpaySignature: 'dev' });
        assert.equal(other.status, 404);
        assert.equal(await owed(), 116);
    });
    test('the webhook completes it only for the saved amount', async () => {
        const { completeFranchisePaymentFromWebhook } = await import('../src/modules/food/cashflow/services/franchiseCashPayment.service.js');
        const o = ok(await pay(50), 201).razorpay.orderId;
        assert.equal(await completeFranchisePaymentFromWebhook(o, 'payfr_hook_bad', 4999), true);
        assert.equal((await payments().findOne({ razorpayOrderId: o })).status, 'Pending', 'a different amount is left for a check');
        assert.equal(await completeFranchisePaymentFromWebhook(o, 'payfr_hook', 5000), true);
        assert.equal((await payments().findOne({ razorpayOrderId: o })).status, 'Completed');
        assert.equal(await completeFranchisePaymentFromWebhook('order_not_ours', 'pay_x', 100), false);
        assert.equal(await owed(), 66);
    });
    test('a payment not finished in 30 minutes is closed as Expired, and completed if Razorpay still took it', async () => {
        const o = ok(await pay(66), 201).razorpay.orderId;
        await payments().updateOne({ razorpayOrderId: o }, { $set: { createdAt: new Date(Date.now() - 31 * 60 * 1000) } });
        const f = ok(await fx.call('GET', F, B.adminToken));
        assert.equal((await payments().findOne({ razorpayOrderId: o })).status, 'Expired');
        assert.ok(!f.company.payments.some((p) => p.status === 'Expired'), 'not listed as waiting');
        assert.equal(f.company.owedToCompany, 66);
        ok(await verify(o, 'payfr_late'));
        assert.equal((await payments().findOne({ razorpayOrderId: o })).status, 'Completed');
        assert.equal(await owed(), 0);
        assert.equal((await pay(1)).status, 400, 'nothing owed: nothing to pay');
    });
});

describe('payments at the office (super admin) and the super admin view', () => {
    test('recorded with a UTR that is never reused, at most what is owed', async () => {
        await counterOrder(B);   // owes 72 again
        assert.equal(await owed(), 72);
        const rec = (body) => fx.call('POST', `${P}/franchises/${B.franchiseId}/receipts`, fx.SA, body);
        ok(await rec({ amount: 30, method: 'bank_transfer', reference: `UTRFR${fx.ts}1` }), 201);
        assert.equal((await rec({ amount: 42, method: 'upi', reference: `utrfr${fx.ts}1` })).status, 400, 'same reference');
        assert.equal((await rec({ amount: 43, method: 'upi', reference: `UTRFR${fx.ts}2` })).status, 400, 'more than owed');
        assert.equal((await rec({ amount: 42, method: 'cheque', reference: `UTRFR${fx.ts}2` })).status, 400, 'unknown method');
        ok(await rec({ amount: 42, method: 'upi', reference: `UTRFR${fx.ts}2`, note: 'Paid at the office' }), 201);
        assert.equal(await owed(), 0);
        const desk = ok(await fx.call('GET', '/v1/food/franchise/payouts', B.adminToken));
        assert.equal(desk.balance.earned, 0, 'what it paid evens out what it kept');
    });
    test('super admin: what each franchise owes, its counter cash and its payments', async () => {
        await counterOrder(B);   // owes 72
        const d = ok(await fx.call('GET', `${P}${range}`, fx.SA));
        const b = d.franchises.find((f) => f.franchiseId === B.franchiseId);
        assert.deepEqual([b.owedToCompany, b.counterOrders, b.counterCollected, b.counterForCompany, b.paidToCompany], [72, 5, 2250, 360, 288]);
        assert.equal(d.outstanding.franchisesOwe, 72);
        assert.equal(d.franchisePayments.filter((p) => p.franchiseId === B.franchiseId).length, 5);
        assert.ok(d.franchisePayments.some((p) => p.source === 'office' && p.by && p.note === 'Paid at the office'));
        assert.equal(d.counter.rows.filter((r) => r.franchiseName).length, d.counter.rows.length);
    });
    test('netting: an online order the super admin owes the franchise covers the counter cash first', async () => {
        await onlineOrder(B);
        const c = ok(await fx.call('GET', F, B.adminToken)).company;
        assert.deepEqual([c.owedToCompany, c.available, c.canPay], [0, 405 - 72, false]);
    });
    test('roles: only the franchise admin pays, only the super admin records', async () => {
        assert.equal((await fx.call('POST', `${F}/pay`, B.managerToken, { amount: 1 })).status, 403);
        assert.equal((await fx.call('POST', `${P}/franchises/${B.franchiseId}/receipts`, B.adminToken, { amount: 1, method: 'upi', reference: 'UTRX12345' })).status, 403);
        assert.equal((await fx.call('POST', `${P}/franchises/${new mongoose.Types.ObjectId()}/receipts`, fx.SA, { amount: 1, method: 'upi', reference: 'UTRX12345' })).status, 404);
    });
});

describe('the rest of the cash flow follow-ups', () => {
    test('a rider payment not finished in 30 minutes is Expired, hidden from the rider and still completed later', async () => {
        const rider = await fx.partner('approved');
        const o = ok(await fx.call('POST', '/v1/food/delivery/wallet/deposit/order', rider.token, { amount: 100, purpose: 'wallet_recharge' }), 201).razorpay.orderId;
        const dep = () => mongoose.connection.collection('food_delivery_cash_deposits').findOne({ razorpayOrderId: o });
        await mongoose.connection.collection('food_delivery_cash_deposits').updateOne({ razorpayOrderId: o }, { $set: { createdAt: new Date(Date.now() - 31 * 60 * 1000) } });
        const view = ok(await fx.call('GET', '/v1/food/delivery/cash-flow', rider.token));
        assert.equal((await dep()).status, 'Expired');
        assert.equal(view.payments.length, 0);
        const drawer = ok(await fx.call('GET', `/v1/food/admin/delivery/${rider.id}`, fx.SA));
        const row = drawer.delivery.walletDeposits.find((x) => x.amount === 100);
        assert.equal(row?.status, 'Expired');
        ok(await fx.call('POST', '/v1/food/delivery/wallet/deposit/verify', rider.token, { razorpay_order_id: o, razorpay_payment_id: `pay_late_${fx.ts}`, razorpay_signature: 'dev' }));
        assert.equal((await dep()).status, 'Completed');
        assert.equal(ok(await fx.call('GET', '/v1/food/delivery/cash-flow', rider.token)).wallet.balance, 100);
    });
    test('a "QR at the door" order may still be paid in cash, so it needs the wallet like a cash order', async () => {
        const { isCashOrder, CARRYING_CASH } = await import('../src/modules/food/cashflow/services/cashLedger.service.js');
        assert.equal(isCashOrder({ payment: { method: 'razorpay_qr' } }), true);
        assert.equal(isCashOrder({ payment: { method: 'razorpay' } }), false);
        assert.equal(isCashOrder({ payment: { method: 'wallet' } }), false);
        assert.deepEqual(CARRYING_CASH['payment.method'], { $in: ['cash', 'razorpay_qr'] });
    });
    test('the old delivery wallets list is gone', async () => {
        assert.notEqual((await fx.call('GET', '/v1/food/admin/delivery/wallets', fx.SA)).status, 200);
    });
});
