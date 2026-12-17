// Settings > FAQs: the super admin writes the Help Center FAQs, the user app shows the active ones.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture } from './helpers/fixture.js';

let fx; let A;
before(async () => { fx = await createFixture(); A = fx.F.A; });
after(async () => { await fx?.teardown(); });

const admin = (method, path, body, token = fx.SA) => fx.call(method, `/v1/settings/faqs${path}`, token, body);
const publicList = async () => (await fx.call('GET', '/v1/settings/faqs/public')).body.data;

describe('FAQs', () => {
    test('nothing is invented: an empty list stays empty, and reading never writes', async () => {
        assert.deepEqual(await publicList(), []);
        assert.deepEqual((await admin('GET', '/admin')).body.data, []);
    });
    let id;
    test('create, then the user app shows it', async () => {
        const res = await admin('POST', '', { title: ' How do I order? ', content: 'Open the app.', category: 'Ordering', order: 1 });
        assert.equal(res.status, 201, JSON.stringify(res.body));
        id = res.body.data._id;
        assert.equal(res.body.data.title, 'How do I order?');
        assert.equal((await publicList()).length, 1);
    });
    test('bad input is refused', async () => {
        for (const bad of [{ title: '', content: 'x' }, { title: 'q', content: '' }, { title: '<b>q', content: 'x' }, { title: 'q', content: 'x'.repeat(2001) }, { title: 'q', content: 'x', order: 'first' }]) {
            assert.equal((await admin('POST', '', bad)).status, 400, JSON.stringify(bad).slice(0, 60));
        }
        assert.equal((await admin('PUT', `/${id}`, { isActive: 'no' })).status, 400);
    });
    test('edit changes only what was sent', async () => {
        const res = await admin('PUT', `/${id}`, { content: 'Tap Order.' });
        assert.equal(res.status, 200);
        assert.equal(res.body.data.title, 'How do I order?');
        assert.equal((await publicList())[0].content, 'Tap Order.');
    });
    test('turning one off hides it from the user app only', async () => {
        assert.equal((await admin('PATCH', `/${id}/toggle`)).body.data.isActive, false);
        assert.deepEqual(await publicList(), []);
        assert.equal((await admin('GET', '/admin')).body.data.length, 1);
        await admin('PATCH', `/${id}/toggle`);
        assert.equal((await publicList()).length, 1);
    });
    test('unknown ids are 404', async () => {
        for (const bad of ['64b000000000000000000001', 'nonsense']) {
            assert.equal((await admin('PUT', `/${bad}`, { title: 'x' })).status, 404);
            assert.equal((await admin('DELETE', `/${bad}`)).status, 404);
        }
    });
    test('only the super admin writes', async () => {
        for (const [m, p, b] of [['POST', '', { title: 'q', content: 'a' }], ['PUT', `/${id}`, { title: 'q' }], ['PATCH', `/${id}/toggle`], ['DELETE', `/${id}`], ['GET', '/admin']]) {
            assert.ok([401, 403].includes((await admin(m, p, b, A.adminToken)).status), `${m} ${p}`);
        }
        assert.equal((await publicList()).length, 1);
    });
    test('delete really empties the list (it does not come back)', async () => {
        assert.equal((await admin('DELETE', `/${id}`)).status, 200);
        assert.deepEqual(await publicList(), []);
        assert.deepEqual((await admin('GET', '/admin')).body.data, []);
    });
});
