// Super admin > Settings tabs: saved per tab on the business settings record, and the rules the server applies.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, mongoose } from './helpers/fixture.js';

let fx;
const ADMIN = '/v1/food/admin/business-settings';
const save = (platform, token = fx.SA) => fx.call('PATCH', ADMIN, token, { platform });
const saved = async () => (await fx.call('GET', ADMIN, fx.SA)).body.data.platform;

before(async () => { fx = await createFixture(); });
after(async () => { await fx?.teardown(); });

describe('saving', () => {
    test('a tab saves only its own fields and keeps the others', async () => {
        assert.equal((await save({ minimumOrderAmount: 199, maxDeliveryRadiusKm: 12 })).status, 200);
        assert.equal((await save({ invoicePrefix: 'ABC-', invoiceFooter: 'Bye', invoiceTerms: 'No returns' })).status, 200);
        const p = await saved();
        assert.deepEqual([p.minimumOrderAmount, p.maxDeliveryRadiusKm, p.invoicePrefix, p.invoiceFooter, p.currency], [199, 12, 'ABC-', 'Bye', 'INR']);
        const info = (await fx.call('GET', `${ADMIN}/public`)).body.data;
        assert.deepEqual(info.invoice, { prefix: 'ABC-', numberFormat: 'YEAR-SEQ', footer: 'Bye', terms: 'No returns' });
        assert.equal(info.platform, undefined);
    });
    test('bad values are refused', async () => {
        for (const bad of [{ minimumOrderAmount: -1 }, { currency: 'XYZ' }]) {
            assert.equal((await save(bad)).status, 400, JSON.stringify(bad));
        }
    });
    test('only the super admin may save', async () => {
        const res = await save({ minimumOrderAmount: 1 }, fx.F.A.adminToken);
        assert.ok([401, 403].includes(res.status), String(res.status));
    });
    test('the enforced rules read the new values at once', async () => {
        const { getPlatformRules } = await import('../src/modules/food/admin/services/businessSettings.service.js');
        await save({ refundWindowHours: 24 });
        const r = await getPlatformRules();
        assert.deepEqual([r.refundWindowHours, r.minimumOrderAmount], [24, 199]);
    });
});

describe('order placement obeys Order Settings', () => {
    let A; let pizza;
    const address = (lng, lat) => ({ label: 'Home', name: 'Asha', phone: '9812345678', street: '1 Test Street', city: 'Indore', state: 'MP', ...(lng ? { location: { type: 'Point', coordinates: [lng, lat] } } : {}) });
    const place = (extra = {}) => fx.call('POST', '/v1/food/orders', A.customerToken, {
        items: [{ itemId: String(pizza._id), name: 'Margherita', price: 200, quantity: 1, size: 'Regular', kind: 'product' }],
        storeId: A.storeId, address: address(), customerName: 'Asha', customerPhone: '9812345678', paymentMethod: 'cash', ...extra,
    });
    before(async () => {
        A = fx.F.A;
        const { Product } = await import('../src/modules/food/admin/models/product.model.js');
        pizza = await Product.create({ name: 'Margherita', categoryId: new mongoose.Types.ObjectId(), status: 'Active', sizes: [{ size: 'Regular', price: 200 }], basePrice: 200, price: 200 });
    });
    test('below the minimum order amount is refused; at or above it is placed', async () => {
        await save({ minimumOrderAmount: 201, maxDeliveryRadiusKm: 0 });
        const low = await place();
        assert.equal(low.status, 400, JSON.stringify(low.body));
        assert.match(JSON.stringify(low.body), /minimum order amount/);
        await save({ minimumOrderAmount: 200 });
        const okay = await place();
        assert.equal(okay.status, 201, JSON.stringify(okay.body));
    });
    test('an address beyond the delivery radius is refused', async () => {
        await fx.models.FoodStore.updateOne({ _id: A.storeId }, { $set: { latitude: 22.72, longitude: 75.85 } });
        await save({ minimumOrderAmount: 0, maxDeliveryRadiusKm: 5 });
        const far = await place({ address: address(77.2, 28.6) });
        assert.equal(far.status, 400, JSON.stringify(far.body));
        assert.match(JSON.stringify(far.body), /delivery area/);
        const near = await place({ address: address(75.86, 22.72) });
        assert.equal(near.status, 201, JSON.stringify(near.body));
    });
});
