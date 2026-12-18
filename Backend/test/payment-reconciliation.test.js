// Developer > Payment Reconciliation: finds orders, finance records, refunds and wallets that disagree, repairs the safe
// cases one order at a time (never paying anyone twice), keeps a report, and is for the super admin only.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, mongoose } from './helpers/fixture.js';

const P = '/v1/food/admin/payments/reconciliation';
let fx; let A; let pizza; let credit; let FoodOrder; let FoodTransaction; let WalletAccount;
const ok = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.body)); return res.body.data; };
const place = () => fx.call('POST', '/v1/food/orders', A.customerToken, {
    items: [{ itemId: String(pizza._id), name: 'Margherita', price: 200, quantity: 1, size: 'Regular', kind: 'product' }],
    storeId: A.storeId, address: { label: 'Home', name: 'Asha', phone: '9812345678', street: '1 Test Street', city: 'Indore', state: 'MP' },
    customerName: 'Asha', customerPhone: '9812345678', paymentMethod: 'wallet',
});
const issuesFor = async (orderId) => ok(await fx.call('GET', `${P}/orders`, fx.SA)).issues.filter((i) => i.orderId === String(orderId));
const balance = async () => ok(await fx.call('GET', '/v1/food/user/wallet/me', A.customerToken)).wallet.balance;

before(async () => {
    fx = await createFixture(); A = fx.F.A;
    const { Product } = await import('../src/modules/food/admin/models/product.model.js');
    pizza = await Product.create({ name: 'Margherita', categoryId: new mongoose.Types.ObjectId(), status: 'Active', sizes: [{ size: 'Regular', price: 200 }], basePrice: 200, price: 200 });
    ({ creditWallet: credit } = await import('../src/modules/food/user/services/walletLedger.service.js'));
    ({ FoodOrder } = await import('../src/modules/food/orders/models/order.model.js'));
    ({ FoodTransaction } = await import('../src/modules/food/orders/models/foodTransaction.model.js'));
    ({ WalletAccount } = await import('../src/modules/food/user/models/walletAccount.model.js'));
    await credit({ userId: A.customerId, amountPaise: 300000, reason: 'TOPUP', idempotencyKey: 'rec:seed', description: 'Seed' });
});
after(async () => { await fx?.teardown(); });

describe('who can open it', () => {
    test('super admin only', async () => {
        for (const [method, url] of [['GET', P], ['GET', `${P}/orders`], ['POST', `${P}/run`], ['GET', `${P}/reports`], ['GET', `${P}/report/latest`], ['POST', `${P}/orders/${new mongoose.Types.ObjectId()}/repair`]]) {
            assert.equal((await fx.call(method, url, A.adminToken, {})).status, 403, `${method} ${url} franchise admin`);
            assert.equal((await fx.call(method, url, A.managerToken, {})).status, 403, `${method} ${url} store manager`);
            assert.equal((await fx.call(method, url, A.customerToken, {})).status, 403, `${method} ${url} customer`);
            assert.equal((await fx.call(method, url, null, {})).status, 401, `${method} ${url} anonymous`);
        }
    });
});

describe('finding and repairing problems', () => {
    let good; let mismatch; let cancelled; let lost;

    before(async () => {
        good = ok(await place(), 201).order;
        mismatch = ok(await place(), 201).order;
        cancelled = ok(await place(), 201).order;
        lost = ok(await place(), 201).order;
    });

    test('orders that agree with their finance record are clean', async () => {
        assert.deepEqual(await issuesFor(good._id), []);
        const wallets = ok(await fx.call('GET', P, fx.SA));
        assert.equal(wallets.mismatched, 0);
    });

    test('order paid, finance record not: found as critical, repaired by one click, repair is harmless twice', async () => {
        await FoodTransaction.updateOne({ orderId: mismatch._id }, { $set: { status: 'pending' } });
        const found = await issuesFor(mismatch._id);
        assert.equal(found.length, 1);
        assert.equal(found[0].type, 'order_transaction_status_mismatch');
        assert.equal(found[0].severity, 'critical');
        assert.equal(found[0].repairable, 'resync');

        const fixed = ok(await fx.call('POST', `${P}/orders/${mismatch._id}/repair`, fx.SA, {}));
        assert.ok(fixed.actions.some((a) => a.action === 'resync' && a.applied));
        assert.equal((await FoodTransaction.findOne({ orderId: mismatch._id }).lean()).status, 'captured');
        assert.deepEqual(await issuesFor(mismatch._id), []);

        const again = ok(await fx.call('POST', `${P}/orders/${mismatch._id}/repair`, fx.SA, {}));
        assert.ok(again.actions.every((a) => !a.applied), JSON.stringify(again));
    });

    test('paid order cancelled without a refund: found, refunded to the wallet exactly once', async () => {
        const total = cancelled.pricing.total;
        const before = await balance();
        await FoodOrder.updateOne({ _id: cancelled._id }, { $set: { orderStatus: 'cancelled_by_user' } });
        const found = await issuesFor(cancelled._id);
        assert.ok(found.some((i) => i.type === 'captured_payment_on_cancelled_order' && i.severity === 'critical'), JSON.stringify(found));

        const first = ok(await fx.call('POST', `${P}/orders/${cancelled._id}/repair`, fx.SA, {}));
        assert.ok(first.actions.some((a) => a.action === 'refund_wallet' && a.applied), JSON.stringify(first));
        assert.equal(await balance(), before + total);
        assert.deepEqual(await issuesFor(cancelled._id), []);

        ok(await fx.call('POST', `${P}/orders/${cancelled._id}/repair`, fx.SA, {}));
        assert.equal(await balance(), before + total, 'a second repair never refunds again');
        assert.equal(ok(await fx.call('GET', P, fx.SA)).mismatched, 0, 'the wallet still matches its ledger');
    });

    test('paid order with no finance record: reported as critical, never invented by a repair', async () => {
        await FoodTransaction.deleteOne({ orderId: lost._id });
        const found = await issuesFor(lost._id);
        assert.equal(found[0]?.type, 'paid_order_without_transaction');
        assert.equal(found[0].severity, 'critical');
        const res = ok(await fx.call('POST', `${P}/orders/${lost._id}/repair`, fx.SA, {}));
        assert.ok(res.actions.every((a) => !a.applied));
        assert.equal(await FoodTransaction.countDocuments({ orderId: lost._id }), 0);
    });

    test('a wallet that does not match its ledger is reported', async () => {
        await WalletAccount.updateOne({ userId: A.customerId }, { $inc: { availableBalancePaise: 500 } });
        const wallets = ok(await fx.call('GET', P, fx.SA));
        assert.equal(wallets.mismatched, 1);
        assert.equal(wallets.mismatches[0].delta, 5);
        await WalletAccount.updateOne({ userId: A.customerId }, { $inc: { availableBalancePaise: -500 } });
        assert.equal(ok(await fx.call('GET', P, fx.SA)).mismatched, 0);
    });

    test('the Razorpay check does not break when Razorpay is not set up', async () => {
        const res = ok(await fx.call('GET', `${P}/orders?checkGateway=true`, fx.SA));
        assert.ok(Array.isArray(res.issues));
    });

    test('a repair on a bad or unknown order id is refused or does nothing', async () => {
        assert.equal((await fx.call('POST', `${P}/orders/not-an-id/repair`, fx.SA, {})).status, 400);
        const none = ok(await fx.call('POST', `${P}/orders/${new mongoose.Types.ObjectId()}/repair`, fx.SA, {}));
        assert.equal(none.actions[0].reason, 'order_not_found');
    });
});

describe('the run and its report', () => {
    test('a manual run saves a report with what it found; the hourly one skips payments still in flight', async () => {
        const run = ok(await fx.call('POST', `${P}/run`, fx.SA, {}));
        assert.equal(run.kind, 'manual');
        assert.equal(run.ok, true);
        assert.equal(run.remainingCritical, 0, 'payments from the last 5 minutes are left alone');

        // age the broken order so the run counts it
        await FoodTransaction.collection.updateMany({}, { $set: { updatedAt: new Date(Date.now() - 3600 * 1000) } });
        const { FoodOrder: Orders } = await import('../src/modules/food/orders/models/order.model.js');
        await Orders.collection.updateMany({}, { $set: { updatedAt: new Date(Date.now() - 3600 * 1000) } });
        const run2 = ok(await fx.call('POST', `${P}/run`, fx.SA, {}));
        assert.equal(run2.remainingCritical, 1, JSON.stringify(run2.remaining));
        assert.equal(run2.remaining[0].type, 'paid_order_without_transaction');

        const latest = ok(await fx.call('GET', `${P}/report/latest?kind=manual`, fx.SA));
        assert.equal(String(latest._id), String(run2._id));
        const list = ok(await fx.call('GET', `${P}/reports?limit=25`, fx.SA));
        assert.equal(list.length, 2);
        assert.equal(list[0].remaining, undefined, 'the list stays small: details come with the latest report');
        assert.equal(ok(await fx.call('GET', `${P}/report/latest?kind=full`, fx.SA)), null);
    });
});
