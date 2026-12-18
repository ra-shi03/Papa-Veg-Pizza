// Continue with Truecaller (customers). The callback body is never trusted: the phone number only counts when
// Truecaller's own profile server confirms the access token. Each attempt can be collected once.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.TRUECALLER_APP_KEY = 'T0testPartnerKey123456';
process.env.TRUECALLER_START_MAX = '1000'; // this file starts many attempts from one address
const { createFixture } = await import('./helpers/fixture.js');

const PROFILE_URL = 'https://profile4-noneu.truecaller.com/v1/default';
const GOOD_TOKEN = 'a1-good-access-token';

describe('truecaller login', () => {
    let fx; let A; let User; let Profile; let WelcomeScreen; let config; let realFetch; let fetched;
    const ok = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.body)); return res.body.data; };
    const start = async () => ok(await fx.call('POST', '/v1/food/auth/user/truecaller/start', null, {}));
    const callback = (body) => fx.call('POST', '/auth/truecaller/callback', null, body);
    // the answer is worked out after the callback has replied, so check the way the page does: ask and wait for it
    const status = (nonce) => fx.call('GET', `/v1/food/auth/user/truecaller/status/${nonce}${String(nonce).includes('?') ? '' : '?wait=5'}`, null);
    let profile;

    before(async () => {
        fx = await createFixture(); A = fx.F.A;
        ({ User } = await import('../src/core/users/models/user.model.js'));
        ({ Profile } = await import('../src/core/users/models/profile.model.js'));
        ({ WelcomeScreen } = await import('../src/modules/food/settings/models/welcomeScreen.model.js'));
        ({ config } = await import('../src/config/env.js'));
        realFetch = globalThis.fetch;
        // Truecaller's profile server: only our good token is accepted
        globalThis.fetch = async (url, opts = {}) => {
            fetched.push(String(url));
            const token = String(opts.headers?.Authorization || '').replace('Bearer ', '');
            if (String(url) !== PROFILE_URL || token !== GOOD_TOKEN) return new Response('{}', { status: 401 });
            return new Response(JSON.stringify(profile), { status: 200, headers: { 'content-type': 'application/json' } });
        };
    });
    after(async () => { globalThis.fetch = realFetch; await fx?.teardown(); });
    const reset = () => { fetched = []; profile = { name: { first: 'Asha', last: 'Verma' }, phoneNumbers: [919812340001] }; };

    test('start gives the link that opens Truecaller and a one-time nonce', async () => {
        reset();
        const s = await start();
        assert.match(s.nonce, /^[0-9a-f-]{36}$/);
        assert.ok(s.deepLink.startsWith('truecallersdk://truesdk/web_verify?'));
        const q = new URL(s.deepLink.replace('truecallersdk://', 'https://x/')).searchParams;
        assert.equal(q.get('requestNonce'), s.nonce);
        assert.equal(q.get('partnerKey'), 'T0testPartnerKey123456');
        assert.ok(q.get('partnerName'));
        assert.equal((await status(`${s.nonce}?wait=0`)).body.data.status, 'pending');
    });

    test('the server holds the check until the customer answers (no polling storm), on its own rate limit', async () => {
        reset();
        profile.phoneNumbers = [919812340055];
        const { nonce } = await start();
        const t0 = Date.now();
        const waiting = status(`${nonce}?wait=8`);
        setTimeout(() => callback({ requestId: nonce, accessToken: GOOD_TOKEN, endpoint: PROFILE_URL }).then(() => {}), 500); // supertest sends only when awaited
        const res = await waiting;
        assert.equal(res.status, 200, JSON.stringify(res.body));
        assert.equal(res.body.data.status, 'verified');
        assert.ok(Date.now() - t0 < 4000, 'answered soon after the callback, not after the whole wait');

        // nobody answers: it comes back pending after the wait
        const idle = await start();
        const t1 = Date.now();
        assert.equal((await status(`${idle.nonce}?wait=1`)).body.data.status, 'pending');
        assert.ok(Date.now() - t1 >= 900);

        // many checks of one attempt do not touch the OTP / login allowance of the same visitor
        for (let i = 0; i < 25; i += 1) await status(`${idle.nonce}?wait=0`);
        const otp = await fx.call('POST', '/v1/food/auth/user/send-otp', null, { phone: '9812340099' });
        assert.notEqual(otp.status, 429, 'OTP login still allowed after many Truecaller checks');
    });

    test('refused when no app key is saved, or the super admin turned it off', async () => {
        config.truecallerAppKey = '';
        assert.equal((await fx.call('POST', '/v1/food/auth/user/truecaller/start', null, {})).status, 400);
        config.truecallerAppKey = 'T0testPartnerKey123456';
        await WelcomeScreen.findOneAndUpdate({}, { enableTruecaller: false }, { upsert: true });
        try {
            const off = await fx.call('POST', '/v1/food/auth/user/truecaller/start', null, {});
            assert.equal(off.status, 400);
            assert.match(off.body.error, /turned off/);
        } finally {
            await WelcomeScreen.updateOne({}, { enableTruecaller: true });
        }
    });

    test('a new customer: Truecaller confirms the number, the login is collected once', async () => {
        reset();
        const { nonce } = await start();
        assert.equal((await callback({ requestId: nonce, accessToken: GOOD_TOKEN, endpoint: PROFILE_URL })).status, 200);

        const login = ok(await status(nonce));
        assert.deepEqual(fetched, [PROFILE_URL]);
        assert.equal(login.status, 'verified');
        assert.ok(login.accessToken && login.refreshToken);
        assert.equal(login.user.mobile, '9812340001');
        assert.equal(login.isNewUser, true);
        assert.equal(login.nextStep, 'PROFILE'); // no email yet: the profile step follows, with the name already filled
        const saved = await Profile.findOne({ userId: login.user.id }).lean();
        assert.equal(saved.firstName, 'Asha');
        assert.equal(saved.lastName, 'Verma');
        // the token is a real customer session
        assert.equal((await fx.call('GET', '/v1/food/user/wallet/me', login.accessToken)).status, 200);

        const again = await status(nonce);
        assert.equal(again.status, 401, 'the same attempt cannot be collected twice');
    });

    test('an existing customer signs in to their own account', async () => {
        reset();
        await User.updateOne({ _id: A.customerId }, { $set: { mobile: '9812345678' } });
        profile.phoneNumbers = [919812345678];
        const { nonce } = await start();
        await callback({ requestId: nonce, accessToken: GOOD_TOKEN, endpoint: PROFILE_URL });
        const login = ok(await status(nonce));
        assert.equal(login.user.id, String(A.customerId));
        assert.equal(login.isNewUser, false);
    });

    test('a made-up access token is refused by Truecaller: nobody is signed in', async () => {
        reset();
        const { nonce } = await start();
        // the caller also claims a phone number: ignored
        await callback({ requestId: nonce, accessToken: 'forged', endpoint: PROFILE_URL, phone: '9999999999', phoneNumber: '9999999999' });
        const res = await status(nonce);
        assert.equal(res.status, 401);
        assert.equal(await User.countDocuments({ mobile: '9999999999' }), 0);
    });

    test('an address that is not Truecaller\'s is never contacted', async () => {
        for (const endpoint of ['https://evil.example.com/v1/default', 'http://profile4-noneu.truecaller.com/v1/default', 'https://truecaller.com.evil.io/x', 'https://127.0.0.1/x', 'not a url', undefined]) {
            reset();
            const { nonce } = await start();
            assert.equal((await callback({ requestId: nonce, accessToken: GOOD_TOKEN, endpoint })).status, 200);
            assert.equal((await status(nonce)).status, 401, String(endpoint));
            assert.deepEqual(fetched, [], String(endpoint));
        }
    });

    test('the customer said no, or the number is not Indian', async () => {
        reset();
        const a = await start();
        await callback({ requestId: a.nonce, status: 'user_rejected' });
        const rejected = await status(a.nonce);
        assert.equal(rejected.status, 401);
        assert.match(rejected.body.error, /mobile number/);

        profile.phoneNumbers = [14155550123];
        const b = await start();
        await callback({ requestId: b.nonce, accessToken: GOOD_TOKEN, endpoint: PROFILE_URL });
        assert.match((await status(b.nonce)).body.error, /Indian/);
    });

    test('a callback for an unknown, expired or already settled attempt does nothing', async () => {
        reset();
        assert.equal((await callback({ requestId: 'f'.repeat(36), accessToken: GOOD_TOKEN, endpoint: PROFILE_URL })).status, 200);
        assert.equal((await callback({})).status, 200);
        assert.equal((await callback({ requestId: ['x'], accessToken: 1 })).status, 200);
        assert.deepEqual(fetched, []);
        const { nonce } = await start();
        await callback({ requestId: nonce, accessToken: GOOD_TOKEN, endpoint: PROFILE_URL });
        await new Promise((r) => setTimeout(r, 300)); // the number is settled (collecting it would use it up)
        profile.phoneNumbers = [919000000002];
        await callback({ requestId: nonce, accessToken: GOOD_TOKEN, endpoint: PROFILE_URL }); // a second post cannot swap the number
        await new Promise((r) => setTimeout(r, 300));
        assert.equal(ok(await status(nonce)).user.mobile, '9812340001');
    });

    test('Truecaller\'s first call ("flow_invoked") only says the sheet opened: the customer can still continue', async () => {
        reset();
        const { nonce } = await start();
        assert.equal((await callback({ requestId: nonce, status: 'flow_invoked' })).status, 200);
        assert.equal((await status(`${nonce}?wait=0`)).body.data.status, 'pending', 'not failed, not signed in');
        // unknown notes without a token are not answers either
        await callback({ requestId: nonce, status: 'something_new' });
        assert.equal((await status(`${nonce}?wait=0`)).body.data.status, 'pending');
        // then the customer taps Continue
        await callback({ requestId: nonce, accessToken: GOOD_TOKEN, endpoint: PROFILE_URL });
        assert.equal(ok(await status(nonce)).status, 'verified');
        // and "Use another mobile number" after the handshake is a no
        const b = await start();
        await callback({ requestId: b.nonce, status: 'flow_invoked' });
        await callback({ requestId: b.nonce, status: 'user_rejected' });
        assert.equal((await status(b.nonce)).status, 401);
    });

    test('the callback answers within moments even when Truecaller\'s profile server is slow (it must reply within 3 s)', async () => {
        reset();
        const { nonce } = await start();
        const fast = globalThis.fetch;
        globalThis.fetch = async (url, opts) => { await new Promise((r) => setTimeout(r, 1500)); return fast(url, opts); };
        try {
            const t0 = Date.now();
            assert.equal((await callback({ requestId: nonce, accessToken: GOOD_TOKEN, endpoint: PROFILE_URL })).status, 200);
            assert.ok(Date.now() - t0 < 700, `replied in ${Date.now() - t0} ms`);
            assert.equal(ok(await status(nonce)).status, 'verified', 'the work still finishes after the reply');
        } finally {
            globalThis.fetch = fast;
        }
    });

    test('a deactivated customer is not signed in', async () => {
        reset();
        profile.phoneNumbers = [919812340001];
        await User.updateOne({ mobile: '9812340001' }, { $set: { isActive: false } });
        const { nonce } = await start();
        await callback({ requestId: nonce, accessToken: GOOD_TOKEN, endpoint: PROFILE_URL });
        const res = await status(nonce);
        assert.ok([401, 403].includes(res.status), JSON.stringify(res.body));
        assert.match(res.body.error, /deactivated/);
    });

    test('bad nonces are refused; the old "trust the phone" shortcut stays closed', async () => {
        assert.equal((await status('short')).status, 400);
        assert.equal((await status('x'.repeat(40) + '!')).status, 400);
        const before = await User.countDocuments({});
        const old = await fx.call('POST', '/v1/food/auth/user/verify-truecaller', null, { payload: { phone: '9000000001' } });
        assert.equal(old.status, 501);
        assert.equal(await User.countDocuments({}), before);
    });
});
