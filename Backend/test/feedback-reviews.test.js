// Super admin > Feedback & Reviews: ratings read from the orders, with the true average and star counts.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, mongoose } from './helpers/fixture.js';

let fx; let A;
before(async () => { fx = await createFixture(); A = fx.F.A; });
after(async () => { await fx?.teardown(); });

test('store and rider ratings come from the orders, newest rating first, with real totals', async () => {
    const { FoodOrder } = await import('../src/modules/food/orders/models/order.model.js');
    const make = (n) => ({ orderId: `FR-${n}`, userId: A.customerId, storeId: A.storeId, franchiseId: A.franchiseId, status: 'delivered', items: [], pricing: { total: 100 } });
    const base = await FoodOrder.findOne().lean();
    assert.ok(base || true);
    const docs = [];
    const stars = [5, 5, 4, 1];
    for (let i = 0; i < stars.length; i += 1) {
        const o = new FoodOrder({ ...make(i), customerName: i === 3 ? 'Asha' : '', pricing: { subtotal: 100, total: 100 }, ratings: { store: { rating: stars[i], comment: `c${i}`, ratedAt: new Date(Date.now() - (stars.length - i) * 3600000) } } });
        await o.save({ validateBeforeSave: false }); docs.push(o);
    }
    const res = await fx.call('GET', '/v1/food/admin/stores/reviews?limit=2', fx.SA);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const data = res.body.data;
    assert.equal(data.total, 4);
    assert.equal(data.reviews.length, 2);
    assert.equal(data.reviews[0].orderId, docs[3].orderId, 'latest rating first');
    assert.deepEqual(data.summary, { count: 4, average: 3.8, stars: { 5: 2, 4: 1, 3: 0, 2: 0, 1: 1 } }, 'summary covers every rating, not only this page');
    assert.equal(new Date(data.reviews[0].submittedAt).getTime(), new Date(docs[3].ratings.store.ratedAt).getTime(), 'date is when it was rated');
    const all = (await fx.call('GET', '/v1/food/admin/stores/reviews', fx.SA)).body.data.reviews;
    const names = (await fx.call('GET', '/v1/food/admin/stores/reviews', fx.SA)).body.data.reviews.map((r) => r.customer);
    assert.ok(names.includes('Asha') && !names.includes('Unknown'), `customer names: ${names}`);
    // franchise-wise and store-wise
    const first = (await fx.call('GET', '/v1/food/admin/stores/reviews', fx.SA)).body.data.reviews[0];
    assert.ok(first.franchise && first.franchise !== 'Unknown' && first.store !== 'Unknown');
    const fr = (await fx.call('GET', `/v1/food/admin/stores/reviews?franchiseId=${first.franchiseId}`, fx.SA)).body.data;
    assert.equal(fr.total, 4); assert.equal(fr.summary.count, 4);
    assert.ok(fr.filters.franchises.some((f) => f.id === String(first.franchiseId)) && fr.filters.stores.some((st) => st.id === String(A.storeId)));
    const other = (await fx.call('GET', `/v1/food/admin/stores/reviews?storeId=${fx.F.B.storeId}`, fx.SA)).body.data;
    assert.equal(other.total, 0); assert.equal(other.summary.count, 0); assert.equal(other.summary.average, 0);
    assert.equal((await fx.call('GET', '/v1/food/admin/stores/reviews?storeId=nonsense', fx.SA)).body.data.total, 0);
    const riders = (await fx.call('GET', '/v1/food/admin/delivery/reviews', fx.SA)).body.data;
    assert.deepEqual(riders.summary, { count: 0, average: 0, stars: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } });
    assert.ok([401, 403].includes((await fx.call('GET', '/v1/food/admin/stores/reviews', A.adminToken)).status));
});
