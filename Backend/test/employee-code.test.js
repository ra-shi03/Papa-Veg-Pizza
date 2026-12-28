// Employee IDs are made by the server (storeManager.model.js, utils/sequence.js), never typed in:
//   kitchen staff PVK-00001, PVK-00002 ...; store managers PVM-00001 ...; unique across every store; never changed.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture } from './helpers/fixture.js';

let fx; let A; let B; let StoreManager;
const ok = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.body)); return res.body.data; };
let n = 0;
const phone = () => `6${String(fx.ts).slice(-6)}${String(++n).padStart(3, '0')}`;
const addStaff = (f, extra = {}) => fx.call('POST', '/v1/food/store/staff', f.managerToken, { fullName: `Cook ${n}`, phone: phone(), role: 'Kitchen Staff', ...extra });
const codeOf = async (id) => (await StoreManager.findById(id).select('employeeCode').lean()).employeeCode;

before(async () => {
    fx = await createFixture(); A = fx.F.A; B = fx.F.B;
    ({ StoreManager } = await import('../src/modules/food/franchise/models/storeManager.model.js'));
});
after(async () => { await fx?.teardown(); });

describe('kitchen staff get an ID from the server', () => {
    test('an ID typed in the form is ignored; the server gives PVK- and five digits', async () => {
        const d = ok(await addStaff(A, { employeeId: 'PVK-123', employeeCode: 'MINE-1' }), 201);
        const code = await codeOf(d._id);
        assert.match(code, /^PVK-\d{5}$/);
        assert.notEqual(code, 'PVK-123');
    });
    test('IDs follow on from each other and are never the same, across stores', async () => {
        const codes = [];
        for (const f of [A, B, A, B]) codes.push(await codeOf(ok(await addStaff(f), 201)._id));
        assert.equal(new Set(codes).size, 4);
        const nums = codes.map((c) => Number(c.slice(4)));
        for (let i = 1; i < nums.length; i++) assert.ok(nums[i] > nums[i - 1], codes.join(','));
    });
    test('many staff added at the same moment all get different IDs', async () => {
        const res = await Promise.all(Array.from({ length: 12 }, (_, i) => addStaff(i % 2 ? A : B)));
        const codes = await Promise.all(res.map((r) => codeOf(ok(r, 201)._id)));
        assert.equal(new Set(codes).size, 12);
    });
    test('a number already used by an older code is skipped', async () => {
        const { Counter } = await import('../src/utils/sequence.js');
        const cur = (await Counter.findById('employeeCode:kitchen_staff').lean()).seq;
        const taken = `PVK-${String(cur + 1).padStart(5, '0')}`;
        await StoreManager.collection.updateOne({ storeId: String(A.storeId), staffKind: 'kitchen_staff' }, { $set: { employeeCode: taken } });
        const code = await codeOf(ok(await addStaff(A), 201)._id);
        assert.notEqual(code, taken);
        assert.equal(code, `PVK-${String(cur + 2).padStart(5, '0')}`);
    });
    test('editing staff cannot change the ID', async () => {
        const id = ok(await addStaff(A), 201)._id;
        const before = await codeOf(id);
        await fx.call('PATCH', `/v1/food/store/staff/${id}`, A.managerToken, { employeeId: 'NEW-1', employeeCode: 'NEW-2', fullName: 'Renamed Cook' });
        assert.equal(await codeOf(id), before);
        const doc = await StoreManager.findById(id);
        doc.employeeCode = 'NEW-3';
        await assert.rejects(doc.save(), /cannot be changed/);
    });
});

describe('store managers get an ID from the server', () => {
    test('the fixture managers were given PVM- IDs, not the ones sent', async () => {
        const m = await StoreManager.findById(A.managerId).select('employeeCode').lean()
            || await StoreManager.findOne({ storeId: String(A.storeId), staffKind: { $ne: 'kitchen_staff' } }).select('employeeCode').lean();
        assert.match(m.employeeCode, /^PVM-\d{5}$/);
    });
    test('a franchise admin cannot set or change a manager ID', async () => {
        const m = await StoreManager.findOne({ storeId: String(B.storeId), staffKind: { $ne: 'kitchen_staff' } }).select('_id employeeCode').lean();
        await fx.call('PUT', `/v1/store-managers/${m._id}`, B.adminToken, { employeeCode: 'HACK-9' });
        await fx.call('PATCH', `/v1/store-managers/${m._id}`, B.adminToken, { employeeCode: 'HACK-9' });
        assert.equal(await codeOf(m._id), m.employeeCode);
    });
});
