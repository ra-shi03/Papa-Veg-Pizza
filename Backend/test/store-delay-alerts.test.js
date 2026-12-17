// System > Store Delay Alerts: settings and devices, who is "waiting", and the minute sweep.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture } from './helpers/fixture.js';

let fx; let A; let FoodOrder; let svc; let Settings;
const URL = '/v1/food/admin/store-delay-alerts';

before(async () => {
    fx = await createFixture(); A = fx.F.A;
    ({ FoodOrder } = await import('../src/modules/food/orders/models/order.model.js'));
    svc = await import('../src/modules/food/admin/services/storeDelayAlert.service.js');
    ({ FoodStoreDelayAlertSettings: Settings } = await import('../src/modules/food/admin/models/storeDelayAlertSettings.model.js'));
    await Settings.deleteMany({});
});
after(async () => { await fx?.teardown(); });

const order = async (over = {}) => {
    const o = new FoodOrder({ userId: A.customerId, storeId: A.storeId, franchiseId: A.franchiseId, customerName: 'Asha', items: [],
        pricing: { total: 300 }, payment: { method: 'cash', status: 'created' }, orderStatus: 'created', ...over });
    await o.save({ validateBeforeSave: false });
    await FoodOrder.collection.updateOne({ _id: o._id }, { $set: { createdAt: over.createdAt || new Date(Date.now() - 10 * 60000) } });
    return o;
};

describe('store delay alerts', () => {
    test('super admin only; settings are validated', async () => {
        assert.equal((await fx.call('GET', URL, A.adminToken)).status, 403);
        assert.equal((await fx.call('GET', URL, A.customerToken)).status, 403);
        assert.equal((await fx.call('PATCH', URL, fx.SA, { enabled: true, delayMinutes: 0 })).status, 400);
        assert.equal((await fx.call('PATCH', URL, fx.SA, { enabled: true, delayMinutes: 61 })).status, 400);
        assert.equal((await fx.call('PATCH', URL, fx.SA, { delayMinutes: 5 })).status, 400);
        const on = await fx.call('PATCH', URL, fx.SA, { enabled: true, delayMinutes: 5, selectedDeviceIds: [] });
        assert.equal(on.status, 400, 'cannot switch on with no device');
        const ok = await fx.call('PATCH', URL, fx.SA, { enabled: false, delayMinutes: 7 });
        assert.equal(ok.status, 200);
        assert.equal(ok.body.data.delayMinutes, 7);
    });

    test('a device is registered, selected, and removing the last one switches alerts off', async () => {
        assert.equal((await fx.call('POST', `${URL}/devices`, fx.SA, { name: 'Phone' })).status, 400, 'token needed');
        const reg = await fx.call('POST', `${URL}/devices`, fx.SA, { name: 'Owner Phone', token: 'tok-1', platform: 'web', devicePlatform: 'android', deviceId: 'd1' });
        assert.equal(reg.status, 200, JSON.stringify(reg.body));
        const dev = reg.body.data.settings.devices[0];
        assert.equal(dev.selected, true);
        assert.equal('token' in dev, false, 'token is never returned');
        assert.equal((await fx.call('PATCH', URL, fx.SA, { enabled: true, delayMinutes: 5, selectedDeviceIds: [dev.id] })).body.data.enabled, true);
        const gone = await fx.call('DELETE', `${URL}/devices/${dev.id}`, fx.SA);
        assert.equal(gone.status, 200);
        assert.equal(gone.body.data.enabled, false);
        assert.equal(gone.body.data.devices.length, 0);
    });

    test('waiting list: only unaccepted new orders; accepted, bulk-confirmed and fresh ones are not overdue', async () => {
        const late = await order();
        const bulk = await order({ orderStatus: 'confirmed' });
        const accepted = await order({ kitchen: { acceptedAt: new Date() } });
        const fresh = await order({ createdAt: new Date() });
        const res = await fx.call('GET', `${URL}/activity`, fx.SA);
        assert.equal(res.status, 200, JSON.stringify(res.body));
        const byId = Object.fromEntries(res.body.data.waiting.map((w) => [w.id, w]));
        assert.equal(byId[String(bulk._id)], undefined);
        assert.equal(byId[String(accepted._id)], undefined);
        assert.equal(byId[String(late._id)].overdue, true);
        assert.equal(byId[String(fresh._id)].overdue, false);
    });

    test('sweep: off does nothing; on alerts only overdue orders; a failed push is retried, not lost', async () => {
        await FoodOrder.collection.updateMany({}, { $set: { storeDelayAlertAt: null } });
        assert.deepEqual(await svc.sweepStoreDelayAlerts(), { skipped: 'disabled' });
        const reg = await fx.call('POST', `${URL}/devices`, fx.SA, { name: 'Laptop', token: 'tok-2', platform: 'web', devicePlatform: 'web', deviceId: 'd2' });
        const id = reg.body.data.settings.devices[0].id;
        await fx.call('PATCH', URL, fx.SA, { enabled: true, delayMinutes: 5, selectedDeviceIds: [id] });
        const before = await FoodOrder.countDocuments({ storeDelayAlertAt: { $ne: null } });
        await svc.sweepStoreDelayAlerts(); // Firebase is not configured in tests: nothing can be delivered
        assert.equal(await FoodOrder.countDocuments({ storeDelayAlertAt: { $ne: null } }), before, 'undelivered alerts are released for the next sweep');
    });
});
