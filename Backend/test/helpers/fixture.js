// Shared fixture for the regression tests.
//
// - Each test file gets its OWN throwaway MongoDB: an in-memory, single-node replica set (mongodb-memory-server;
//   a replica set because the app uses transactions). Nothing touches Atlas or any shared database, and
//   `npm test` needs no network once the MongoDB binary is cached (~/.cache/mongodb-binaries).
// - The connection string in Backend/.env is never used: MONGO_URI / MONGODB_URI are pointed at the in-memory
//   server before the app (and src/config/env.js, which loads .env) is imported, and dotenv never overrides a
//   variable that is already set. A guard refuses any Atlas-looking URI (mongodb.net / mongodb+srv).
// - TEST_MONGODB_URI may point at another LOCAL MongoDB instead (it must be a replica set).
// - Everything is set up through the real HTTP API where possible, so the tests exercise the same
//   middleware, controllers and scoping code as production.
// - No email, push notification, SMS or Cloudinary call is made.

import { MongoMemoryReplSet } from 'mongodb-memory-server';

/** Fails fast if a test would talk to a hosted cluster. */
export function assertTestDatabaseUri(uri) {
    if (!uri) throw new Error('No test MongoDB URI.');
    if (/mongodb\+srv:|mongodb\.net/i.test(uri)) {
        throw new Error(
            'Refusing to run tests against a hosted MongoDB (Atlas: mongodb.net / mongodb+srv). ' +
            'Tests use an in-memory MongoDB by default; unset TEST_MONGODB_URI or point it at a local mongod.',
        );
    }
    return uri;
}

// Environment must be fixed BEFORE the app (and src/config/env.js) is imported.
const setDefault = (key, value) => { if (process.env[key] === undefined) process.env[key] = value; };
process.env.NODE_ENV = process.env.NODE_ENV === 'production' ? 'production' : 'test'; // a test file may opt in to production mode (set before importing this file)
// IP and account limits are off for the suite; a test that checks them sets its own (smaller) values before importing this file
process.env.RATE_LIMIT_MAX ||= '1000000';
process.env.AUTH_RATE_LIMIT_MAX ||= '1000000';
process.env.LOGIN_FAIL_MAX ||= '1000000';
process.env.OTP_VERIFY_FAIL_MAX ||= '1000000';
process.env.FORGOT_OTP_MAX ||= '1000000';
process.env.EMAIL_HOST = '';
process.env.EMAIL_USER = '';
process.env.FIREBASE_SERVICE_ACCOUNT = '';
process.env.FIREBASE_SERVICE_ACCOUNT_PATH = '';
// Never talk to the real SMS provider from a test
process.env.SMS_INDIA_HUB_API_KEY = '';
process.env.SMS_INDIA_HUB_USERNAME = '';
process.env.SMS_INDIA_HUB_SENDER_ID = '';
process.env.SMS_INDIA_HUB_DLT_TEMPLATE_ID = '';
process.env.RAZORPAY_KEY_ID = '';
process.env.RAZORPAY_KEY_SECRET = '';
process.env.CLOUDINARY_CLOUD_NAME = 'test';
process.env.CLOUDINARY_API_KEY = 'test';
process.env.CLOUDINARY_API_SECRET = 'test';
process.env.REDIS_ENABLED = 'false';
process.env.BULLMQ_ENABLED = 'false';
// Test values for everything a developer's .env could otherwise change (a test file may set its own first).
setDefault('JWT_ACCESS_SECRET', 'test-access-secret-0123456789abcdef0123456789abcdef');
setDefault('JWT_REFRESH_SECRET', 'test-refresh-secret-0123456789abcdef0123456789abcdef');
setDefault('OFFER_TOKEN_SECRET', 'test-offer-secret-0123456789abcdef0123456789abcdef');
setDefault('JWT_ACCESS_EXPIRES', '');
setDefault('JWT_REFRESH_EXPIRES', '');
setDefault('USE_DEFAULT_OTP', '');
setDefault('ALLOW_DEFAULT_OTP_IN_PRODUCTION', '');
setDefault('TEST_OTP_PHONES', '');
setDefault('FRONTEND_URL', '');
setDefault('SOCKET_CORS_ORIGIN', '');

// The database: this file's own in-memory replica set, unless TEST_MONGODB_URI names a local one.
const memory = process.env.TEST_MONGODB_URI
    ? null
    : await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
const TEST_URI = assertTestDatabaseUri(process.env.TEST_MONGODB_URI || memory.getUri());
process.env.MONGO_URI = TEST_URI;
process.env.MONGODB_URI = TEST_URI;
const TEST_DB = `pvp_test_${process.pid}`;

import http from 'node:http';
import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

/** Complete bank and payment details for a test rider (riders need them to go online and accept orders). */
export const PAYOUT = { bankAccountHolderName: 'Test Rider', bankAccountNumber: '123456789012', bankIfscCode: 'HDFC0001234', bankName: 'HDFC', upiId: 'rider@upi' };

export const PASSWORD = 'Reg#Test-Pass1';

async function build(ctx) {
    await mongoose.connect(TEST_URI, { dbName: TEST_DB, serverSelectionTimeoutMS: 20000 });
    if (mongoose.connection.name !== TEST_DB) throw new Error(`connected to ${mongoose.connection.name}, expected ${TEST_DB}`);

    const { default: app } = await import('../../src/app.js');
    // Proof that the app sees the test database, not the one in .env
    const { config } = await import('../../src/config/env.js');
    if (config.mongodbUri !== TEST_URI) throw new Error('The app is not using the test database URI.');
    const m = async (path, name) => (await import(`../../src/${path}`))[name];
    const User = await m('core/users/models/user.model.js', 'User');
    const Role = await m('core/roles/models/role.model.js', 'Role');
    const UserRole = await m('core/roles/models/userRole.model.js', 'UserRole');
    const FoodOrder = await m('modules/food/orders/models/order.model.js', 'FoodOrder');
    const FoodStore = await m('modules/food/store/models/store.model.js', 'FoodStore');
    const StoreManager = await m('modules/food/franchise/models/storeManager.model.js', 'StoreManager');
    const FoodFranchise = await m('modules/food/franchise/models/franchise.model.js', 'FoodFranchise');
    const RefreshToken = await m('core/auth/models/refreshToken.model.js', 'RefreshToken');
    const AdminResetOtp = await m('core/admin/adminResetOtp.model.js', 'AdminResetOtp');
    const { signAccessToken } = await import('../../src/core/auth/token.util.js');

    // Build indexes (unique mobile/email) before the first insert.
    await Promise.all(Object.values(mongoose.models).map((model) => model.init().catch(() => {})));

    // One long-lived server for the whole run. (supertest(app) would start and stop a server per request,
    // which is flaky when several test files run in parallel.)
    ctx.server = http.createServer(app);
    await new Promise((resolve) => ctx.server.listen(0, '127.0.0.1', resolve));
    const api = request(`http://127.0.0.1:${ctx.server.address().port}`);
    const ts = Date.now();
    const models = { User, Role, UserRole, FoodOrder, FoodStore, StoreManager, FoodFranchise, RefreshToken, AdminResetOtp };

    // ---- roles + super admin (no API can create the first super admin)
    const roles = {};
    for (const [code, name] of [['SUPER_ADMIN', 'Super Admin'], ['FRANCHISE_ADMIN', 'Franchise Admin'], ['STORE_MANAGER', 'Store Manager'],
        // KITCHEN_SUPERVISOR exists only so legacy (deactivated) supervisor accounts can be modelled: the role is no longer used
        ['KITCHEN_SUPERVISOR', 'Kitchen Supervisor'], ['KITCHEN_STAFF', 'Kitchen Staff'], ['CUSTOMER', 'Customer']]) {
        roles[code] = await Role.create({ code, name });
    }
    const superUser = await User.create({ email: `super${ts}@example.invalid`, mobile: '9100000001', password: PASSWORD, loginType: 'PASSWORD', primaryRole: roles.SUPER_ADMIN._id, isActive: true });
    await UserRole.create({ userId: superUser._id, roleId: roles.SUPER_ADMIN._id, isPrimary: true, status: 'ACTIVE' });

    const tokenFor = (user, role, scope = {}) =>
        signAccessToken({ userId: String(user._id ?? user), role, franchiseId: scope.franchiseId ?? null, storeId: scope.storeId ?? null });
    const bearer = (token) => (token ? { Authorization: `Bearer ${token}` } : {});
    /** call(method, path, token, body) -> supertest response (never throws on 4xx/5xx) */
    const call = (method, path, token, body) => {
        let r = api[method.toLowerCase()](`/api${path}`).set(bearer(token));
        if (body !== undefined && method.toUpperCase() !== 'GET') r = r.send(body);
        return r;
    };

    const SA = tokenFor(superUser, 'superadmin');

    // ---- two franchises, each: admin (logs in for real), approved store, manager, customer, order
    const F = {};
    for (const [k, d] of [['A', '41'], ['B', '42']]) {
        const email = `fa-${k.toLowerCase()}${ts}@example.invalid`;
        const cf = await call('POST', '/v1/food/admin/franchises', SA, {
            name: `Owner ${k}`, email, phone: `${d}${String(ts).slice(-8)}`, password: PASSWORD, franchiseName: `TEST Franchise ${k}`,
            franchiseCode: `T${k}${ts}`, city: 'X', state: 'Y', pincode: '110001', address: 'a',
        });
        if (cf.status !== 201) throw new Error(`fixture: create franchise ${k} -> ${cf.status} ${JSON.stringify(cf.body)}`);
        const franchiseId = cf.body.data.franchise._id;
        const login = await call('POST', '/v1/auth/franchise/login', null, { email, password: PASSWORD });
        if (login.status !== 200) throw new Error(`fixture: franchise ${k} login -> ${login.status} ${JSON.stringify(login.body)}`);
        const adminToken = login.body.data.accessToken;

        const st = await call('POST', '/v1/stores', adminToken, {
            storeName: `TEST STORE ${k}`, storeCode: `TS${k}${ts}`, storeType: 'DELIVERY_CARRYOUT', phone: `99999999${d}`, email: `store-${k.toLowerCase()}${ts}@example.invalid`,
            address: { line1: 'a', city: 'c', state: 's', pincode: '110001', coordinates: [77.2, 28.6] }, status: 'Active',
        });
        if (st.status !== 201) throw new Error(`fixture: create store ${k} -> ${st.status} ${JSON.stringify(st.body)}`);
        const storeId = st.body.data._id;
        const ap = await call('PATCH', `/v1/store-approvals/${storeId}/approve`, SA, {});
        if (ap.status !== 200) throw new Error(`fixture: approve store ${k} -> ${ap.status}`);

        const mgrEmail = `mgr-${k.toLowerCase()}${ts}@example.invalid`;
        const mc = await api.post('/api/v1/store-managers').set(bearer(adminToken))
            .field('name', `Manager ${k}`).field('email', mgrEmail).field('phone', `5${d}${String(ts).slice(-8)}`)
            .field('employeeCode', `EM${k}${ts}`).field('storeId', storeId).field('password', PASSWORD).field('status', 'Active').field('salary', '1000');
        if (mc.status !== 201) throw new Error(`fixture: create manager ${k} -> ${mc.status} ${JSON.stringify(mc.body)}`);
        const mgrLogin = await call('POST', '/v1/auth/store/login', null, { email: mgrEmail, password: PASSWORD });
        if (mgrLogin.status !== 200) throw new Error(`fixture: manager ${k} login -> ${mgrLogin.status}`);
        // the store manager marks attendance before any work, like a real shift (requireOnDuty); a test can clock out to check the gate
        const mgrIn = await call('POST', '/v1/store/attendance/clock-in', mgrLogin.body.data.accessToken);
        if (mgrIn.status !== 201) throw new Error(`fixture: manager ${k} clock-in -> ${mgrIn.status} ${JSON.stringify(mgrIn.body)}`);

        const customer = await User.create({ mobile: `6${d}${String(ts).slice(-8)}`, loginType: 'OTP', primaryRole: roles.CUSTOMER._id, isActive: true, mobileVerified: true, lastLoginAt: new Date() });
        const phone = `98${d}${String(ts).slice(-6)}`;
        const order = await FoodOrder.collection.insertOne({
            order_id: `TESTORD${k}${ts}`, orderId: `TESTORD${k}${ts}`, userId: customer._id, storeId: new mongoose.Types.ObjectId(storeId),
            franchiseId: new mongoose.Types.ObjectId(franchiseId), customerPhone: phone, orderStatus: 'created',
            payment: { method: 'cash', status: 'pending' }, pricing: { total: 100 }, items: [], createdAt: new Date(), updatedAt: new Date(),
        });

        F[k] = {
            franchiseId, storeId, email, adminToken, adminUserId: cf.body.data.admin._id,
            managerId: mc.body.data._id, managerUserId: mc.body.data.userId, managerEmail: mgrEmail, managerToken: mgrLogin.body.data.accessToken,
            customerId: String(customer._id), customerToken: tokenFor(customer, 'CUSTOMER'), orderId: String(order.insertedId), orderRef: `TESTORD${k}${ts}`, phone,
        };
    }

    let staffSeq = 0;
    /**
     * A kitchen staff member of franchise `k`'s store, the way the app makes one now (docs/kitchen-staff-removal.md): the
     * store manager adds a staff record (no email, no password, no login), the franchise admin approves it, and the store
     * manager clocks the person in unless `clockIn: false` (only people marked present can be given work).
     * -> { id, staffId (both the staff record id: what the panel sends as staffId), name, phone, token }
     * `token` is a kitchen staff token like one issued before the change: every route refuses it (403). Tests use it to
     * prove kitchen staff can no longer act; the work itself is done with the store manager's token.
     */
    const staff = async (k, role = 'Pizza Maker', tag = 'staff', { clockIn = true } = {}) => {
        const f = F[k];
        const seq = ++staffSeq;
        const name = `Name ${tag}`;   // tags are unique within a test file
        const phone = `7${String(seq).padStart(3, '0')}${String(ts).slice(-6)}`;
        const res = await call('POST', '/v1/food/store/staff', f.managerToken, { fullName: name, phone, role });
        if (res.status !== 201) throw new Error(`fixture: create staff ${tag} -> ${res.status} ${JSON.stringify(res.body)}`);
        const staffId = String(res.body.data._id);
        const ok = await call('PATCH', `/v1/staff-approvals/${staffId}/approve`, f.adminToken, {});
        if (ok.status !== 200) throw new Error(`fixture: approve staff ${tag} -> ${ok.status} ${JSON.stringify(ok.body)}`);
        if (clockIn) {
            const ci = await call('POST', `/v1/store/attendance/staff/${staffId}/clock-in`, f.managerToken);
            if (ci.status !== 201) throw new Error(`fixture: staff ${tag} clock-in -> ${ci.status} ${JSON.stringify(ci.body)}`);
        }
        const token = tokenFor(new mongoose.Types.ObjectId(), 'KITCHEN_STAFF', { storeId: f.storeId, franchiseId: f.franchiseId });
        return { id: staffId, staffId, name, phone, token };
    };

    /**
     * A kitchen staff member as they were before kitchen staff lost their logins: a staff record with a User account and a
     * KITCHEN_STAFF role link (the app can no longer make one), and a signed token like one issued before the change.
     * -> { id (staff record), staffId, userId, email, name, token }
     */
    const legacyStaff = async (k, tag = 'legacystaff', { password = PASSWORD } = {}) => {
        const f = F[k];
        const seq = ++staffSeq;
        const email = `${tag}-${seq}-${ts}@example.invalid`;
        const user = await User.create({
            email, mobile: `8${String(seq).padStart(3, '0')}${String(ts).slice(-6)}`, password: await bcrypt.hash(password, 4),
            loginType: 'PASSWORD', primaryRole: roles.KITCHEN_STAFF._id, isActive: true, emailVerified: true,
        });
        await UserRole.create({ userId: user._id, roleId: roles.KITCHEN_STAFF._id, storeId: f.storeId, franchiseId: f.franchiseId, isPrimary: true, status: 'ACTIVE' });
        const rec = await StoreManager.create({
            userId: user._id, name: `Name ${tag}`, email, phone: user.mobile, role: 'Pizza Maker', employeeCode: `LEG${seq}${ts}`,
            storeId: String(f.storeId), status: 'Active',
        });
        const staffId = String(rec._id);
        return { id: staffId, staffId, userId: String(user._id), email, password, name: rec.name, token: tokenFor(user._id, 'KITCHEN_STAFF', { storeId: f.storeId, franchiseId: f.franchiseId }) };
    };

    /**
     * A kitchen supervisor account as it was before the role was removed (the app can no longer create one): a pre-change
     * staff account whose role is switched to KITCHEN_SUPERVISOR. `token` is a signed supervisor token, like one issued
     * before the change. -> { id, staffId, email, name, token }
     */
    const legacySupervisor = async (k, tag = 'legacysup') => {
        const s = await legacyStaff(k, tag);
        const userId = new mongoose.Types.ObjectId(s.userId);
        await User.updateOne({ _id: userId }, { $set: { primaryRole: roles.KITCHEN_SUPERVISOR._id } });
        await UserRole.updateMany({ userId }, { $set: { roleId: roles.KITCHEN_SUPERVISOR._id } });
        await StoreManager.updateOne({ _id: new mongoose.Types.ObjectId(s.staffId) }, { $set: { role: 'Kitchen Supervisor' } });
        return { ...s, token: tokenFor(userId, 'KITCHEN_SUPERVISOR', { storeId: F[k].storeId, franchiseId: F[k].franchiseId }) };
    };

    /**
     * Takes an accepted order through the kitchen to "ready": a clocked-in staff member is put on it first (confirming
     * needs the staff who made the order), then the manager moves it along. `stages` defaults to the whole path.
     */
    const crewCache = {};
    const runKitchen = async (orderId, k = 'A', stages = ['preparing', 'baking', 'packaging', 'ready']) => {
        const f = F[k];
        crewCache[k] ||= await staff(k, 'Cook', `kitchencrew${k}`);
        for (const s of stages) {
            if (s === 'ready') {
                const as = await call('PATCH', `/v1/food/store/orders/${orderId}/assign-staff`, f.managerToken, { staffIds: [crewCache[k].id] });
                if (as.status !== 200) throw new Error(`fixture: assign staff -> ${as.status} ${JSON.stringify(as.body)}`);
            }
            const r = await call('PATCH', `/v1/food/store/orders/${orderId}/stage`, f.managerToken, { stage: s });
            if (r.status !== 200) throw new Error(`fixture: stage ${s} -> ${r.status} ${JSON.stringify(r.body)}`);
        }
    };

    /**
     * A payment proof image the payer (the token's owner) uploaded here: super admin -> `uploads`, franchise admin ->
     * `franchises/<id>/uploads` (payouts/services/paymentProof.js). A new image every call.
     */
    let proofSeq = 0;
    const proof = (token) => {
        const claims = JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString());
        const folder = claims.franchiseId ? `franchises/${claims.franchiseId}/uploads` : 'uploads';
        return `https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/image/upload/v1/${folder}/proof_${Date.now()}_${++proofSeq}.jpg`;
    };

    /** Money in a rider's delivery wallet (a completed recharge). */
    const fund = (riderId, amount) => mongoose.connection.collection('food_delivery_cash_deposits').insertOne({
        deliveryPartnerId: new mongoose.Types.ObjectId(String(riderId)), amount, purpose: 'wallet_recharge', status: 'Completed', paymentMethod: 'razorpay',
        razorpayOrderId: `o_fund_${new mongoose.Types.ObjectId()}`, ledgerVersion: 2, source: 'app', createdAt: new Date(), updatedAt: new Date(),
    });

    return {
        runKitchen, api, proof, baseUrl: `http://127.0.0.1:${ctx.server.address().port}`, call, bearer, tokenFor, models, ts, F, SA, superUser, roles, staff, legacyStaff, legacySupervisor,
        /** A real delivery partner record (status: approved | suspended | rejected | pending) and a token for it. */
        // with bank and payment details (needed to go online and accept); pass { payout: false } for a rider without them.
        // { wallet: ₹ } puts that much in the rider's delivery wallet (a cash order is taken only when the wallet covers it).
        partner: async (status = 'approved', { payout = true, wallet = 0, ...extra } = {}) => {
            const _id = new mongoose.Types.ObjectId();
            await mongoose.connection.collection('food_delivery_partners').insertOne({
                _id, name: 'Test Rider', phone: `9${String(Date.now()).slice(-9)}${Math.floor(Math.random() * 90 + 10)}`.slice(0, 12), status,
                availabilityStatus: 'online', createdAt: new Date(), updatedAt: new Date(),
                ...(payout ? PAYOUT : {}), ...extra,
            });
            if (wallet > 0) await fund(_id, wallet);
            return { id: String(_id), token: tokenFor(_id, 'DELIVERY_PARTNER') };
        },
        fund,
        /** a signed token for an existing user, claiming any role/scope */
        claim: (role, scope) => tokenFor(F.A.adminUserId, role, scope),
    };
}

/**
 * Builds the fixture. The returned teardown() (also run automatically if setup fails) drops the
 * throwaway database, disconnects and stops the in-memory server, so a failed run can neither leak data nor hang
 * the process.
 */
export async function createFixture() {
    const ctx = { server: null };
    const dispose = async () => {
        try {
            if (ctx.server) {
                ctx.server.closeAllConnections?.();
                await new Promise((resolve) => ctx.server.close(resolve));
                ctx.server = null;
            }
            if (mongoose.connection.readyState === 1) {
                if (!/^pvp_test_/.test(mongoose.connection.name)) throw new Error('refusing to drop a non-test database');
                await mongoose.connection.dropDatabase();
            }
        } finally {
            await mongoose.disconnect();
            await memory?.stop();
        }
    };
    try {
        return { ...(await build(ctx)), teardown: dispose };
    } catch (error) {
        await dispose().catch(() => {});
        throw error;
    }
}

export { jwt, mongoose };
