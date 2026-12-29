// Super admin All Orders / Order Tracking: search, filters, sorting and number cards run over every order, not one page.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, mongoose } from './helpers/fixture.js';

let fx; let A; let B; let rider;
const oid = (x) => new mongoose.Types.ObjectId(String(x));
const list = async (qs, token = fx.SA) => { const r = await fx.call('GET', `/v1/food/admin/orders?${qs}`, token); assert.equal(r.status, 200, JSON.stringify(r.body)); return { rows: r.body.data.orders || r.body.data.data, total: r.body.data.meta.total }; };
const refs = (l) => l.rows.map((o) => o.order_id || o.orderId);

before(async () => {
    fx = await createFixture(); ({ A, B } = fx.F);
    rider = await fx.partner('approved');
    const at = (min) => new Date(Date.now() - min * 60000);
    const mk = (n, f, extra = {}) => ({
        order_id: `Q-${n}`, orderId: `Q-${n}`, userId: oid(f.customerId), storeId: oid(f.storeId), franchiseId: oid(f.franchiseId), customerName: 'Bulk Person', customerPhone: '9000000000',
        orderStatus: 'delivered', payment: { method: 'cash', status: 'paid' }, pricing: { total: 200 }, items: [], createdAt: at(1000 + (Number(n) || 0)), updatedAt: at(5), ...extra,
    });
    await fx.models.FoodOrder.collection.insertMany([
        ...Array.from({ length: 130 }, (_, i) => mk(i, A)),
        mk('LATE', A, { orderStatus: 'preparing', kitchen: { expectedReadyAt: at(10) }, payment: { method: 'cash', status: 'pending' } }),
        mk('SPECIAL', B, { customerName: 'Zed (test)', isPickup: true, pricing: { total: 9999 }, payment: { method: 'razorpay', status: 'paid' }, createdAt: at(99999) }),
        mk('RIDE', B, { orderStatus: 'picked_up', riderEarning: 42.5, dispatch: { deliveryPartnerId: oid(rider.id) } }),
        mk('UNPAID', B, { orderStatus: 'created', payment: { method: 'razorpay', status: 'created' } }),
    ]);
});
after(async () => { await fx?.teardown(); });

describe('orders list', () => {
    test('pages past 100 and counts every order', async () => {
        const first = await list('page=1&limit=50'); const third = await list('page=3&limit=50');
        assert.equal(first.total, 135);        // 133 paid / cash ones + the two fixture orders; the unpaid online one is not an order
        assert.equal(first.rows.length, 50); assert.equal(third.rows.length, 35);
        assert.equal(new Set([...refs(first), ...refs(third)]).size, 85);
    });
    test('search finds an old order by number or name, and special characters are plain text', async () => {
        assert.deepEqual(refs(await list('search=q-special')), ['Q-SPECIAL']);
        assert.deepEqual(refs(await list(`search=${encodeURIComponent('Zed (test)')}`)), ['Q-SPECIAL']);
        assert.equal((await list(`search=${encodeURIComponent('.*')}`)).total, 0);
        assert.equal((await list('search=Q-UNPAID')).total, 0);
    });
    test('filters', async () => {
        assert.deepEqual(refs(await list('orderType=pickup')), ['Q-SPECIAL']);
        assert.deepEqual(refs(await list('paymentMethod=razorpay')), ['Q-SPECIAL']);
        assert.deepEqual(refs(await list('delayed=true')), ['Q-LATE']);
        assert.deepEqual(refs(await list('stage=out_for_delivery')), ['Q-RIDE']);
        assert.deepEqual(refs(await list(`riderId=${rider.id}`)), ['Q-RIDE']);
        assert.equal((await list(`franchiseId=${B.franchiseId}`)).total, 3);
        assert.equal((await list('franchiseId=nope')).total, 0);
        assert.equal((await list('stage=live')).total, 4);
        assert.equal((await list('stage=preparing&search[$ne]=1')).total, 1);
    });
    test('sorting', async () => {
        assert.equal(refs(await list('sortBy=grandTotal&sortOrder=desc&limit=1'))[0], 'Q-SPECIAL');
        assert.equal(refs(await list('sortBy=createdAt&sortOrder=asc&limit=1'))[0], 'Q-SPECIAL');
        const byStore = await list('sortBy=storeName&sortOrder=desc&limit=3');
        assert.ok(byStore.rows.every((o) => String(o.storeId?._id || o.storeId) === B.storeId));
    });
    test('number cards', async () => {
        const r = await fx.call('GET', '/v1/food/admin/orders/summary', fx.SA);
        assert.equal(r.status, 200); const d = r.body.data;
        assert.deepEqual([d.totalOrders, d.delayedOrders, d.stages.delivered, d.stages.out_for_delivery, d.stages.live], [135, 1, 131, 1, 4]);
        for (const t of [A.managerToken, A.customerToken]) assert.equal((await fx.call('GET', '/v1/food/admin/orders/summary', t)).status, 403);
        assert.equal((await fx.call('GET', '/v1/food/admin/orders/summary')).status, 401);
        const own = await fx.call('GET', '/v1/food/admin/orders/summary', B.adminToken);
        if (own.status === 200) assert.equal(own.body.data.totalOrders, 3); else assert.equal(own.status, 403);
    });
});

describe('small super admin things', () => {
    test("a rider's last deliveries are for the super admin only", async () => {
        const r = await fx.call('GET', `/v1/food/admin/delivery/${rider.id}`, fx.SA);
        assert.equal(r.status, 200, JSON.stringify(r.body));
        const d = (r.body.data.delivery || r.body.data).recentDeliveries;
        assert.deepEqual(d.map((x) => [x.orderNumber, x.storeName, x.earning, x.status]), [['Q-RIDE', 'TEST STORE B', 42.5, 'On the way']]);
        const f = await fx.call('GET', `/v1/food/admin/delivery/${rider.id}`, A.adminToken);
        assert.ok(!JSON.stringify(f.body).includes('recentDeliveries'));
    });
    test('the profile photo is kept', async () => {
        const url = 'https://example.invalid/me.webp';
        const r = await fx.call('PATCH', '/v1/auth/admin/profile', fx.SA, { profileImage: url });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        const me = await fx.call('GET', '/v1/auth/me', fx.SA);
        assert.equal((me.body.data.user || me.body.data.admin).profileImage, url);
    });
});
