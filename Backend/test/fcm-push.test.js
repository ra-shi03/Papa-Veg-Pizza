// Push notifications (web and mobile): only real tokens are saved, a bad payload never wipes a user's devices,
// and the test push says what happened instead of always answering "sent".
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture } from './helpers/fixture.js';
import { isPlausibleFcmToken, maskFcmToken } from '../src/utils/fcmToken.js';

const REAL_WEB = 'fS9QD95XVpWuzmtpxOoKK2:APA91bEbEOZimrSMvuDffw_QcM3M1kf84qTF4sOwzD1JPz6TYR-KbmTnvnsT6vZgYB3kiS0IztSfWl1-cYEc1r_S1hsBZfGh1SQl3QmfFEjTV9t5AgqkZak';
const REAL_MOBILE = 'ezw86h-yVvXrVItFnSd2La:APA91bEhmOwU82yBb4zlSjV6OvDIZhYMIItvr2cFJsuqD6cfRS6z2wcvhsZYYL-4TG9dndsRjbpAHyLbxtzfsCScS54hR3HHvQxn4pJ9oTm6jzDauZ8McRw';

describe('fcm push', () => {
    let fx; let buildMessagePayload; let shouldRemoveTokenFromError;
    before(async () => {
        fx = await createFixture();
        ({ buildMessagePayload, shouldRemoveTokenFromError } = await import('../src/core/notifications/firebase.service.js'));
    });
    after(async () => { await fx?.teardown(); });

    test('token check: real tokens pass, placeholders do not', () => {
        assert.equal(isPlausibleFcmToken(REAL_WEB), true);
        for (const bad of ['<device FCM token>', '<real FCM token>', '', null, 'short', 'has space ' + REAL_WEB]) {
            assert.equal(isPlausibleFcmToken(bad), false, String(bad));
        }
        assert.ok(!maskFcmToken(REAL_WEB).includes(REAL_WEB.slice(10, 40)));
    });

    test('message carries notification + data for web, android and iOS', () => {
        const m = buildMessagePayload({ title: 'Hi', body: 'There', data: { type: 'test', link: '/x' } }, REAL_WEB);
        assert.equal(m.notification.title, 'Hi');
        assert.equal(m.data.link, '/x');
        assert.equal(m.webpush.notification.title, 'Hi');
        assert.equal(m.android.priority, 'high');
        assert.equal(m.apns.headers['apns-priority'], '10');
        assert.equal(m.apns.payload.aps.sound, 'default');
    });

    test('only a dead TOKEN is removed, never because the message was bad', () => {
        const res = (status) => ({ status });
        assert.equal(shouldRemoveTokenFromError({ error: { message: 'Requested entity was not found.' } }, res(404)), true);
        assert.equal(shouldRemoveTokenFromError({ error: { message: 'x', details: [{ errorCode: 'UNREGISTERED' }] } }, res(400)), true);
        assert.equal(shouldRemoveTokenFromError({ error: { message: 'The registration token is not a valid FCM registration token', status: 'INVALID_ARGUMENT' } }, res(400)), true);
        assert.equal(shouldRemoveTokenFromError({ error: { message: 'Invalid value at message.notification.image', status: 'INVALID_ARGUMENT' } }, res(400)), false);
        assert.equal(shouldRemoveTokenFromError({ error: { message: 'Internal error' } }, res(500)), false);
    });

    test('saving: a placeholder is refused, real web and mobile tokens are saved', async () => {
        const t = fx.F.A.customerToken;
        const bad = await fx.call('POST', '/v1/fcm-tokens/mobile/save', t, { token: '<real mobile FCM token>' });
        assert.equal(bad.status, 400);
        const bad2 = await fx.call('POST', '/v1/fcm-tokens/save', t, { token: '<device FCM token>' });
        assert.equal(bad2.status, 400);
        assert.equal((await fx.call('POST', '/v1/fcm-tokens/save', t, { token: REAL_WEB, platform: 'web' })).status, 200);
        assert.equal((await fx.call('POST', '/v1/fcm-tokens/mobile/save', t, { token: REAL_MOBILE })).status, 200);
    });

    test('test push: says so when no device is saved, and reports Firebase failures instead of "sent"', async () => {
        const t = fx.F.B.customerToken;
        const none = await fx.call('POST', '/v1/fcm-tokens/test', t, {});
        assert.equal(none.status, 404);
        assert.match(none.body.message, /No device token/);

        const a = fx.F.A.customerToken;
        const r = await fx.call('POST', '/v1/fcm-tokens/test', a, {});
        // no Firebase service account in the test environment: the answer is a clear failure listing both devices
        assert.equal(r.status, 502);
        assert.equal(r.body.data.devices, 2);
        assert.equal(r.body.success, false);
        assert.ok(!JSON.stringify(r.body).includes(REAL_WEB));
    });
});
