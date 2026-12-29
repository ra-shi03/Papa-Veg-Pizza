// Delivery partner approval by the franchise admin; the super admin reads and may block / unblock any rider.
//   franchise admin: join requests, verification details, approve, reject, suspend, activate for riders in its scope
//                    (claimed by it, or unclaimed and near one of its stores); anyone else's rider -> 404
//   first claim: the first franchise to approve a pending rider claims it (franchiseId, approvedBy, approvedAt);
//                then only that franchise (and the super admin, read only) sees it, and dispatch keeps it to that franchise
//   super admin: full detail and documents; approve / reject -> 403; suspend (block) / activate (unblock) any rider
// Store A (franchise A) and store B2 (franchise B) are both in Indore; store B (franchise B) is in Delhi.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, mongoose, PAYOUT } from './helpers/fixture.js';

let fx; let A; let B; let B2; let mgrB2; let staffA;
const R = {};
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const point = (lat, lng) => ({ type: 'Point', coordinates: [lng, lat] });
const INDORE = { lat: 22.7196, lng: 75.8577 };
const ok = (res, status = 200) => {
    assert.equal(res.status, status, JSON.stringify(res.body));
    return res.body.data;
};
const riders = () => mongoose.connection.collection('food_delivery_partners');
const D = '/v1/food/admin/delivery';
const SECRET = {
    aadharNumber: '123456789012', panNumber: 'ABCDE1234F', drivingLicenseNumber: 'MP0920200009876',
    bankAccountNumber: '50100099998888', bankIfscCode: 'HDFC0009999', bankAccountHolderName: 'Holder Person', upiId: 'rider@upi', upiQrCode: 'https://img.example/qr.png',
    fcmTokens: ['push-token-secret'],
};
const DOCS = { profilePhoto: 'https://img.example/selfie.jpg', aadharPhoto: 'https://img.example/aadhar.jpg', panPhoto: 'https://img.example/pan.jpg', drivingLicensePhoto: 'https://img.example/dl.jpg' };

let seq = 0;
async function rider(key, set) {
    const _id = new mongoose.Types.ObjectId();
    await riders().insertOne({ ...PAYOUT,
        _id, name: `Rider ${key}`, phone: `96${String(fx.ts).slice(-6)}${String(++seq).padStart(2, '0')}`, email: `${key}${fx.ts}@rider.example.invalid`,
        address: '12 MG Road', city: 'Indore', state: 'MP', vehicleType: 'bike', vehicleName: 'Activa', vehicleNumber: `MP09AB${1000 + seq}`,
        status: 'pending', availabilityStatus: 'offline', createdAt: new Date(), updatedAt: new Date(), ...set,
    });
    R[key] = String(_id);
}

before(async () => {
    fx = await createFixture(); A = fx.F.A; B = fx.F.B;
    staffA = fx.claim('KITCHEN_STAFF', { franchiseId: A.franchiseId, storeId: A.storeId });
    await fx.models.FoodStore.updateOne({ _id: A.storeId }, { $set: { latitude: INDORE.lat, longitude: INDORE.lng, city: 'Indore', zoneId: null } });
    await fx.models.FoodStore.updateOne({ _id: B.storeId }, { $set: { latitude: 28.6139, longitude: 77.209, city: 'Delhi', zoneId: null } });
    const b2 = await fx.models.FoodStore.collection.insertOne({
        storeName: `B2 Indore ${fx.ts}`, code: `B2${fx.ts}`, phone: '9000000002', address: 'b2', city: 'Indore', state: 'MP', franchiseId: oid(B.franchiseId),
        latitude: INDORE.lat + 0.01, longitude: INDORE.lng, isActive: true, approvalStatus: 'Approved', storeType: 'DELIVERY_CARRYOUT', createdAt: new Date(), updatedAt: new Date(),
    });
    B2 = String(b2.insertedId);
    mgrB2 = fx.claim('STORE_MANAGER', { franchiseId: B.franchiseId, storeId: B2 });

    await rider('near', { ...SECRET, ...DOCS, lastLocation: point(INDORE.lat + 0.005, INDORE.lng), lastLat: INDORE.lat + 0.005, lastLng: INDORE.lng, lastLocationAt: new Date() });
    await rider('cityOnly', { city: ' indore ' });
    await rider('far', { city: 'Mumbai', lastLocation: point(19.076, 72.8777) });
    await rider('shared', { status: 'approved', availabilityStatus: 'online', lastLocation: point(INDORE.lat, INDORE.lng + 0.005), lastLat: INDORE.lat, lastLng: INDORE.lng + 0.005, lastLocationAt: new Date() });
});
after(async () => { await fx?.teardown(); });

const joinIds = async (token) => ok(await fx.call('GET', `${D}/join-requests`, token)).requests.map((r) => String(r._id));
const listIds = async (token) => ok(await fx.call('GET', `${D}/partners`, token)).deliveryPartners.map((r) => String(r._id));

describe('before anyone approves', () => {
    test('a pending rider near stores of two franchises is a join request for both; a far one for neither', async () => {
        for (const token of [A.adminToken, B.adminToken]) {
            const ids = await joinIds(token);
            assert.ok(ids.includes(R.near) && ids.includes(R.cityOnly), 'GPS match and city fallback');
            assert.ok(!ids.includes(R.far));
        }
        assert.ok((await joinIds(fx.SA)).includes(R.far), 'the super admin sees every pending signup');
    });
    test('franchise admin: verification details with the full Aadhaar / PAN / licence numbers and documents, no bank, UPI or push tokens', async () => {
        const d = ok(await fx.call('GET', `${D}/${R.near}`, A.adminToken)).delivery;
        assert.deepEqual([d.name, d.address, d.city, d.vehicleType, d.vehicleName], ['Rider near', '12 MG Road', 'Indore', 'bike', 'Activa']);
        assert.ok(d.phone.startsWith('96') && !d.phone.includes('*'));
        assert.deepEqual([d.aadharNumber, d.panNumber, d.drivingLicenseNumber], ['123456789012', 'ABCDE1234F', 'MP0920200009876']);
        assert.deepEqual([d.profilePhoto, d.aadharPhoto, d.panPhoto, d.drivingLicensePhoto], [DOCS.profilePhoto, DOCS.aadharPhoto, DOCS.panPhoto, DOCS.drivingLicensePhoto]);
        const text = JSON.stringify(d);
        for (const secret of [SECRET.bankAccountNumber, SECRET.bankIfscCode, 'Holder Person', 'rider@upi', 'qr.png', 'push-token-secret']) {
            assert.ok(!text.includes(secret), `leaked ${secret}`);
        }
        assert.ok(!/bank|upi|fcm/i.test(text));
    });
    test('super admin: full detail and documents (bank included); approve and reject stay with the franchise admin (403)', async () => {
        const d = ok(await fx.call('GET', `${D}/${R.near}`, fx.SA)).delivery;
        assert.equal(d.aadharPhoto, DOCS.aadharPhoto);
        assert.equal(d.documents.bankDetails.accountNumber, SECRET.bankAccountNumber);
        for (const [path, body] of [['approve', {}], ['reject', { reason: 'x' }]]) {
            const res = await fx.call('PATCH', `${D}/${R.near}/${path}`, fx.SA, body);
            assert.equal(res.status, 403, path);
            assert.match(res.body.message || res.body.error, /franchise admin/i);
        }
        // blocking a rider that is not approved is a state conflict, not a permission problem
        assert.equal((await fx.call('PATCH', `${D}/${R.near}/suspend`, fx.SA, {})).status, 409);
        assert.equal((await fx.call('PATCH', `${D}/${R.near}`, fx.SA, { status: 'suspended' })).status, 409);
        assert.equal((await riders().findOne({ _id: oid(R.near) })).status, 'pending');
    });
    test('store manager, kitchen staff, rider and customer tokens: 403', async () => {
        const riderToken = fx.tokenFor(oid(R.shared), 'DELIVERY_PARTNER');
        for (const token of [A.managerToken, staffA, riderToken, A.customerToken]) {
            assert.equal((await fx.call('GET', `${D}/join-requests`, token)).status, 403);
            assert.equal((await fx.call('GET', `${D}/${R.near}`, token)).status, 403);
            assert.equal((await fx.call('PATCH', `${D}/${R.near}/approve`, token, {})).status, 403);
        }
    });
});

describe('first claim', () => {
    test('franchise A approves: the rider is claimed by A (franchiseId, approvedBy, approvedAt, history)', async () => {
        const d = ok(await fx.call('PATCH', `${D}/${R.near}/approve`, A.adminToken, {}));
        assert.deepEqual([d.status, d.claimedByYou, d.aadharNumber], ['approved', true, '123456789012']);
        const row = await riders().findOne({ _id: oid(R.near) });
        assert.equal(row.status, 'approved');
        assert.equal(String(row.franchiseId), A.franchiseId);
        assert.ok(row.approvedBy && row.approvedAt);
        assert.deepEqual(row.approvalHistory.map((h) => [h.action, String(h.franchiseId)]), [['approved', A.franchiseId]]);
    });
    test('approving again is 409; franchise B no longer sees it (join requests, list, detail, approve all 404 / absent)', async () => {
        assert.equal((await fx.call('PATCH', `${D}/${R.near}/approve`, A.adminToken, {})).status, 409);
        assert.ok(!(await joinIds(B.adminToken)).includes(R.near));
        assert.ok(!(await listIds(B.adminToken)).includes(R.near));
        assert.equal((await fx.call('GET', `${D}/${R.near}`, B.adminToken)).status, 404);
        assert.equal((await fx.call('PATCH', `${D}/${R.near}/approve`, B.adminToken, {})).status, 404);
        assert.equal((await fx.call('PATCH', `${D}/${R.near}/suspend`, B.adminToken, {})).status, 404);
        assert.ok((await listIds(A.adminToken)).includes(R.near));
    });
    test('a far rider is 404 for the franchise admin', async () => {
        assert.equal((await fx.call('GET', `${D}/${R.far}`, A.adminToken)).status, 404);
        assert.equal((await fx.call('PATCH', `${D}/${R.far}/approve`, A.adminToken, {})).status, 404);
    });
    test('the super admin detail shows the franchise that claimed it and who approved', async () => {
        const d = ok(await fx.call('GET', `${D}/${R.near}`, fx.SA)).delivery;
        assert.ok(d.franchiseName);
        assert.equal(String(d.franchiseId), A.franchiseId);
        assert.equal(d.approvedByEmail, String(A.email).toLowerCase());
    });
});

describe('reject, suspend, activate', () => {
    test('reject needs a reason; it records rejectedBy, rejectedAt and the reason', async () => {
        assert.equal((await fx.call('PATCH', `${D}/${R.cityOnly}/reject`, A.adminToken, { reason: '  ' })).status, 400);
        ok(await fx.call('PATCH', `${D}/${R.cityOnly}/reject`, A.adminToken, { reason: 'Licence photo is blurry' }));
        const row = await riders().findOne({ _id: oid(R.cityOnly) });
        assert.deepEqual([row.status, row.rejectionReason], ['rejected', 'Licence photo is blurry']);
        assert.ok(row.rejectedBy && row.rejectedAt);
        assert.equal(row.approvalHistory.at(-1).action, 'rejected');
        assert.equal((await fx.call('PATCH', `${D}/${R.near}/reject`, A.adminToken, { reason: 'x' })).status, 409, 'an approved rider is suspended, not rejected');
    });
    test('suspend and activate the claimed rider, with the audit trail; wrong state is 409', async () => {
        ok(await fx.call('PATCH', `${D}/${R.near}/suspend`, A.adminToken, { reason: 'Customer complaints' }));
        let row = await riders().findOne({ _id: oid(R.near) });
        assert.deepEqual([row.status, row.availabilityStatus, row.suspensionReason], ['suspended', 'offline', 'Customer complaints']);
        assert.equal((await fx.call('PATCH', `${D}/${R.near}/suspend`, A.adminToken, {})).status, 409);
        ok(await fx.call('PATCH', `${D}/${R.near}/activate`, A.adminToken, {}));
        row = await riders().findOne({ _id: oid(R.near) });
        assert.equal(row.status, 'approved');
        assert.deepEqual(row.approvalHistory.map((h) => h.action), ['approved', 'suspended', 'activated']);
        assert.equal((await fx.call('PATCH', `${D}/${R.near}/activate`, A.adminToken, {})).status, 409);
    });
});

describe('stores and dispatch keep a claimed rider inside its franchise', () => {
    test('franchise B\'s Indore store does not list A\'s rider; the shared-fleet rider still works for both', async () => {
        await riders().updateOne({ _id: oid(R.near) }, { $set: { availabilityStatus: 'online', lastLocationAt: new Date() } });
        const b2List = ok(await fx.call('GET', '/v1/store/riders', mgrB2)).map((r) => r._id);
        assert.ok(!b2List.includes(R.near));
        assert.ok(b2List.includes(R.shared));
        const aList = ok(await fx.call('GET', '/v1/store/riders', A.managerToken)).map((r) => r._id);
        assert.ok(aList.includes(R.near) && aList.includes(R.shared));
    });
    test('auto-dispatch never offers A\'s rider to franchise B\'s store', async () => {
        const { listNearbyOnlineDeliveryPartners } = await import('../src/modules/food/orders/services/order-dispatch.service.js');
        const offeredTo = async (storeId) => (await listNearbyOnlineDeliveryPartners(storeId, { maxKm: 15, limit: 50 })).partners.map((p) => String(p.partnerId));
        const b2 = await offeredTo(B2);
        assert.ok(!b2.includes(R.near));
        assert.ok(b2.includes(R.shared));
        assert.ok((await offeredTo(A.storeId)).includes(R.near));
    });
});

test('stores made in the franchise panel (region in "city", zone in "state", zone only via the territory) still match riders by city', async () => {
    const { storeArea } = await import('../src/modules/food/store/services/nearby.js');
    const zone = await mongoose.connection.collection('food_zones').insertOne({ name: 'Vijay Nagar', zoneName: 'Vijay Nagar', regionId: new mongoose.Types.ObjectId(), country: 'India', isActive: true,
        coordinates: [{ latitude: 22.70, longitude: 75.83 }, { latitude: 22.70, longitude: 75.89 }, { latitude: 22.74, longitude: 75.89 }] });
    const territory = await mongoose.connection.collection('food_territories').insertOne({ name: 'Palasia', zoneId: zone.insertedId, createdAt: new Date() });
    const st = await fx.models.FoodStore.collection.insertOne({
        storeName: `Panel store ${fx.ts}`, code: `PS${fx.ts}`, phone: '9000000003', address: 'x', city: 'Central Region (Madhya Pradesh)', state: 'Indore',
        territoryId: territory.insertedId, franchiseId: oid(A.franchiseId), isActive: true, approvalStatus: 'Approved', createdAt: new Date(), updatedAt: new Date(),
    });
    const area = await storeArea(st.insertedId);
    for (const label of ['indore', 'vijay nagar', 'madhya pradesh']) assert.ok(area.labels.includes(label), label);
    assert.ok(area.polygon, 'the territory\'s zone polygon is used when the store has no coordinates');
});

describe('ID numbers and the reach of a franchise', () => {
    test('full Aadhaar, PAN and licence numbers only in the one-rider view, never in a list', async () => {
        const id = String((await riders().findOne({ aadharNumber: SECRET.aadharNumber }))._id);
        const numbers = [SECRET.aadharNumber, SECRET.panNumber, SECRET.drivingLicenseNumber];
        const scope = A.adminToken;
        const lists = JSON.stringify([
            ok(await fx.call('GET', `${D}/partners`, scope)),
            ok(await fx.call('GET', `${D}/join-requests`, scope)),
            ok(await fx.call('GET', `/v1/store/riders?storeId=${A.storeId}`, scope)),
        ]);
        for (const n of numbers) assert.ok(!lists.includes(n), n);
        const view = JSON.stringify(ok(await fx.call('GET', `${D}/${id}`, scope)));
        for (const n of numbers) assert.ok(view.includes(n), n);
    });
    test('a Draft store does not open up the riders near it; once approved, it does', async () => {
        await rider('surat', { ...SECRET, aadharNumber: '999988887777', panNumber: 'SURAT1234F', drivingLicenseNumber: 'GJ0520200001111', city: 'Surat', state: 'GJ', lastLocation: point(21.17, 72.83) });
        const draft = ok(await fx.call('POST', '/v1/stores', A.adminToken, {
            storeName: 'Surat Draft', storeCode: `SD${fx.ts}`, storeType: 'DELIVERY_CARRYOUT', phone: '9852345670',
            address: { line1: 'a', city: 'Surat', state: 'GJ', pincode: '395001', coordinates: [72.83, 21.17] }, status: 'Active',
        }), 201);
        const inList = async () => ok(await fx.call('GET', `${D}/partners`, A.adminToken)).deliveryPartners.some((r) => String(r._id) === R.surat);
        assert.equal((await fx.call('GET', `${D}/${R.surat}`, A.adminToken)).status, 404);
        assert.ok(!(await joinIds(A.adminToken)).includes(R.surat));
        assert.ok(!(await inList()));
        assert.equal((await fx.call('PATCH', `${D}/${R.surat}/approve`, A.adminToken)).status, 404);
        for (const path of [`/v1/store/riders?storeId=${draft._id}`, `/v1/store/rider/${R.surat}?storeId=${draft._id}`, `/v1/store/delivery/available-riders?storeId=${draft._id}`, `${D}/partners?storeId=${draft._id}`]) {
            assert.equal((await fx.call('GET', path, A.adminToken)).status, 404, path);
        }
        assert.equal((await fx.call('PATCH', `/v1/store-approvals/${draft._id}/approve`, fx.SA, {})).status, 200);
        assert.equal((await fx.call('GET', `${D}/${R.surat}`, A.adminToken)).status, 200);
        assert.ok(await inList());
    });
});

describe('blocking a delivery partner (franchise admin and super admin)', () => {
    let tokenOf;
    test('the super admin blocks any approved rider with a reason, and unblocks it; the trail says SUPER_ADMIN', async () => {
        const res = ok(await fx.call('PATCH', `${D}/${R.shared}/suspend`, fx.SA, { reason: 'Rude to customers' }));
        assert.equal(res.status, 'suspended');
        let row = await riders().findOne({ _id: oid(R.shared) });
        assert.deepEqual([row.status, row.availabilityStatus, row.suspensionReason], ['suspended', 'offline', 'Rude to customers']);
        assert.equal(row.approvalHistory.at(-1).byRole, 'SUPER_ADMIN');
        assert.equal((await fx.call('PATCH', `${D}/${R.shared}/suspend`, fx.SA, {})).status, 409, 'already blocked');
        ok(await fx.call('PATCH', `${D}/${R.shared}/activate`, fx.SA, {}));
        row = await riders().findOne({ _id: oid(R.shared) });
        assert.equal(row.status, 'approved');
        assert.equal((await fx.call('PATCH', `${D}/${R.shared}/activate`, fx.SA, {})).status, 409, 'not blocked');
    });
    test('a blocked rider is refused on the very next request, and told why at sign-in', async () => {
        const { signAccessToken } = await import('../src/core/auth/token.util.js');
        tokenOf = signAccessToken({ userId: R.shared, role: 'DELIVERY_PARTNER' });
        assert.equal((await fx.call('GET', '/v1/food/delivery/wallet', tokenOf)).status, 200);
        ok(await fx.call('PATCH', `${D}/${R.shared}/suspend`, A.adminToken, { reason: 'Documents expired' }));
        assert.equal((await fx.call('GET', '/v1/food/delivery/wallet', tokenOf)).status, 401);
        ok(await fx.call('PATCH', `${D}/${R.shared}/activate`, A.adminToken, {}));
    });
    test('blocking releases an order the rider had not picked up yet and reports one already on the road', async () => {
        const mk = (status, extra = {}) => fx.models.FoodOrder.collection.insertOne({
            order_id: `BLK${fx.ts}${++seq}`, userId: oid(A.customerId || A.adminId), storeId: oid(A.storeId), franchiseId: oid(A.franchiseId),
            orderStatus: status, items: [], pricing: { total: 100 }, payment: { method: 'cash', status: 'cod_pending' }, createdAt: new Date(), updatedAt: new Date(),
            dispatch: { status: 'accepted', deliveryPartnerId: oid(R.shared), manual: true, acceptedAt: new Date() }, ...extra,
        });
        const waiting = (await mk('ready_for_pickup')).insertedId;
        const onRoad = (await mk('picked_up')).insertedId;
        const res = ok(await fx.call('PATCH', `${D}/${R.shared}/suspend`, fx.SA, { reason: 'Accident reported' }));
        assert.equal(res.releasedOrders, 1);
        assert.equal(res.ordersInProgress, 1);
        const w = await fx.models.FoodOrder.collection.findOne({ _id: waiting });
        assert.equal(w.dispatch.status === 'unassigned' || !w.dispatch.deliveryPartnerId || String(w.dispatch.deliveryPartnerId) !== R.shared, true);
        assert.notEqual(w.dispatch.manual, true);
        const r = await fx.models.FoodOrder.collection.findOne({ _id: onRoad });
        assert.equal(String(r.dispatch.deliveryPartnerId), R.shared, 'the order on the road stays with the rider');
        ok(await fx.call('PATCH', `${D}/${R.shared}/activate`, fx.SA, {}));
    });
    test('a franchise admin still cannot block a rider outside its scope; store manager, kitchen staff and customer are 403', async () => {
        assert.equal((await fx.call('PATCH', `${D}/${R.far}/suspend`, A.adminToken, {})).status, 404);
        for (const token of [A.managerToken, staffA, A.customerToken]) {
            assert.equal((await fx.call('PATCH', `${D}/${R.shared}/suspend`, token, {})).status, 403);
        }
    });
});

describe('a rejected signup: what the franchise admin and the rider see', () => {
    const REASON = 'Aadhaar photo is not readable';
    let phone; let id; let config; let otpMode;
    const partner = async (token) => (ok(await fx.call('GET', `${D}/partners`, token)).deliveryPartners).find((r) => String(r._id) === id);
    const register = (extra = {}) => fx.call('POST', '/v1/food/delivery/register', null, { name: 'Again Rider', phone, city: 'Indore', state: 'MP', address: '1 Road', vehicleType: 'bike', ...extra });
    const login = async () => {
        ok(await fx.call('POST', '/v1/auth/delivery/request-otp', null, { phone }));
        return ok(await fx.call('POST', '/v1/auth/delivery/verify-otp', null, { phone, otp: '123456' }));
    };
    test('a new signup is pending; franchise A rejects it with a reason', async () => {
        ({ config } = await import('../src/config/env.js'));
        otpMode = config.useDefaultOtp;
        config.useDefaultOtp = true;
        phone = `95${String(fx.ts).slice(-8)}`;
        id = String(ok(await register(), 201)._id);
        const first = await login();
        assert.deepEqual([first.pendingApproval, first.isRejected], [true, false]);
        ok(await fx.call('PATCH', `${D}/${id}/reject`, A.adminToken, { reason: REASON }));
    });
    after(() => { if (config) config.useDefaultOtp = otpMode; });

    test('franchise A lists it as rejected (not counted as a rider) and can open it; franchise B cannot', async () => {
        assert.equal((await partner(A.adminToken)).status, 'rejected');
        const { stats } = ok(await fx.call('GET', `${D}/partners`, A.adminToken));
        assert.ok(stats.rejected >= 1);
        assert.equal(stats.total, stats.pending + stats.approved + stats.suspended);
        assert.equal(ok(await fx.call('GET', `${D}/${id}`, A.adminToken)).delivery.rejectionReason, REASON);
        assert.equal(await partner(B.adminToken), undefined);
        assert.equal((await fx.call('GET', `${D}/${id}`, B.adminToken)).status, 404);
        assert.ok(!(await joinIds(A.adminToken)).includes(id));
        for (const action of ['approve', 'suspend', 'activate']) {
            assert.equal((await fx.call('PATCH', `${D}/${id}/${action}`, A.adminToken, {})).status, 409, action);
        }
    });
    test('signing in says rejected, with the reason', async () => {
        const d = await login();
        assert.deepEqual([d.pendingApproval, d.isRejected, d.rejectionReason, d.accessToken], [true, true, REASON, undefined]);
        assert.ok(d.message.includes(REASON));
    });
    test('an invalid new application does not lose the rejected one', async () => {
        assert.equal((await register({ aadharNumber: '12' })).status, 400);
        assert.equal((await riders().findOne({ _id: oid(id) })).status, 'rejected');
    });
    test('applying again: pending, still with franchise A from another city, sign-in names the last reason, then approved', async () => {
        const again = ok(await register({ city: 'Fatehabad', state: 'Haryana' }), 201);
        assert.equal(String(again._id), id);
        assert.equal(again.approvalHistory, undefined);
        assert.equal(await riders().countDocuments({ phone }), 1);
        assert.equal((await register()).status, 400, 'a pending application cannot be replaced');
        const d = await login();
        assert.deepEqual([d.pendingApproval, d.isRejected, d.rejectionReason], [true, false, null]);
        assert.match(d.message, /new application is pending/);
        assert.ok(d.message.includes(REASON));
        assert.ok((await joinIds(A.adminToken)).includes(id));
        assert.ok(!(await joinIds(B.adminToken)).includes(id));
        ok(await fx.call('PATCH', `${D}/${id}/approve`, A.adminToken, {}));
        assert.ok((await login()).accessToken);
        assert.deepEqual((await riders().findOne({ _id: oid(id) })).approvalHistory.map((h) => h.action), ['rejected', 'approved']);
    });
});
