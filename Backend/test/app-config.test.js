// Super admin > App Configuration: saving, the history, the public view, and the rules the server applies.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, mongoose } from './helpers/fixture.js';

let fx; let A;
const ADMIN = '/v1/food/admin/app-config';
const save = (body, token = fx.SA) => fx.call('PUT', ADMIN, token, body);
const read = async () => (await fx.call('GET', ADMIN, fx.SA)).body.data;

before(async () => { fx = await createFixture(); A = fx.F.A; });
after(async () => { await fx?.teardown(); });

describe('saving', () => {
    test('defaults are real: no made-up history or editor', async () => {
        const c = await read();
        assert.deepEqual(c.versionHistory, []);
        assert.equal(c.updatedBy, '');
        assert.equal(c.paymentOptionEnabled, true);
    });
    test('each change is recorded with who made it; unchanged values are not', async () => {
        const res = await save({ reviewsEnabled: false, couponEnabled: true, androidVersion: '2.0.0' });
        assert.equal(res.status, 200, JSON.stringify(res.body));
        const c = await read();
        assert.deepEqual(c.versionHistory.map((h) => h.notes).sort(), ['Android minimum: 1.0.0 to 2.0.0', 'Customer reviews turned off']);
        assert.ok(c.versionHistory.every((h) => h.user && h.date));
        assert.equal(c.reviewsEnabled, false);
    });
    test('bad values are refused', async () => {
        for (const bad of [{ androidVersion: 'latest' }, { forceUpdate: 'yes' }, { updateMessage: '<b>' }, { customerAppVersion: '' }]) {
            assert.equal((await save(bad)).status, 400, JSON.stringify(bad));
        }
    });
    test('online payments and cash on delivery cannot both be off', async () => {
        assert.equal((await save({ paymentOptionEnabled: false, codEnabled: false })).status, 400);
        assert.equal((await save({ paymentOptionEnabled: false })).status, 200);
        assert.equal((await save({ codEnabled: false })).status, 400, 'COD cannot go off while online payments are off');
        await save({ paymentOptionEnabled: true });
    });
    test('only the super admin may save', async () => {
        assert.ok([401, 403].includes((await save({ walletEnabled: false }, A.adminToken)).status));
        assert.equal((await read()).walletEnabled, true);
    });
    test('the public view carries the switches and versions only', async () => {
        const pub = (await fx.call('GET', '/v1/food/app-config/public')).body.data;
        assert.equal(pub.reviewsEnabled, false);
        for (const key of ['updatedBy', 'versionHistory', '_id', 'updatedAt']) assert.equal(pub[key], undefined, key);
    });
});

describe('the server applies them', () => {
    test('rating an order is refused while customer reviews are off', async () => {
        const res = await fx.call('PATCH', `/v1/food/orders/${A.orderId}/ratings`, A.customerToken, { storeRating: 5 });
        assert.equal(res.status, 400, JSON.stringify(res.body));
        assert.match(JSON.stringify(res.body), /switched off/);
        await save({ reviewsEnabled: true });
        const after = await fx.call('PATCH', `/v1/food/orders/${A.orderId}/ratings`, A.customerToken, { storeRating: 5 });
        assert.doesNotMatch(JSON.stringify(after.body), /switched off/);
    });
    test('customer push is skipped while it is off; staff push is not', async () => {
        const { sendNotificationToOwner } = await import('../src/core/notifications/firebase.service.js');
        await save({ pushNotificationsEnabled: false });
        const skipped = await sendNotificationToOwner({ ownerType: 'USER', ownerId: A.customerId, payload: { title: 'Hi' } });
        assert.equal(skipped.skipped, 'customer push is off');
        const staff = await sendNotificationToOwner({ ownerType: 'STORE', ownerId: A.storeId, payload: { title: 'Hi' } });
        assert.equal(staff.skipped, undefined);
        await save({ pushNotificationsEnabled: true });
    });
    test('force update refuses an old mobile build, and only that', async () => {
        await save({ forceUpdate: true, androidVersion: '2.0.0', iosVersion: '3.1', updateMessage: 'Please update now' });
        const call = (headers) => fx.api.get('/api/v1/food/orders').set(fx.bearer(A.customerToken)).set(headers);
        const old = await call({ 'x-app-platform': 'android', 'x-app-version': '1.9.9' });
        assert.equal(old.status, 426);
        assert.equal(old.body.message, 'Please update now');
        assert.equal(old.body.data.minimumVersion, '2.0.0');
        assert.notEqual((await call({ 'x-app-platform': 'android', 'x-app-version': '2.0.0' })).status, 426);
        assert.notEqual((await call({ 'x-app-platform': 'android', 'x-app-version': '2.10' })).status, 426, '2.10 is newer than 2.9');
        assert.equal((await call({ 'x-app-platform': 'ios', 'x-app-version': '3.0.9' })).status, 426);
        assert.notEqual((await call({})).status, 426, 'the website sends no version');
        assert.equal((await fx.api.get('/api/v1/food/app-config/public').set({ 'x-app-platform': 'android', 'x-app-version': '1.0.0' })).status, 200, 'an old build can still read the message');
        await save({ forceUpdate: false });
        assert.notEqual((await call({ 'x-app-platform': 'android', 'x-app-version': '1.9.9' })).status, 426);
    });
});

describe('every switch, saved from the page and then used by a real order', () => {
    let pizza;
    const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
    const place = (extra) => fx.call('POST', '/v1/food/orders', A.customerToken, {
        storeId: A.storeId, address: { street: '1 Test St', city: 'Indore', state: 'MP' }, paymentMethod: 'cash',
        items: [{ itemId: String(pizza._id), name: 'Margherita', price: 1, quantity: 1, kind: 'product' }], ...extra,
    });
    const msg = (res) => String(res.body.message || res.body.error || '');
    const flip = async (key, value) => { assert.equal((await save({ [key]: value })).status, 200); assert.equal((await read())[key], value); };
    before(async () => {
        const { Product } = await import('../src/modules/food/admin/models/product.model.js');
        const { StoreHours } = await import('../src/modules/food/franchise/models/storeHours.model.js');
        pizza = await Product.create({ name: 'Margherita', categoryId: new mongoose.Types.ObjectId(), status: 'Active', price: 200 });
        const week = Object.fromEntries(DAYS.map((d) => [d, { open: '00:00', close: '23:59', isClosed: false }]));
        for (const store of [fx.F.A, fx.F.B]) await StoreHours.findOneAndUpdate({ storeId: store.storeId }, { $set: { week, holidays: [] } }, { upsert: true });
    });

    test('Cash on Delivery', async () => {
        assert.equal((await place()).status, 201);
        await flip('codEnabled', false);
        const res = await place();
        assert.equal(res.status, 400); assert.match(msg(res), /Cash on Delivery/);
        await flip('codEnabled', true);
        assert.equal((await place()).status, 201);
    });
    test('Online Payment', async () => {
        await flip('paymentOptionEnabled', false);
        const res = await place({ paymentMethod: 'razorpay' });
        assert.equal(res.status, 400); assert.match(msg(res), /Online payment/);
        assert.equal((await place()).status, 201, 'cash still works');
        await flip('paymentOptionEnabled', true);
        assert.doesNotMatch(msg(await place({ paymentMethod: 'razorpay' })), /Online payment option is temporarily/);
    });
    test('Wallet', async () => {
        await flip('walletEnabled', false);
        const res = await place({ paymentMethod: 'wallet' });
        assert.equal(res.status, 400); assert.match(msg(res), /Wallet payment option is temporarily disabled/);
        await flip('walletEnabled', true);
        assert.doesNotMatch(msg(await place({ paymentMethod: 'wallet' })), /temporarily disabled/);
    });
    test('Coupons', async () => {
        await flip('couponEnabled', false);
        const res = await place({ couponCode: 'ANYCODE' });
        assert.equal(res.status, 400); assert.match(msg(res), /Coupon system is currently disabled/);
        await flip('couponEnabled', true);
        assert.doesNotMatch(msg(await place({ couponCode: 'ANYCODE' })), /currently disabled/);
    });
    test('Scheduled Orders', async () => {
        const at = new Date(Date.now() + 3 * 3600000).toISOString();
        const slots = async () => (await fx.call('GET', '/v1/food/stores/slots')).body.data;
        assert.equal((await slots()).scheduledOrdersEnabled, true);
        assert.equal((await place({ scheduledAt: at })).status, 201);
        await flip('scheduledOrdersEnabled', false);
        const data = await slots();
        assert.equal(data.scheduledOrdersEnabled, false); assert.deepEqual(data.days, []);
        const res = await place({ scheduledAt: at });
        assert.equal(res.status, 400); assert.match(msg(res), /Scheduled orders are currently disabled/);
        assert.equal((await place()).status, 201, 'ordering for now still works');
        await flip('scheduledOrdersEnabled', true);
        assert.equal((await place({ scheduledAt: at })).status, 201);
    });
    test('the user app is told every switch', async () => {
        await flip('walletEnabled', false);
        const pub = (await fx.call('GET', '/v1/food/app-config/public')).body.data;
        for (const key of ['paymentOptionEnabled', 'walletEnabled', 'couponEnabled', 'reviewsEnabled', 'pushNotificationsEnabled', 'scheduledOrdersEnabled', 'codEnabled']) assert.equal(typeof pub[key], 'boolean', key);
        assert.equal(pub.walletEnabled, false);
        await flip('walletEnabled', true);
    });
});

describe('system information', () => {
    test('real facts, super admin only', async () => {
        const info = (await fx.call('GET', `${ADMIN}/system`, fx.SA)).body.data;
        assert.equal(info.database.status, 'connected');
        assert.equal(info.nodeVersion, process.version);
        assert.ok(info.uptimeSeconds >= 0 && info.serverTime);
        assert.ok([401, 403].includes((await fx.call('GET', `${ADMIN}/system`, A.adminToken)).status));
    });
});
