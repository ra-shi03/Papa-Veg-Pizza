// Broadcast Notification: the super admin sends, customers / stores / riders read it, delete removes it everywhere.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture } from './helpers/fixture.js';

let fx; let A; let B;
const URL = '/v1/food/admin/notifications/broadcast';
before(async () => { fx = await createFixture(); A = fx.F.A; B = fx.F.B; });
after(async () => { await fx?.teardown(); });

describe('broadcast notification', () => {
    test('only the super admin can send; title and message are required and limited', async () => {
        assert.equal((await fx.call('POST', URL, A.adminToken, { title: 'Hi', message: 'x', targetType: 'ALL' })).status, 403);
        assert.equal((await fx.call('POST', URL, A.customerToken, { title: 'Hi', message: 'x', targetType: 'ALL' })).status, 403);
        assert.equal((await fx.call('POST', URL, fx.SA, { title: '', message: 'x', targetType: 'ALL' })).status, 400);
        assert.equal((await fx.call('POST', URL, fx.SA, { title: 'a'.repeat(101), message: 'x', targetType: 'ALL' })).status, 400);
        assert.equal((await fx.call('POST', URL, fx.SA, { title: 'a', message: 'b'.repeat(501), targetType: 'ALL' })).status, 400);
        assert.equal((await fx.call('POST', URL, fx.SA, { title: 'a', message: 'b', targetType: 'NOPE' })).status, 400);
        assert.equal((await fx.call('POST', URL, fx.SA, { title: 'a', message: 'b', targetType: 'CUSTOM', targets: [] })).status, 400);
    });

    test('a broadcast to customers reaches customers only; a store broadcast reaches that store\'s manager, not another store\'s', async () => {
        const cust = await fx.call('POST', URL, fx.SA, { title: 'Offer', message: 'Free garlic bread', targetType: 'USER' });
        assert.equal(cust.status, 201, JSON.stringify(cust.body));
        const inbox = async (tok) => (await fx.call('GET', '/v1/food/notifications/inbox', tok)).body.data;
        assert.deepEqual((await inbox(A.customerToken)).items.map((n) => n.title), ['Offer']);
        assert.equal((await inbox(A.managerToken)).items.length, 0);

        const { FoodStore } = await import('../src/modules/food/store/models/store.model.js');
        await FoodStore.updateMany({ _id: { $in: [A.storeId, B.storeId] } }, { $set: { approvalStatus: 'Approved', isActive: true } });
        const one = await fx.call('POST', URL, fx.SA, { title: 'Closed Sunday', message: 'Head office notice', targetType: 'CUSTOM',
            targets: [{ ownerType: 'STORE', ownerId: A.storeId, label: 'Store A' }] });
        assert.equal(one.status, 201, JSON.stringify(one.body));
        const mine = await inbox(A.managerToken);
        assert.deepEqual(mine.items.map((n) => n.title), ['Closed Sunday']);
        assert.equal(mine.unreadCount, 1);
        assert.equal((await inbox(B.managerToken)).items.length, 0);
        assert.equal((await fx.call('PATCH', `/v1/food/notifications/${mine.items[0]._id}/read`, A.managerToken, {})).status, 200);
        assert.equal((await inbox(A.managerToken)).unreadCount, 0);
        assert.equal((await fx.call('PATCH', `/v1/food/notifications/${mine.items[0]._id}/read`, B.managerToken, {})).status, 404);
    });

    test('history lists broadcasts; delete removes the broadcast and every inbox copy', async () => {
        const list = await fx.call('GET', `${URL}?page=1&limit=50`, fx.SA);
        assert.equal(list.status, 200);
        assert.deepEqual(list.body.data.items.map((b) => b.title).sort(), ['Closed Sunday', 'Offer']);
        const offer = list.body.data.items.find((b) => b.title === 'Offer');
        assert.equal((await fx.call('DELETE', `${URL}/${offer._id}`, fx.SA)).status, 200);
        assert.equal((await fx.call('DELETE', `${URL}/${offer._id}`, fx.SA)).status, 404);
        assert.equal((await fx.call('GET', '/v1/food/notifications/inbox', A.customerToken)).body.data.items.length, 0);
        const rec = await fx.call('GET', `${URL}/recipients`, fx.SA);
        assert.equal(rec.status, 200);
        assert.ok(Array.isArray(rec.body.data.items));
    });
});
