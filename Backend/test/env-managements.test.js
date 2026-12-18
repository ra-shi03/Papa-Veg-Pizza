// Developer > Env Managements: service credentials are saved from the admin (encrypted, secrets never returned),
// the apps read the public Firebase web settings from the server, and only the super admin can touch any of it.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';

// The server's .env has this under its older name: the page must still show and import it
process.env.VITE_FIREBASE_APP_ID = '1:123456789:web:abcdef';
process.env.CLOUDINARY_CLOUD_NAME = 'demo-cloud';
const { createFixture } = await import('./helpers/fixture.js');

const SERVICE_ACCOUNT = {
    type: 'service_account', project_id: 'demo-proj', client_email: 'svc@demo-proj.iam.gserviceaccount.com',
    private_key: '-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY-----\n',
};

describe('env managements', () => {
    let fx; let EnvSetting;
    const item = (data, key) => data.editable.find((e) => e.key === key);
    before(async () => {
        fx = await createFixture();
        ({ EnvSetting } = await import('../src/modules/food/admin/models/envSetting.model.js'));
    });
    after(async () => { await fx?.teardown(); });

    test('only the super admin can read, change or import', async () => {
        for (const [method, url, body] of [['GET', '/v1/food/admin/env'], ['PUT', '/v1/food/admin/env', { FIREBASE_API_KEY: 'x' }], ['POST', '/v1/food/admin/env/import']]) {
            const asFranchise = await fx.call(method, url, fx.F.A.adminToken, body);
            assert.equal(asFranchise.status, 403, `${method} ${url} franchise admin`);
            const asManager = await fx.call(method, url, fx.F.A.managerToken, body);
            assert.equal(asManager.status, 403, `${method} ${url} store manager`);
            const anon = await fx.call(method, url, null, body);
            assert.equal(anon.status, 401, `${method} ${url} anonymous`);
        }
    });

    test('lists Cloudinary and Firebase; a .env value under the older name shows', async () => {
        const res = await fx.call('GET', '/v1/food/admin/env', fx.SA);
        assert.equal(res.status, 200);
        const data = res.body.data;
        for (const key of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET', 'FIREBASE_SERVICE_ACCOUNT', 'FIREBASE_API_KEY', 'VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_VAPID_KEY', 'SMS_INDIA_HUB_API_KEY', 'EMAIL_PASS', 'RAZORPAY_MODE', 'USE_DEFAULT_OTP']) {
            assert.ok(data[key], key);
        }
        assert.equal(data.VITE_FIREBASE_APP_ID.value, '1:123456789:web:abcdef');
        assert.equal(data.FIREBASE_APP_ID.value, '1:123456789:web:abcdef');
        assert.equal(data.CLOUDINARY_CLOUD_NAME.isOverridden, false);
        // what stays in the .env is edited on the server .env endpoint, not here
        assert.ok(!data.MONGODB_URI);
    });

    test('values are saved encrypted; the super admin sees them; empty removes the saved value', async () => {
        const res = await fx.call('PUT', '/v1/food/admin/env', fx.SA, { CLOUDINARY_API_KEY: 'key-1234567890', CLOUDINARY_API_SECRET: 'super-secret-value-9876' });
        assert.equal(res.status, 200);
        assert.equal(res.body.data.CLOUDINARY_API_SECRET.value, 'super-secret-value-9876');
        assert.equal(res.body.data.CLOUDINARY_API_SECRET.isOverridden, true);
        const stored = await EnvSetting.findOne({ key: 'CLOUDINARY_API_SECRET' }).lean();
        assert.ok(stored.value.startsWith('gcm:') && !stored.value.includes('super-secret'));
        const { config } = await import('../src/config/env.js');
        assert.equal(config.cloudinaryApiKey, 'key-1234567890'); // used at once, no restart
        // an empty value removes the saved one
        const clear = await fx.call('PUT', '/v1/food/admin/env', fx.SA, { CLOUDINARY_API_SECRET: '' });
        assert.equal(clear.status, 200);
        assert.equal(clear.body.data.CLOUDINARY_API_SECRET.isOverridden, false);
        assert.equal(await EnvSetting.findOne({ key: 'CLOUDINARY_API_SECRET' }).lean(), null);
    });

    test('the web-app Firebase names and the server names stay the same', async () => {
        const res = await fx.call('PUT', '/v1/food/admin/env', fx.SA, { VITE_FIREBASE_API_KEY: 'AIza-web-key' });
        assert.equal(res.status, 200);
        assert.equal(res.body.data.FIREBASE_API_KEY.value, 'AIza-web-key');
        const { getPublicEnv } = await import('../src/modules/food/admin/services/envSettings.service.js');
        assert.equal(getPublicEnv().FIREBASE_API_KEY, 'AIza-web-key');
    });

    test('the Firebase service account must be the real JSON file', async () => {
        for (const bad of ['not json', '{"project_id":"x"}', '[]']) {
            const res = await fx.call('PUT', '/v1/food/admin/env', fx.SA, { FIREBASE_SERVICE_ACCOUNT: bad });
            assert.equal(res.status, 400, bad);
        }
        const pretty = JSON.stringify(SERVICE_ACCOUNT, null, 2); // pasted from the downloaded file, line breaks and all
        const ok = await fx.call('PUT', '/v1/food/admin/env', fx.SA, { FIREBASE_SERVICE_ACCOUNT: pretty });
        assert.equal(ok.status, 200, JSON.stringify(ok.body));
        const { config } = await import('../src/config/env.js');
        assert.equal(JSON.parse(config.firebaseServiceAccount).client_email, SERVICE_ACCOUNT.client_email);
        assert.ok(!config.firebaseServiceAccount.includes('\n')); // stored as one line
    });

    test('server .env: only the super admin; secrets masked; ENV_ENCRYPTION_KEY read-only; unknown keys refused', async () => {
        assert.equal((await fx.call('GET', '/v1/food/admin/env/server', fx.F.A.adminToken)).status, 403);
        const res = await fx.call('GET', '/v1/food/admin/env/server', fx.SA);
        assert.equal(res.status, 200);
        assert.equal(res.body.data.MONGODB_URI.isSecret, true);
        assert.equal(res.body.data.MONGODB_URI.value, '');
        assert.equal(res.body.data.MONGODB_URI.secretValue, undefined, 'revealed only on request');
        assert.equal((await fx.call('PUT', '/v1/food/admin/env/server', fx.SA, { ENV_ENCRYPTION_KEY: 'x' })).status, 400);
        assert.equal((await fx.call('PUT', '/v1/food/admin/env/server', fx.SA, { NOT_A_KEY: 'x' })).status, 400);
        assert.equal((await fx.call('PUT', '/v1/food/admin/env/server', fx.SA, { PORT: '99999' })).status, 400);
    });

    test('the apps get the public Firebase settings, and nothing secret', async () => {
        const set = await fx.call('PUT', '/v1/food/admin/env', fx.SA, { FIREBASE_API_KEY: 'AIzaPublicKey', FIREBASE_PROJECT_ID: 'demo-proj', FIREBASE_VAPID_KEY: 'BVapid' });
        assert.equal(set.status, 200);
        const pub = await fx.call('GET', '/v1/food/public/env', null);
        assert.equal(pub.status, 200);
        assert.equal(pub.body.data.FIREBASE_API_KEY, 'AIzaPublicKey');
        assert.equal(pub.body.data.FIREBASE_APP_ID, '1:123456789:web:abcdef'); // from the .env's older name
        assert.equal(pub.body.data.FIREBASE_VAPID_KEY, 'BVapid');
        const text = JSON.stringify(pub.body);
        for (const secret of ['key-1234567890', 'super-secret', 'PRIVATE KEY', 'svc@demo-proj']) assert.ok(!text.includes(secret), secret);
        // the older address answers the same
        const old = await fx.call('GET', '/v1/env/public', null);
        assert.equal(old.body.data.FIREBASE_API_KEY, 'AIzaPublicKey');
    });

    test('the From address may be a plain email or Name <email>', async () => {
        for (const ok of ['orders@example.com', 'Papa Veg Pizza <orders@example.com>']) {
            assert.equal((await fx.call('PUT', '/v1/food/admin/env', fx.SA, { EMAIL_FROM: ok })).status, 200, ok);
        }
        for (const bad of ['orders', '<orders@example.com', 'a b@example.com']) {
            assert.equal((await fx.call('PUT', '/v1/food/admin/env', fx.SA, { EMAIL_FROM: bad })).status, 400, bad);
        }
    });

    test('reset goes back to the .env value; unknown keys are refused', async () => {
        const reset = await fx.call('PUT', '/v1/food/admin/env', fx.SA, { FIREBASE_API_KEY: null, VITE_FIREBASE_API_KEY: null });
        assert.equal(reset.status, 200);
        assert.equal(await EnvSetting.countDocuments({ key: 'FIREBASE_API_KEY' }), 0);
        const pub = await fx.call('GET', '/v1/food/public/env', null);
        assert.equal(pub.body.data.FIREBASE_API_KEY, undefined);
        const refused = await fx.call('PUT', '/v1/food/admin/env', fx.SA, { MONGODB_URI: 'mongodb://evil', JWT_ACCESS_SECRET: 'x', NOT_A_KEY: 'x' });
        assert.equal(refused.status, 400);
    });

    test('import moves what the .env has into the database, once', async () => {
        const res = await fx.call('POST', '/v1/food/admin/env/import', fx.SA);
        assert.equal(res.status, 200, JSON.stringify(res.body));
        assert.ok(res.body.data.imported.includes('FIREBASE_APP_ID'));
        assert.ok(res.body.data.imported.includes('CLOUDINARY_CLOUD_NAME'));
        assert.ok(!res.body.data.imported.includes('CLOUDINARY_API_KEY')); // already saved above: not overwritten
        assert.equal(item(res.body.data, 'FIREBASE_APP_ID').isOverridden, true);
        const again = await fx.call('POST', '/v1/food/admin/env/import', fx.SA);
        assert.deepEqual(again.body.data.imported, []);
    });
});
