// Coupon numbers on the super admin panel come from the orders: cancelled, refunded and unpaid orders do not count.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, mongoose } from './helpers/fixture.js';

let fx; let A; let B; let coupon; let other;
const DAY = 864e5; const IST = 5.5 * 36e5;
const URL = '/v1/settings/coupons';
const oid = (x) => new mongoose.Types.ObjectId(String(x));
const get = async (path, token = fx.SA) => { const r = await fx.call('GET', `${URL}${path}`, token); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.data; };

before(async () => {
    fx = await createFixture(); ({ A, B } = fx.F);
    const { FoodCoupon } = await import('../src/modules/food/settings/models/foodCoupon.model.js');
    const { FoodRegion } = await import('../src/modules/food/admin/models/region.model.js');
    const region = (await FoodRegion.collection.insertOne({ name: 'Central', isActive: true })).insertedId;
    await fx.models.FoodFranchise.updateOne({ _id: A.franchiseId }, { $set: { regionId: String(region) } });
    const base = { couponType: 'Flat Amount', value: 50, endDate: new Date(Date.now() + 30 * DAY) };
    [coupon, other] = await FoodCoupon.create([{ code: 'SAVE50', title: 'Save', ...base, usageCount: 9 }, { code: 'UNUSED', title: 'Unused', ...base }]);
    const noonToday = new Date(Math.floor((Date.now() + IST) / DAY) * DAY - IST + 1000);   // just after midnight in India
    let n = 0; const newbie = new mongoose.Types.ObjectId();
    const mk = (daysAgo, over = {}, pricing = {}) => ({
        order_id: `CU-${++n}`, orderId: `CU-${n}`, userId: oid(A.customerId), storeId: oid(A.storeId), franchiseId: oid(A.franchiseId), customerName: 'Buyer', orderStatus: 'delivered', items: [],
        payment: { method: 'cash', status: 'paid' }, pricing: { total: 200, discount: 50, couponCode: 'SAVE50', ...pricing }, createdAt: new Date(noonToday - daysAgo * DAY), updatedAt: new Date(), ...over,
    });
    await fx.models.FoodOrder.collection.insertMany([
        mk(200, {}, { couponCode: '' }),                                                              // A's customer is not new
        mk(0), mk(6), mk(20, { storeId: oid(B.storeId), franchiseId: oid(B.franchiseId) }, { total: 300.5, discount: 20 }),
        mk(0, { userId: newbie }, { total: 100 }), mk(60),                                           // a new customer, and an old order
        mk(0, { orderStatus: 'cancelled_by_user' }), mk(0, { payment: { method: 'cash', status: 'refunded' } }), mk(0, { payment: { method: 'razorpay', status: 'created' } }),
    ]);
});
after(async () => { await fx?.teardown(); });

test('the coupon list shows real redemptions, revenue and discount; the limit counter is untouched', async () => {
    const list = await get('');
    const c = list.find((x) => x.code === 'SAVE50');
    assert.deepEqual([c.redemptions, c.revenueGenerated, c.discountGiven, c.usageCount], [5, 1000.5, 220, 9]);
    const u = list.find((x) => x.code === 'UNUSED');
    assert.deepEqual([u.redemptions, u.revenueGenerated, u.discountGiven], [0, 0, 0]);
    assert.equal((await get(`/${coupon._id}`)).revenueGenerated, 1000.5);
});
test('global performance: period, last 7 days, 4 weeks, new customers, history', async () => {
    const all = await get('/analytics'); const month = await get('/analytics?days=30'); const week = await get('/analytics?days=7');
    assert.deepEqual([all.totalUses, month.totalUses, week.totalUses], [5, 4, 3]);
    assert.deepEqual([week.revenue, week.discountGiven, week.aov], [500, 150, 167]);
    assert.deepEqual(all.dailyUsage.map((d) => d.uses), [1, 0, 0, 0, 0, 0, 2]);
    assert.equal(all.dailyUsage[6].date, new Date(Date.now() + IST).toISOString().slice(0, 10));
    assert.deepEqual(all.weeklyTrend.map((w) => [w.revenue, w.newCustomers]), [[0, 0], [300.5, 0], [0, 0], [500, 1]]);
    assert.equal(all.recentUsageHistory.length, 5);
    assert.deepEqual(month.byCoupon, [{ code: 'SAVE50', title: 'Save', redemptions: 4, revenueGenerated: 800.5, discountGiven: 170 }]);
    assert.equal((await fx.call('GET', `${URL}/analytics?days=5`, fx.SA)).status, 400);
});
test("one coupon's orders, a page at a time, with top stores and regions", async () => {
    const p = await get(`/${coupon._id}/usages?page=2&limit=3`);
    assert.deepEqual([p.data.length, p.totalCount, p.totalPages], [2, 5, 2]);
    assert.deepEqual(p.topStores, [{ name: 'TEST STORE A', count: 4 }, { name: 'TEST STORE B', count: 1 }]);
    assert.deepEqual(p.topRegions, [{ name: 'Central', count: 4 }]);
    assert.equal((await get(`/${other._id}/usages`)).totalCount, 0);
    for (const id of ['nope', new mongoose.Types.ObjectId()]) assert.equal((await fx.call('GET', `${URL}/${id}/usages`, fx.SA)).status, 404);
});
test('only the super admin; numbers sent by a form are not stored', async () => {
    for (const path of ['', '/analytics', `/${coupon._id}/usages`]) for (const t of [A.adminToken, A.managerToken, A.customerToken]) assert.equal((await fx.call('GET', URL + path, t)).status, 403);
    assert.equal((await fx.call('PUT', `${URL}/${other._id}`, fx.SA, { title: 'New', revenueGenerated: 999, redemptions: 9 })).status, 200);
    const u = await get(`/${other._id}`);
    assert.deepEqual([u.title, u.revenueGenerated, u.redemptions], ['New', 0, 0]);
});
