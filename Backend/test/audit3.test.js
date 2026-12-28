// Final security audit (docs/audit3.md): regression tests for what the audit found and fixed, plus a sweep that
// fails when a new route is added without authentication or a role guard.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFixture, mongoose } from './helpers/fixture.js';
import { listRoutes } from './helpers/routes.js';

let fx; let A; let B; let app;
before(async () => {
    fx = await createFixture(); A = fx.F.A; B = fx.F.B;
    ({ default: app } = await import('../src/app.js'));
});
after(async () => { await fx?.teardown(); });

const ok = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.body)); return res.body.data; };
const reviewed = JSON.parse(readFileSync(new URL('./fixtures/reviewed-routes.json', import.meta.url), 'utf8'));

describe('route sweep: every route is guarded, or reviewed as public / sign-in-only', () => {
    test('routes without authMiddleware are exactly the reviewed public ones', () => {
        const open = listRoutes(app).filter((r) => !r.auth).map((r) => `${r.method} ${r.path}`).sort();
        const unexpected = open.filter((r) => !reviewed.publicRoutes.includes(r));
        assert.deepEqual(unexpected, [], 'new route without authMiddleware: review it, then add it to test/fixtures/reviewed-routes.json');
        const gone = reviewed.publicRoutes.filter((r) => !open.includes(r));
        assert.deepEqual(gone, [], 'a reviewed public route is now guarded or removed: update the list');
    });
    test('every signed-in route has a role guard, except the reviewed sign-in-only ones', () => {
        const routes = listRoutes(app).filter((r) => r.auth && !r.roles.length && !r.other.length).map((r) => `${r.method} ${r.path}`).sort();
        assert.deepEqual(routes.filter((r) => !reviewed.authOnlyRoutes.includes(r)), [], 'new route with authMiddleware but no role guard');
        assert.deepEqual(reviewed.authOnlyRoutes.filter((r) => !routes.includes(r)), []);
    });
    test('the routes of Features 1-6 are all behind authMiddleware and a role guard', () => {
        const mine = /^\/api\/v1\/(food\/store\/|tasks|store\/|admin\/dashboard|complaints|store-performance|operating-hours|stores\/:id\/(hours|status|performance)|store-pricing|bulk-price-update|copy-pricing|price-history|orders$|inventory$|reviews$|users$|food\/zones(?!\/public)|food\/franchise(?!-inquiry))/;
        const rows = listRoutes(app).filter((r) => mine.test(r.path));
        assert.ok(rows.length > 150, `found ${rows.length}`);
        for (const r of rows) {
            assert.ok(r.auth, `${r.method} ${r.path} has no authMiddleware`);
            assert.ok(r.roles.length > 0 || r.other.length > 0, `${r.method} ${r.path} has no role guard`);
        }
    });
});

describe('H: a store manager cannot touch their own manager account through the staff endpoints', () => {
    let kitchen;
    before(async () => {
        const k = await fx.call('POST', '/v1/food/store/staff', A.managerToken, {
            fullName: 'Kit Chen', email: `kit${fx.ts}@example.invalid`, phone: `7${String(fx.ts).slice(-9)}`, password: 'Passw0rd!Strong9', role: 'Pizza Maker',
        });
        assert.equal(k.status, 201, JSON.stringify(k.body));
        // new kitchen staff wait for the franchise admin's approval before they can be managed
        const ap = await fx.call('PATCH', `/v1/staff-approvals/${k.body.data._id}/approve`, A.adminToken, {});
        assert.equal(ap.status, 200, JSON.stringify(ap.body));
        kitchen = { id: k.body.data._id, userId: String(k.body.data.userId) };
    });
    const S = '/v1/food/store/staff';
    test('the manager\'s own record is 404 for read, edit, status, shift, leave and delete', async () => {
        for (const target of [A.managerId]) {
            assert.equal((await fx.call('GET', `${S}/${target}`, A.managerToken)).status, 404, 'get');
            assert.equal((await fx.call('PATCH', `${S}/${target}`, A.managerToken, { role: 'Baker' })).status, 404, 'edit/demote');
            assert.equal((await fx.call('PATCH', `${S}/${target}/status`, A.managerToken, { status: 'Suspended' })).status, 404, 'suspend');
            assert.equal((await fx.call('PATCH', `${S}/${target}/shift`, A.managerToken, { shiftId: 'Night' })).status, 404, 'shift');
            assert.equal((await fx.call('PATCH', `${S}/${target}/leave`, A.managerToken, { leaveType: 'x', startDate: '2030-01-01', endDate: '2030-01-02' })).status, 404, 'leave');
            assert.equal((await fx.call('DELETE', `${S}/${target}`, A.managerToken)).status, 404, 'delete');
        }
        const users = mongoose.connection.collection('users');
        const u = await users.findOne({ _id: new mongoose.Types.ObjectId(String(A.managerUserId)) });
        assert.ok(u && u.isActive !== false, 'the manager account is untouched');
        assert.equal(await mongoose.connection.collection('storemanagers').countDocuments({ _id: new mongoose.Types.ObjectId(A.managerId) }), 1);
    });
    test('the staff list shows kitchen staff only', async () => {
        const list = ok(await fx.call('GET', S, A.managerToken));
        assert.deepEqual(list.map((s) => s._id), [kitchen.id]);
    });
    test('kitchen staff of the store can still be managed; another store\'s cannot', async () => {
        ok(await fx.call('PATCH', `${S}/${kitchen.id}/status`, A.managerToken, { status: 'Suspended' }));
        ok(await fx.call('PATCH', `${S}/${kitchen.id}/shift`, A.managerToken, { shiftId: 'Evening' }));
        assert.equal((await fx.call('PATCH', `${S}/${kitchen.id}/status`, B.managerToken, { status: 'Active' })).status, 404);
        assert.equal((await fx.call('DELETE', `${S}/${kitchen.id}`, B.managerToken)).status, 404);
        ok(await fx.call('DELETE', `${S}/${kitchen.id}`, A.managerToken));
    });
});

describe('H: uploads have size and count limits', () => {
    const post = (files, size = 1024) => {
        let req = fx.api.post(`/api/v1/store-approvals/${A.storeId}/documents`).set(fx.bearer(A.adminToken));
        for (let i = 0; i < files; i++) req = req.attach(`doc${i}`, Buffer.alloc(size, 1), { filename: `d${i}.pdf`, contentType: 'application/pdf' });
        return req;
    };
    test('too many files is a 400, an oversized file is a 413 (not a crash)', async () => {
        const many = await post(21);
        assert.equal(many.status, 400, JSON.stringify(many.body));
        const big = await post(1, 51 * 1024 * 1024);
        assert.equal(big.status, 413, JSON.stringify(big.body));
        assert.match(big.body.error, /too large/i);
    });
    test('the same limits apply to store manager creation', async () => {
        const res = await fx.api.post('/api/v1/store-managers').set(fx.bearer(A.adminToken))
            .field('name', 'X').attach('profileImageFile', Buffer.alloc(51 * 1024 * 1024, 1), { filename: 'big.png', contentType: 'image/png' });
        assert.equal(res.status, 413);
    });
});

describe('Truecaller login stays closed until the signature is really verified', () => {
    test('no payload logs anyone in', async () => {
        for (const path of ['/v1/auth/user/verify-truecaller', '/v1/food/auth/user/verify-truecaller']) {
            const res = await fx.call('POST', path, null, { payload: { phone: '+919999999999', firstName: 'Mallory' } });
            assert.equal(res.status, 501, JSON.stringify(res.body));
            assert.ok(!JSON.stringify(res.body).includes('accessToken'));
        }
        assert.equal(await mongoose.connection.collection('users').countDocuments({ mobile: '919999999999' }), 0, 'no account was created');
    });
});

describe('public store and offers (customer app)', () => {
    test('a store shows only public fields; unknown, malformed and unapproved stores are 404', async () => {
        const s = ok(await fx.call('GET', `/v1/food/stores/${A.storeId}`));
        assert.deepEqual(Object.keys(s).sort(), ['_id', 'address', 'city', 'isOpen', 'latitude', 'longitude', 'phone', 'pincode', 'state', 'storeId', 'storeName', 'zoneId']);
        assert.equal(s.storeName, 'TEST STORE A');
        assert.equal((await fx.call('GET', `/v1/food/stores/${new mongoose.Types.ObjectId()}`)).status, 404);
        assert.equal((await fx.call('GET', '/v1/food/stores/not-an-id')).status, 404);
        await fx.models.FoodStore.updateOne({ _id: B.storeId }, { $set: { approvalStatus: 'Pending' } });
        assert.equal((await fx.call('GET', `/v1/food/stores/${B.storeId}`)).status, 404);
        await fx.models.FoodStore.updateOne({ _id: B.storeId }, { $set: { approvalStatus: 'Approved', isActive: false } });
        assert.equal((await fx.call('GET', `/v1/food/stores/${B.storeId}`)).status, 404);
        await fx.models.FoodStore.updateOne({ _id: B.storeId }, { $set: { isActive: true } });
        assert.equal((await fx.call('GET', '/v1/food/stores/resolve?lat=1&lng=1')).status, 200, 'resolve is still reachable (not shadowed by :id)');
    });
    test('offers: only coupons a customer may use now', async () => {
        // /v1/food/offers/public reads the super admin's coupons (FoodCoupon, settings/models/foodCoupon.model.js)
        const day = 86400000;
        const base = { couponType: 'Percentage', value: 10, status: 'active', isActive: true, startDate: new Date(Date.now() - day), endDate: new Date(Date.now() + 30 * day) };
        const rows = [
            { code: 'LIVE10', title: '10% OFF', ...base },
            { code: 'OFF', title: 'Switched off', ...base, isActive: false },
            { code: 'PAUSED', title: 'Disabled', ...base, status: 'disabled' },
            { code: 'OLD', title: 'Expired', ...base, endDate: new Date(Date.now() - day) },
            { code: 'SOON', title: 'Not yet', ...base, startDate: new Date(Date.now() + day) },
            { code: 'USEDUP', title: 'Used up', ...base, usageLimit: 1, usageCount: 1 },
            { code: 'ONLYB', title: 'Store B only', ...base, storeIds: [B.storeId] },
            { code: 'BOGO', title: 'Not a discount the cart can price', ...base, couponType: 'Buy One Get One' },
        ];
        const { FoodCoupon } = await import('../src/modules/food/settings/models/foodCoupon.model.js');
        await FoodCoupon.insertMany(rows);
        const codes = async (q = '') => ok(await fx.call('GET', `/v1/food/offers/public${q}`)).allOffers.map((o) => o.couponCode).sort();
        // without a store: global coupons only; with one: global plus that store's own coupons
        assert.deepEqual(await codes(), ['LIVE10']);
        assert.deepEqual(await codes(`?storeId=${A.storeId}`), ['LIVE10']);
        assert.deepEqual(await codes(`?storeId=${B.storeId}`), ['LIVE10', 'ONLYB']);
        // display fields only: no franchise / store ids, usage counts, createdBy or audit fields
        const [live] = ok(await fx.call('GET', '/v1/food/offers/public')).allOffers;
        assert.deepEqual(Object.keys(live).sort(), ['_id', 'couponCode', 'customerScope', 'description', 'discountType', 'discountValue', 'endDate', 'id', 'maxDiscount', 'minOrderValue', 'startDate', 'status', 'title']);
        assert.deepEqual([live.title, live.discountType, live.discountValue, live.status, live.customerScope], ['10% OFF', 'percentage', 10, 'active', 'all']);
        const text = JSON.stringify(ok(await fx.call('GET', `/v1/food/offers/public?storeId=${B.storeId}`)));
        for (const leak of [B.storeId, A.franchiseId, 'createdBy', 'usageCount', 'usedCount', 'createdAt', 'updatedAt', 'storeIds', 'franchiseIds', 'Super Admin']) assert.ok(!text.includes(leak), `leaked ${leak}`);
    });
});

describe('delivery partner tokens on sign-in-only routes', () => {
    test('a partner cannot rewrite a profile through the generic profile route', async () => {
        const rider = await fx.partner();
        const res = await fx.call('PUT', '/v1/auth/profile/personal', rider.token, { phone: '9000000099', firstName: 'X' });
        assert.ok(res.status >= 400, JSON.stringify(res.body));
        assert.equal(await mongoose.connection.collection('users').countDocuments({ mobile: '9000000099' }), 0);
    });
});

// Reviewed public routes added after the audit (docs/audit3.md, "Checked, no issue found")
describe('reviewed public routes: landing page and franchise inquiry', () => {
    test('the landing page shows the saved text and live counts only', async () => {
        const res = await fx.call('GET', '/v1/settings/landing-page/public');
        const d = ok(res);
        assert.deepEqual(Object.keys(d).sort(), ['content', 'live']);
        assert.deepEqual(Object.keys(d.live).sort(), ['cities', 'combos', 'products', 'rating', 'stores']);
        for (const v of Object.values(d.live).filter((x) => x !== null)) assert.ok(typeof v === 'number' || typeof v === 'object');
        assert.ok(!/updatedByName|password|email|phone/i.test(JSON.stringify(d.live)));
        assert.equal(res.body.data.updatedByName, undefined, 'who saved it is for the super admin only');
    });
    test('a franchise inquiry stores the form fields only and answers with a reference', async () => {
        const { FranchiseInquiry } = await import('../src/modules/food/franchiseInquiry/models/franchiseInquiry.model.js');
        const body = {
            name: 'Ravi Kumar', phone: '9876543210', email: 'ravi@example.com', city: 'Indore',
            status: 'approved', adminNotes: 'planted', handledByName: 'me', reference: 'FR-MINE', _id: '0123456789abcdef01234567',
        };
        const d = ok(await fx.call('POST', '/v1/food/franchise-inquiry', null, body), 201);
        assert.deepEqual(Object.keys(d), ['reference']);
        assert.notEqual(d.reference, 'FR-MINE');
        const row = await FranchiseInquiry.findOne({ reference: d.reference }).lean();
        assert.equal(row.status, 'new');
        assert.equal(row.adminNotes || '', '');
        assert.equal(row.handledByName || '', '');
        assert.notEqual(String(row._id), body._id);
        ok(await fx.call('POST', '/v1/franchise-inquiry', null, { ...body, email: 'ravi2@example.com' }), 201);
    });
    test('a franchise inquiry is validated, and operator objects are refused', async () => {
        const good = { name: 'Ravi Kumar', phone: '9876543210', email: 'ravi@example.com', city: 'Indore' };
        for (const bad of [{}, { ...good, phone: '12345' }, { ...good, email: 'x' }, { ...good, name: { $ne: '' } }, { ...good, city: ['Indore'] }]) {
            assert.equal((await fx.call('POST', '/v1/food/franchise-inquiry', null, bad)).status, 400, JSON.stringify(bad));
        }
    });
    test('the inquiry list stays super admin only', async () => {
        assert.equal((await fx.call('GET', '/v1/food/admin/franchise-inquiries', null)).status, 401);
        assert.equal((await fx.call('GET', '/v1/food/admin/franchise-inquiries', A.customerToken)).status, 403);
        assert.equal((await fx.call('GET', '/v1/food/admin/franchise-inquiries', A.adminToken)).status, 403);
        ok(await fx.call('GET', '/v1/food/admin/franchise-inquiries', fx.SA));
    });
});
