// Customer refund requests (user app: order details > Request a refund, Profile > My refunds).
//   - the customer asks on their own paid order once it is delivered or cancelled, with a reason, up to what is left;
//   - one open request per order; the super admin's refund window (Settings > Order Settings) applies;
//   - GET /food/user/refunds/order/:orderId tells the screen whether it can ask now, why not, and how much;
//   - another customer's order is 404; staff roles are refused;
//   - nothing moves until the super admin approves on the Refunds page: approval credits the wallet.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, mongoose } from './helpers/fixture.js';

let fx; let A; let B; let FoodOrder; let FoodBusinessSettings; let clearBusinessInfoCache;
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const ok = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.body)); return res.body.data; };
const HOUR = 3600000;
let seq = 0;

const U = '/v1/food/user/refunds';

async function order(f, { status = 'delivered', method = 'razorpay', paid = 'paid', ago = 2 * HOUR, total = 450 } = {}) {
    const at = new Date(Date.now() - ago);
    const r = await FoodOrder.collection.insertOne({
        order_id: `RF${fx.ts}${++seq}`, orderId: `RF${fx.ts}${seq}`, userId: oid(f.customerId), storeId: oid(f.storeId), franchiseId: oid(f.franchiseId),
        orderStatus: status, deliveryState: { deliveredAt: at }, payment: { method, status: paid },
        pricing: { subtotal: total - 50, packagingFee: 20, platformFee: 10, tax: 20, total }, items: [], createdAt: at, updatedAt: at,
    });
    return String(r.insertedId);
}
const info = async (orderId, token = A.customerToken) => ok(await fx.call('GET', `${U}/order/${orderId}`, token));
const ask = (body, token = A.customerToken) => fx.call('POST', U, token, body);
const setWindow = async (hours) => {
    await FoodBusinessSettings.updateOne({}, { $set: { 'platform.refundWindowHours': hours } }, { upsert: true });
    clearBusinessInfoCache();
};

before(async () => {
    fx = await createFixture(); A = fx.F.A; B = fx.F.B;
    ({ FoodOrder } = await import('../src/modules/food/orders/models/order.model.js'));
    ({ FoodBusinessSettings } = await import('../src/modules/food/admin/models/businessSettings.model.js'));
    ({ clearBusinessInfoCache } = await import('../src/modules/food/admin/services/businessSettings.service.js'));
});
after(async () => { await fx?.teardown(); });

describe('what the order details screen is told', () => {
    test('a delivered, paid order can be refunded up to its total; online orders can go back to the card', async () => {
        const id = await order(A);
        const d = await info(id);
        assert.equal(d.canRequest, true);
        assert.equal(d.maxAmount, 450);
        assert.deepEqual(d.destinations, ['wallet', 'source']);
        assert.deepEqual(d.refunds, []);
        const cash = await info(await order(A, { method: 'cash' }));
        assert.deepEqual(cash.destinations, ['wallet'], 'cash is refunded to the wallet only');
    });
    test('an order still on its way, or never paid, says why it cannot be refunded', async () => {
        const live = await info(await order(A, { status: 'preparing' }));
        assert.equal(live.canRequest, false);
        assert.match(live.reason, /delivered or cancelled/);
        const unpaid = await info(await order(A, { status: 'cancelled_by_user', method: 'cash', paid: 'cod_pending' }));
        assert.equal(unpaid.canRequest, false);
        assert.match(unpaid.reason, /nothing to refund/);
    });
    test("another customer's order is 404, and the order id is matched by order number too", async () => {
        const id = await order(A);
        assert.equal((await fx.call('GET', `${U}/order/${id}`, B.customerToken)).status, 404);
        const row = await FoodOrder.findById(id).select('order_id').lean();
        assert.equal((await info(row.order_id)).orderId, id);
    });
    test('staff roles cannot use the customer refund routes', async () => {
        const id = await order(A);
        for (const token of [A.managerToken, A.adminToken, fx.SA]) {
            assert.equal((await fx.call('GET', `${U}/order/${id}`, token)).status, 403);
            assert.equal((await fx.call('POST', U, token, { orderId: id, reason: 'cold pizza' })).status, 403);
        }
    });
});

describe('asking for a refund', () => {
    test('needs a reason, and is capped at what is left', async () => {
        const id = await order(A);
        assert.equal((await ask({ orderId: id })).status, 400);
        const over = await ask({ orderId: id, reason: 'Pizza was cold', amount: 451 });
        assert.equal(over.status, 400);
        assert.match(over.body.error, /cannot exceed ₹450/);
    });
    test('creates one pending wallet refund; a second request on the same order is refused', async () => {
        const id = await order(A);
        const r = ok(await ask({ orderId: id, reason: 'Wrong pizza delivered', amount: 120 }), 201).refund;
        assert.equal(r.status, 'pending');
        assert.equal(r.amount, 120);
        assert.equal(r.destination, 'wallet');
        assert.equal(r.requestedBy, 'USER');
        const again = await ask({ orderId: id, reason: 'again' });
        assert.equal(again.status, 400);
        assert.match(again.body.error, /already in progress/);
        const d = await info(id);
        assert.equal(d.canRequest, false);
        assert.equal(d.refunds.length, 1);
        assert.equal(d.refunds[0].status, 'pending');
    });
    test('a cash order cannot be sent back to a card', async () => {
        const res = await ask({ orderId: await order(A, { method: 'cash' }), reason: 'Missing dip', destination: 'source' });
        assert.equal(res.status, 400);
        assert.match(res.body.error, /only be refunded to your wallet/);
    });
    test("another customer's order is 404", async () => {
        assert.equal((await ask({ orderId: await order(A), reason: 'Not mine' }, B.customerToken)).status, 404);
    });
    test("the super admin's refund window applies", async () => {
        await setWindow(24);
        try {
            const old = await order(A, { ago: 30 * HOUR });
            const d = await info(old);
            assert.equal(d.canRequest, false);
            assert.match(d.reason, /within 24 hours/);
            assert.equal((await ask({ orderId: old, reason: 'Too late' })).status, 400);
            const fresh = await info(await order(A, { ago: 2 * HOUR }));
            assert.equal(fresh.canRequest, true);
            assert.ok(new Date(fresh.windowEndsAt).getTime() > Date.now());
        } finally {
            await setWindow(0);
        }
    });
});

describe('the super admin decides; the customer sees the outcome', () => {
    test('approval credits the wallet, and the rest of the order can still be asked for', async () => {
        const id = await order(A, { total: 300 });
        const r = ok(await ask({ orderId: id, reason: 'Burnt crust', amount: 100 }), 201).refund;
        const wallet = async () => (await fx.call('GET', '/v1/food/user/wallet/me', A.customerToken)).body.data.wallet.balance;
        const before = await wallet();
        ok(await fx.call('POST', `/v1/food/admin/refunds/${r.id}/approve`, fx.SA, {}));
        assert.equal(await wallet(), before + 100);
        const d = await info(id);
        assert.equal(d.refunds[0].status, 'processed');
        assert.equal(d.canRequest, true);
        assert.equal(d.maxAmount, 200);
    });
    test('a refused request shows the reason, and My refunds lists it with the order number', async () => {
        const id = await order(A);
        const r = ok(await ask({ orderId: id, reason: 'Late delivery' }), 201).refund;
        ok(await fx.call('POST', `/v1/food/admin/refunds/${r.id}/reject`, fx.SA, { reason: 'Delivered on time' }));
        const list = ok(await fx.call('GET', `${U}?status=closed`, A.customerToken));
        const row = list.refunds.find((x) => x.id === r.id);
        assert.equal(row.status, 'rejected');
        assert.equal(row.rejectionReason, 'Delivered on time');
        assert.match(row.orderNumber, /^RF/);
        const open = ok(await fx.call('GET', `${U}?status=open`, A.customerToken));
        assert.ok(open.refunds.every((x) => ['pending', 'processing'].includes(x.status)));
        assert.ok(!ok(await fx.call('GET', U, B.customerToken)).refunds.some((x) => x.id === r.id), "B does not see A's refunds");
    });
});
