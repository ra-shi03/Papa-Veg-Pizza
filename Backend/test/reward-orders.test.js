// Reward orders: free pizzas taken with Cheesy Rewards points (handed over at a store or added to an online order).
// The store manager sees its own store; a franchise admin its own stores (grouped by store); the super admin every
// franchise (grouped by franchise) and may narrow to one. Nobody sees another franchise's rows.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, mongoose } from './helpers/fixture.js';

let fx; let A; let B; let RewardRedemption;
const ok = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.body)); return res.body.data; };
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const row = (f, over = {}) => ({
    userId: oid(f.customerId), code: String(Math.floor(100000 + Math.random() * 899999)), points: 600,
    product: { name: 'DESI MAKHANI', size: 'Regular', originalPrice: 149 }, status: 'REDEEMED',
    expiresAt: new Date(Date.now() + 86400000), redeemedAt: new Date(), storeId: oid(f.storeId), handledByName: 'Store manager', ...over,
});

before(async () => {
    fx = await createFixture(); A = fx.F.A; B = fx.F.B;
    ({ RewardRedemption } = await import('../src/modules/food/user/models/rewardRedemption.model.js'));
    await RewardRedemption.create([
        row(A), row(A), row(A, { orderId: oid(A.orderId), handledByName: 'Online order' }),
        row(B), row(B, { orderId: oid(B.orderId), handledByName: 'Online order' }),
        row(A, { status: 'PENDING', storeId: null, redeemedAt: null }), // a code not used yet is not a reward order
    ]);
});
after(async () => { await fx?.teardown(); });

describe('reward orders by panel', () => {
    test('the store manager sees only its own store', async () => {
        const d = ok(await fx.call('GET', '/v1/food/store/rewards/orders', A.managerToken));
        assert.equal(d.summary.count, 3); assert.equal(d.summary.online, 1); assert.equal(d.summary.atStore, 2);
        assert.equal(d.summary.points, 1800);
        assert.ok(d.items.every((i) => i.storeId === A.storeId));
        assert.equal(d.items.find((i) => i.source === 'online').orderNumber, A.orderRef);
        assert.equal(d.byStore.length, 1);
    });
    test('a store manager cannot pick another store', async () => {
        const d = ok(await fx.call('GET', `/v1/food/store/rewards/orders?storeId=${B.storeId}`, A.managerToken));
        assert.equal(d.summary.count, 3);
    });
    test('a franchise admin sees its own stores, grouped by store, never another franchise', async () => {
        const d = ok(await fx.call('GET', '/v1/food/admin/reward-orders', A.adminToken));
        assert.equal(d.summary.count, 3);
        assert.deepEqual(d.byStore.map((s) => s.storeId), [A.storeId]);
        assert.equal(ok(await fx.call('GET', `/v1/food/admin/reward-orders?storeId=${B.storeId}`, A.adminToken)).summary.count, 0);
        assert.equal(ok(await fx.call('GET', `/v1/food/admin/reward-orders?franchiseId=${B.franchiseId}`, A.adminToken)).summary.count, 3);
    });
    test('the super admin sees every franchise and can narrow to one', async () => {
        const all = ok(await fx.call('GET', '/v1/food/admin/reward-orders', fx.SA));
        assert.equal(all.summary.count, 5);
        assert.equal(all.byFranchise.length, 2);
        assert.equal(all.byFranchise.find((f) => f.franchiseId === A.franchiseId).count, 3);
        const one = ok(await fx.call('GET', `/v1/food/admin/reward-orders?franchiseId=${B.franchiseId}`, fx.SA));
        assert.equal(one.summary.count, 2); assert.deepEqual(one.byStore.map((s) => s.storeId), [B.storeId]);
        const online = ok(await fx.call('GET', '/v1/food/admin/reward-orders?source=online', fx.SA));
        assert.equal(online.summary.count, 2); assert.ok(online.items.every((i) => i.source === 'online'));
    });
    test('customers and other roles are refused', async () => {
        assert.equal((await fx.call('GET', '/v1/food/admin/reward-orders', A.customerToken)).status, 403);
        assert.equal((await fx.call('GET', '/v1/food/store/rewards/orders', A.adminToken)).status, 403);
        assert.equal((await fx.call('GET', '/v1/food/store/rewards/orders', A.customerToken)).status, 403);
    });
});
