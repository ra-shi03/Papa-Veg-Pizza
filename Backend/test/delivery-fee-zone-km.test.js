// Delivery fee, km wise and zone wise (super admin: Fees & Charges).
// fee = base fee (1st km) + (distance - 1) x per km fee, rounded up; a zone's own fee replaces both numbers for stores in it.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, mongoose } from './helpers/fixture.js';

let quoteDeliveryFee; let fx; let A; let pizza; let zone; let superToken;
const CATEGORY = new mongoose.Types.ObjectId();
const FEES = '/v1/food/admin/fee-settings';
// store at (lat 22.7000, lng 75.8000); one degree of latitude is about 111.19 km, so 0.045 deg is about 5 km
const STORE = { lat: 22.7, lng: 75.8 };
const quote = (lat) => fx.call('POST', '/v1/food/orders/calculate', A.customerToken, {
    items: [{ itemId: String(pizza._id), name: 'Margherita', price: 200, quantity: 1, size: 'Regular', kind: 'product' }],
    storeId: A.storeId, paymentMethod: 'cash',
    deliveryAddress: { street: '1 Test', city: 'Indore', state: 'MP', location: { type: 'Point', coordinates: [STORE.lng, lat] } },
});
const feeOf = async (lat) => { const r = await quote(lat); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.data.pricing; };

before(async () => {
    fx = await createFixture(); ({ quoteDeliveryFee } = await import('../src/modules/food/orders/services/order-pricing.service.js')); A = fx.F.A; superToken = fx.SA;
    const { Product } = await import('../src/modules/food/admin/models/product.model.js');
    const { FoodZone } = await import('../src/modules/food/admin/models/zone.model.js');
    pizza = await Product.create({ name: 'Margherita', categoryId: CATEGORY, status: 'Active', sizes: [{ size: 'Regular', price: 200 }], price: 200 });
    zone = await FoodZone.create({
        name: 'Sanchore', regionId: new mongoose.Types.ObjectId(),
        coordinates: [{ latitude: 22, longitude: 75 }, { latitude: 23, longitude: 75 }, { latitude: 23, longitude: 76 }],
    });
    await fx.models.FoodStore.updateOne({ _id: A.storeId }, { $set: { latitude: STORE.lat, longitude: STORE.lng }, $unset: { zoneId: 1 } });
});
after(async () => { await fx?.teardown(); });

describe('quoteDeliveryFee', () => {
    const fs = { deliveryFee: 15, perKmFee: 10, zoneDeliveryFees: [{ zoneId: 'z1', zoneName: 'Z', baseFee: 40, perKmFee: 5 }] };
    test('within the 1st km only the base fee', () => assert.equal(quoteDeliveryFee(fs, { distanceKm: 0.6 }).fee, 15));
    test('each extra km adds the per km fee', () => assert.equal(quoteDeliveryFee(fs, { distanceKm: 4 }).fee, 45));
    test('partial km is rounded up to a whole rupee', () => assert.equal(quoteDeliveryFee(fs, { distanceKm: 2.25 }).fee, 28));
    test('unknown distance charges the base fee', () => assert.equal(quoteDeliveryFee(fs, { distanceKm: null }).fee, 15));
    test('a zone row replaces the base and per km fee', () => {
        const q = quoteDeliveryFee(fs, { distanceKm: 3, zoneId: 'z1' });
        assert.equal(q.fee, 50); assert.equal(q.breakdown.source, 'zone');
    });
    test('another zone uses the defaults', () => assert.equal(quoteDeliveryFee(fs, { distanceKm: 3, zoneId: 'z9' }).fee, 35));
});

describe('Fees & Charges API and order quote', () => {
    test('the validator and server reject bad zone rows', async () => {
        const bad = (zoneDeliveryFees) => fx.call('PUT', FEES, superToken, { zoneDeliveryFees });
        assert.equal((await bad([{ zoneId: 'nope', baseFee: 1, perKmFee: 1 }])).status, 400);
        assert.equal((await bad([{ zoneId: String(zone._id), baseFee: -1, perKmFee: 1 }])).status, 400);
        assert.equal((await bad([{ zoneId: String(zone._id), baseFee: 1, perKmFee: 1 }, { zoneId: String(zone._id), baseFee: 2, perKmFee: 2 }])).status, 400);
        assert.equal((await bad([{ zoneId: String(new mongoose.Types.ObjectId()), baseFee: 1, perKmFee: 1 }])).status, 400);
    });
    test('km wise default fee on a real quote', async () => {
        const save = await fx.call('PUT', FEES, superToken, { deliveryFee: 15, perKmFee: 10 });
        assert.equal(save.status, 200, JSON.stringify(save.body));
        const p = await feeOf(STORE.lat + 0.045); // ~5 km
        assert.ok(p.deliveryFee >= 52 && p.deliveryFee <= 56, `fee ${p.deliveryFee}`); // 15 + ~4 x 10, rounded up
        assert.equal(p.deliveryFeeBreakdown.source, 'default');
        assert.equal((await feeOf(STORE.lat)).deliveryFee, 15);
    });
    test('the store zone fee wins, and its name is stored', async () => {
        await fx.models.FoodStore.updateOne({ _id: A.storeId }, { $set: { zoneId: zone._id } });
        const save = await fx.call('PUT', FEES, superToken, { zoneDeliveryFees: [{ zoneId: String(zone._id), baseFee: 30, perKmFee: 2 }] });
        assert.equal(save.status, 200, JSON.stringify(save.body));
        assert.equal(save.body.data.feeSettings.zoneDeliveryFees[0].zoneName, 'Sanchore');
        const p = await feeOf(STORE.lat + 0.045);
        assert.ok(p.deliveryFee >= 37 && p.deliveryFee <= 39, `fee ${p.deliveryFee}`); // 30 + ~4 x 2
        assert.equal(p.deliveryFeeBreakdown.source, 'zone');
        assert.equal(p.deliveryFeeBreakdown.zoneName, 'Sanchore');
    });
    test('switching zone fees off falls back to the defaults', async () => {
        await fx.call('PUT', FEES, superToken, { feeToggles: { zoneDeliveryFees: false } });
        assert.equal((await feeOf(STORE.lat)).deliveryFeeBreakdown.source, 'default');
        // per km switched off too: only the default base fee is left
        await fx.call('PUT', FEES, superToken, { feeToggles: { zoneDeliveryFees: false, perKmFee: false } });
        assert.equal((await feeOf(STORE.lat + 0.045)).deliveryFee, 15);
        await fx.call('PUT', FEES, superToken, { feeToggles: { zoneDeliveryFees: true, perKmFee: true } });
    });
    test('free delivery above the threshold still applies', async () => {
        await fx.call('PUT', FEES, superToken, { feeToggles: { perKmFee: true }, freeDeliveryThreshold: 100 });
        assert.equal((await feeOf(STORE.lat + 0.045)).deliveryFee, 0);
    });
    test('a franchise admin cannot change fees', async () => {
        assert.equal((await fx.call('PUT', FEES, A.franchiseToken || A.adminToken, { perKmFee: 1 })).status, 403);
    });
});
