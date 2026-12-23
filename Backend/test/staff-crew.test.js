// Order staff: after the store manager accepts an order they put staff on it (no stations: pizza chef / baker / packer are
// gone from this flow), then confirm it. Confirming needs at least one staff member and sends the order to the rider
// exactly as before. Every panel lists the staff by name so the franchise admin can see who worked which order.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, mongoose } from './helpers/fixture.js';

let fx; let A; let B; let s1; let s2; let away; let other;
let seq = 0;
const ok = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.body)); return res.body.data; };
const O = '/v1/food/store/orders';

const newOrder = async (f = A) => {
    const ref = `CR${fx.ts}${seq++}`;
    const r = await fx.models.FoodOrder.collection.insertOne({
        order_id: ref, orderId: ref, userId: new mongoose.Types.ObjectId(f.customerId), storeId: new mongoose.Types.ObjectId(f.storeId), franchiseId: new mongoose.Types.ObjectId(f.franchiseId),
        orderStatus: 'created', payment: { method: 'cash', status: 'cod_pending' }, pricing: { subtotal: 400, total: 400 },
        deliveryAddress: { street: '1 Test Rd', city: 'Pune', state: 'MH' }, customerPhone: f.phone, customerName: 'Test Customer',
        items: [{ itemId: 'item-1', name: 'Margherita', quantity: 1, size: 'Medium', price: 400 }], createdAt: new Date(), updatedAt: new Date(),
    });
    return { id: String(r.insertedId), ref };
};
const accept = (o, f = A) => fx.call('PATCH', `${O}/${o.id}/accept`, f.managerToken, { estimatedPreparationTime: 15 });
const crew = (o, staffIds, f = A) => fx.call('PATCH', `${O}/${o.id}/assign-staff`, f.managerToken, { staffIds });
const confirm = (o, f = A) => fx.call('PATCH', `${O}/${o.id}/stage`, f.managerToken, { stage: 'ready' });

before(async () => {
    fx = await createFixture(); A = fx.F.A; B = fx.F.B;
    s1 = await fx.staff('A', 'Cook', 'crewone');
    s2 = await fx.staff('A', 'Helper', 'crewtwo');
    away = await fx.staff('A', 'Cook', 'crewaway', { clockIn: false });
    other = await fx.staff('B', 'Cook', 'crewother');
});
after(async () => { await fx?.teardown(); });

describe('staff on an order', () => {
    test('the team picker lists any present staff member, whatever their title', async () => {
        const list = ok(await fx.call('GET', `${O}/team?role=crew`, A.managerToken));
        const ids = list.map((m) => m._id);
        assert.ok(ids.includes(s1.id) && ids.includes(s2.id));
        assert.ok(!ids.includes(away.id), 'not clocked in');
    });

    test('assign several staff at once; the order lists them by name', async () => {
        const o = await newOrder();
        assert.equal((await accept(o)).status, 200);
        const res = ok(await crew(o, [s1.id, s2.id]));
        assert.deepEqual(res.assignedStaffList.map((p) => p.name).sort(), [s1.name, s2.name].sort());
        assert.deepEqual(res.assignedStaff.pizza_chef, null, 'no stations are filled');
        const saved = await fx.models.FoodOrder.findById(o.id).lean();
        assert.equal(saved.kitchen.crew.length, 2);
        assert.equal(saved.kitchen.staff?.pizza_chef, undefined);
    });

    test('a person who is not clocked in, from another store, or not real is refused', async () => {
        const o = await newOrder(); await accept(o);
        assert.equal((await crew(o, [away.id])).status, 400);
        assert.equal((await crew(o, [other.id])).status, 400);
        assert.equal((await crew(o, ['nope'])).status, 400);
        assert.equal((await fx.call('PATCH', `${O}/${o.id}/assign-staff`, A.managerToken, {})).status, 400);
    });

    test('only the store manager of that store can assign', async () => {
        const o = await newOrder(); await accept(o);
        assert.equal((await fx.call('PATCH', `${O}/${o.id}/assign-staff`, A.adminToken, { staffIds: [s1.id] })).status, 403);
        assert.equal((await fx.call('PATCH', `${O}/${o.id}/assign-staff`, B.managerToken, { staffIds: [s1.id] })).status, 404);
    });

    test('an order cannot be confirmed without staff, and then goes straight to ready for the rider', async () => {
        const o = await newOrder(); await accept(o);
        assert.equal((await confirm(o)).status, 400);
        ok(await crew(o, [s1.id]));
        const done = ok(await confirm(o));
        assert.equal(done.status, 'ready');
        const saved = await fx.models.FoodOrder.findById(o.id).lean();
        assert.equal(saved.orderStatus, 'ready_for_pickup');
        assert.equal(saved.kitchen.stage, 'ready');
        assert.equal(saved.kitchen.crew[0].name, s1.name);
    });

    test('the list can be changed before confirming (the new list replaces the old)', async () => {
        const o = await newOrder(); await accept(o);
        ok(await crew(o, [s1.id, s2.id]));
        const res = ok(await crew(o, [s2.id]));
        assert.deepEqual(res.assignedStaffList.map((p) => p._id), [s2.id]);
    });
});

describe('who worked which order, in every panel', () => {
    let o;
    before(async () => {
        o = await newOrder(); await accept(o);
        ok(await crew(o, [s1.id, s2.id])); ok(await confirm(o));
    });
    test('store manager: the ready list names the staff', async () => {
        const list = ok(await fx.call('GET', `${O}?view=ready`, A.managerToken));
        const row = list.find((x) => x.orderNumber === o.ref);
        assert.equal(row.assignedStaffList.length, 2);
    });
    test('filtering the store list by a staff member finds their orders', async () => {
        const list = ok(await fx.call('GET', `${O}?view=ready&assignedStaff=${s1.id}`, A.managerToken));
        assert.ok(list.some((x) => x.orderNumber === o.ref));
        const none = ok(await fx.call('GET', `${O}?view=ready&assignedStaff=${away.id}`, A.managerToken));
        assert.ok(!none.some((x) => x.orderNumber === o.ref));
    });
    test('franchise admin: its own orders show the staff names', async () => {
        const list = ok(await fx.call('GET', '/v1/food/franchise/orders', A.adminToken));
        const row = (list.orders || list).find((x) => x.orderNumber === o.ref);
        assert.deepEqual(row.assignedStaffList.map((p) => p.name).sort(), [s1.name, s2.name].sort());
    });
    test('super admin: the order carries the staff names', async () => {
        const res = await fx.call('GET', '/v1/food/admin/orders?limit=100', fx.SA);
        const body = res.body.data;
        const list = body.orders || body.items || body;
        const row = list.find((x) => (x.orderId || x.order_id) === o.ref);
        assert.ok(row, 'order is in the super admin list');
        assert.deepEqual((row.kitchen.crew || []).map((p) => p.name).sort(), [s1.name, s2.name].sort());
    });
    test('staff performance counts the order for each person who worked it', async () => {
        const res = await fx.call('GET', '/v1/store/performance?period=daily', A.managerToken);
        const rows = res.body.data?.staff || res.body.data?.items || res.body.data || [];
        const mine = (Array.isArray(rows) ? rows : []).find((r) => r.staffId === s1.id);
        assert.ok(mine && mine.totalOrders >= 1, JSON.stringify(res.body).slice(0, 300));
    });
});

describe('super admin order by id', () => {
    test('the single-order endpoint carries the staff too', async () => {
        const o = await newOrder(); await accept(o);
        ok(await crew(o, [s1.id]));
        const res = ok(await fx.call('GET', `/v1/food/admin/orders/${o.id}`, fx.SA));
        assert.deepEqual((res.order.kitchen.crew || []).map((p) => p.name), [s1.name]);
    });
});

describe('shift time', () => {
    const setShift = (id, startTime, endTime) => fx.models.StoreManager.updateOne({ _id: id }, { $set: { 'personalDetails.startTime': startTime, 'personalDetails.endTime': endTime } });
    const clock = (d) => { const h = d.getHours(); return `${String(h % 12 || 12).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`; };

    test('staff outside their shift are not listed and cannot be assigned, inside theirs they can', async () => {
        const late = await fx.staff('A', 'Cook', 'shiftlate');
        const now = new Date();
        // a shift that ended an hour ago (starts 3 h ago) is over; a shift around now is active
        await setShift(late.id, clock(new Date(now.getTime() - 3 * 3600000)), clock(new Date(now.getTime() - 3600000)));
        let list = ok(await fx.call('GET', `${O}/team?role=crew`, A.managerToken));
        assert.ok(!list.map((m) => m._id).includes(late.id), 'clocked in but shift over: not offered');
        const o = await newOrder(); ok(await accept(o));
        const refused = await crew(o, [late.id]);
        assert.equal(refused.status, 400);
        assert.match(JSON.stringify(refused.body), /shift/i);

        await setShift(late.id, clock(new Date(now.getTime() - 3600000)), clock(new Date(now.getTime() + 3600000)));
        list = ok(await fx.call('GET', `${O}/team?role=crew`, A.managerToken));
        assert.ok(list.map((m) => m._id).includes(late.id));
        ok(await crew(o, [late.id]));
    });
});
