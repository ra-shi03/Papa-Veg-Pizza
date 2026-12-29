// Deactivating a franchise stops its stores too (client decision 2026-12-29), and activating it opens the same stores again.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, mongoose, PASSWORD } from './helpers/fixture.js';

let fx; let A; let B; let Store; let itemId;
const setFranchise = (f, status) => fx.call('PATCH', `/v1/food/admin/franchises/${f.franchiseId}`, fx.SA, { status });
const store = (id) => Store.findById(id).lean();
const login = (f) => fx.call('POST', '/v1/auth/store/login', null, { email: f.managerEmail, password: PASSWORD });
const refresh = (refreshToken) => fx.call('POST', '/v1/auth/refresh-token', null, { refreshToken });
const place = (f) => fx.call('POST', '/v1/food/orders', f.customerToken, {
    items: [{ itemId, name: 'Margherita', price: 300, quantity: 1, size: 'Medium', kind: 'product' }],
    address: { street: '1 Test Street', city: 'Indore', state: 'MP' }, storeId: f.storeId, paymentMethod: 'cash', pricing: { subtotal: 1, total: 1 },
});
const finish = (f) => fx.models.FoodOrder.updateMany({ storeId: f.storeId }, { $set: { orderStatus: 'delivered' } });
const secondStore = async (f, extra) => String((await Store.collection.insertOne({
    ...(await store(f.storeId)), _id: new mongoose.Types.ObjectId(), storeName: 'SECOND', storeCode: `S2${Date.now()}`, code: `S2${Date.now()}`, slug: `s2-${Date.now()}`, email: `s2-${Date.now()}@example.invalid`, ...extra,
})).insertedId);

before(async () => {
    fx = await createFixture(); ({ A, B } = fx.F); Store = fx.models.FoodStore;
    const { Product } = await import('../src/modules/food/admin/models/product.model.js');
    itemId = String((await Product.create({ name: 'Margherita', categoryId: new mongoose.Types.ObjectId(), status: 'Active', sizes: [{ size: 'Medium', price: 300 }], price: 300 }))._id);
});
after(async () => { await fx?.teardown(); });

describe('franchise off, stores off', () => {
    let session; let already;
    test('orders are taken before; only the super admin can switch a franchise', async () => {
        const r = await place(A);
        assert.ok(r.status < 300, JSON.stringify(r.body));
        session = (await login(A)).body.data;
        already = await secondStore(A, { isActive: false });
        assert.equal((await fx.call('PATCH', `/v1/food/admin/franchises/${A.franchiseId}`, B.adminToken, { status: 'INACTIVE' })).status, 403);
    });

    test('its stores stop taking orders, the other franchise is untouched', async () => {
        assert.equal((await setFranchise(A, 'INACTIVE')).status, 200);
        const s = await store(A.storeId);
        assert.deepEqual([s.isActive, s.closedByFranchise], [false, true]);
        assert.ok((await place(A)).status >= 400);
        assert.equal((await store(B.storeId)).isActive !== false, true);
        assert.ok((await place(B)).status < 300);
    });

    test('the manager stays in while a live order is open, then is signed out everywhere', async () => {
        assert.equal((await fx.call('GET', '/v1/food/store/orders', A.managerToken)).status, 200);
        await finish(A);
        const r = await fx.call('GET', '/v1/food/store/orders', A.managerToken);
        assert.equal(r.status, 401);
        assert.match(r.body.message || r.body.error, /deactivated/);
        assert.notEqual((await login(A)).status, 200);
        assert.equal((await refresh(session.refreshToken)).status, 401);
        assert.equal((await fx.call('GET', '/v1/food/store/orders', B.managerToken)).status, 200);
    });

    test('an old unfinished order or an unpaid online order does not keep the manager in', async () => {
        const base = { storeId: new mongoose.Types.ObjectId(A.storeId), orderStatus: 'created', items: [], pricing: { total: 1 } };
        const old = new Date(Date.now() - 3 * 864e5);
        await fx.models.FoodOrder.collection.insertMany([
            { ...base, order_id: `OLD${fx.ts}`, orderId: `OLD${fx.ts}`, payment: { method: 'cash', status: 'pending' }, createdAt: old, updatedAt: old },
            { ...base, order_id: `UNP${fx.ts}`, orderId: `UNP${fx.ts}`, payment: { method: 'razorpay', status: 'created' }, createdAt: new Date(), updatedAt: new Date() },
        ]);
        assert.equal((await fx.call('GET', '/v1/food/store/orders', A.managerToken)).status, 401);
    });

    test('a store cannot be switched on alone meanwhile', async () => {
        for (const id of [A.storeId, already]) {
            assert.equal((await fx.call('PATCH', `/v1/stores/${id}/status`, fx.SA, { status: 'Active' })).status, 400);
            assert.equal((await store(id)).isActive, false);
        }
    });

    test('a store approved while the franchise is off opens only with the franchise', async () => {
        const id = await secondStore(A, { isActive: false, closedByFranchise: false, approvalStatus: 'Pending' });
        const r = await fx.call('PATCH', `/v1/store-approvals/${id}/approve`, fx.SA, {});
        assert.equal(r.status, 200, JSON.stringify(r.body));
        const s = await store(id);
        assert.deepEqual([s.isActive, s.closedByFranchise], [false, true]);
    });

    test('activating opens the same stores; one that was already off stays off', async () => {
        assert.equal((await setFranchise(A, 'ACTIVE')).status, 200);
        const s = await store(A.storeId);
        assert.deepEqual([s.isActive, s.closedByFranchise], [true, false]);
        assert.equal((await store(already)).isActive, false);
        assert.equal((await login(A)).status, 200);
        assert.ok((await place(A)).status < 300);
    });

    test('a deleted franchise stops its stores too', async () => {
        const r = await fx.call('DELETE', `/v1/food/admin/franchises/${B.franchiseId}`, fx.SA);
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal((await store(B.storeId)).isActive, false);
        assert.ok((await place(B)).status >= 400);
    });
});
