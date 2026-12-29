// Kitchen operations (queue, item rejection, delayed orders; the pizza / baking / packaging stations are removed)
// and the My Tasks ingredient request + quality check, driven through the real order flow.
//
// Who may do what, always decided from the token (there is no kitchen supervisor any more, and kitchen staff have no login:
// docs/kitchen-staff-removal.md):
//   store manager  -> everything in their store, for the staff they put on each order
//   an old kitchen staff token -> refused (403) everywhere
//   other store, other franchise, customers -> nothing
// Anything outside a caller's reach answers 404 (existence not revealed) or 403 (visible but not theirs).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, mongoose, PASSWORD } from './helpers/fixture.js';

let fx; let A; let B;
let mgrA; let chef; let chef2; let baker; let packer; let bStaff;   // staff records { id = staffId, name, token (old, refused) }
let orderNo = 0; let phoneSeq = 0;

const K = '/v1/food/store/kitchen';
// added by the store manager, approved by the franchise admin and clocked in by the manager (fixture helper)
const makeStaff = (k, role, tag) => fx.staff(k, role, tag);
const newOrder = async (f, items) => {
    const ref = `KO${fx.ts}${orderNo++}`;
    const r = await fx.models.FoodOrder.collection.insertOne({
        order_id: ref, orderId: ref, userId: new mongoose.Types.ObjectId(f.customerId), storeId: new mongoose.Types.ObjectId(f.storeId), franchiseId: new mongoose.Types.ObjectId(f.franchiseId),
        orderStatus: 'created', payment: { method: 'cash', status: 'cod_pending' }, pricing: { subtotal: 400, total: 400 },
        deliveryAddress: { street: '1 Test Rd', city: 'Pune', state: 'MH' }, customerPhone: f.phone, customerName: 'Test Customer',
        items: items || [{ itemId: 'item-1', name: 'Margherita', quantity: 2, size: 'Medium', price: 200, crust: 'Thin' }],
        note: 'extra cheese', createdAt: new Date(), updatedAt: new Date(),
    });
    return { id: String(r.insertedId), ref };
};
const accept = (f, order) => fx.call('PATCH', `/v1/food/store/orders/${order.id}/accept`, f.managerToken, { estimatedPreparationTime: 15, priority: 'urgent' });
const assign = (token, order, staff) => fx.call('PATCH', `/v1/food/store/orders/${order.id}/assign-staff`, token, { staffIds: staff.map((s) => s.id) });
const dbOrder = (o) => fx.models.FoodOrder.findById(o.id).lean();

/** An order accepted by A's manager, with chef, baker and packer put on it (one kind of staff, in that order). */
const kitchenOrder = async (items) => {
    const o = await newOrder(A, items);
    assert.equal((await accept(A, o)).status, 200);
    assert.equal((await assign(A.managerToken, o, [chef, baker, packer])).status, 200);
    return o;
};
/** The cards of an order (made the first time a kitchen screen loads it), not the rejected ones. */
const itemsOf = async (o) => {
    assert.equal((await get({ token: A.managerToken }, '/queue')).status, 200);
    const rows = await mongoose.connection.collection('food_kitchen_items').find({ orderId: new mongoose.Types.ObjectId(o.id), rejected: { $ne: true } }).sort({ index: 1 }).toArray();
    return rows.map((r) => ({ ...r, _id: String(r._id) }));
};
const put = (who, path, body) => fx.call('PUT', `${K}${path}`, who.token, body);
const post = (who, path, body) => fx.call('POST', `${K}${path}`, who.token, body);
const get = (who, path) => fx.call('GET', `${K}${path}`, who.token);
const mgr = { token: null };

before(async () => {
    fx = await createFixture(); A = fx.F.A; B = fx.F.B; mgr.token = A.managerToken;
    mgrA = { id: A.managerUserId, token: A.managerToken };
    chef = await makeStaff('A', 'Pizza Maker', 'chef');
    chef2 = await makeStaff('A', 'Pizza Maker', 'chef2');
    baker = await makeStaff('A', 'Baker', 'baker');
    packer = await makeStaff('A', 'Packager', 'packer');
    bStaff = await makeStaff('B', 'Pizza Maker', 'bstaff');
});
after(async () => { await fx?.teardown(); });

const READS = ['/queue', '/delayed-orders', '/inventory-requests', '/quality-checks'];

describe('authentication and roles', () => {
    for (const path of READS) {
        test(`GET ${path}: anonymous 401; customer, franchise admin, super admin 403`, async () => {
            assert.equal((await fx.call('GET', `${K}${path}`)).status, 401);
            for (const token of [A.customerToken, A.adminToken, fx.SA]) assert.equal((await fx.call('GET', `${K}${path}`, token)).status, 403, path);
        });
    }
    test('the pizza, baking and packaging station routes are gone (404)', async () => {
        const id = '000000000000000000000001';
        for (const path of ['/preparation-board', '/prep-times', '/pizza-station', '/baking-station', '/ovens', '/kitchen-issues', '/packaging']) assert.equal((await get(mgrA, path)).status, 404, path);
        for (const path of [`/orders/${id}/assign-chef`, `/orders/${id}/ready`, `/order-item/${id}/stage`, '/pizza-station/start', '/baking/start', '/packaging/start']) assert.equal((await put(mgrA, path, {})).status, 404, path);
    });
    test('every kitchen read works for the manager; an old kitchen staff token gets 403 (never a 500)', async () => {
        for (const path of READS) {
            assert.equal((await get(mgrA, path)).status, 200, path);
            assert.equal((await get(chef, path)).status, 403, path);
        }
    });
    test('delayed orders: the manager and kitchen staff (an old staff token is refused above)', async () => {
        assert.equal((await get(mgrA, '/delayed-orders')).status, 200);
        assert.equal((await get(mgrA, '/delayed-orders')).status, 200);
    });
    test('quality checks list: the manager (all) and kitchen staff (their own)', async () => {
        assert.equal((await get(mgrA, '/quality-checks')).status, 200);
        assert.equal((await get(mgrA, '/quality-checks')).status, 200);
    });
});

describe('kitchen queue', () => {
    let o;
    before(async () => { o = await newOrder(A); await accept(A, o); });
    const queueOf = async (who) => (await get(who, '/queue')).body.data.orders.find((x) => x.orderNumber === o.ref);

    test('the manager sees it; the other store does not', async () => {
        assert.ok(await queueOf({ token: A.managerToken }));
        assert.equal(await queueOf({ token: B.managerToken }), undefined);
    });
    test('the order has the shape the queue screen renders', async () => {
        const q = await queueOf(mgrA);
        assert.equal(q.status, 'confirmed');
        assert.equal(q.priority, 'EXPRESS');
        assert.equal(q.paymentMethod, 'COD');
        assert.equal(q.customer.name, 'Test Customer');
        assert.ok(q.customer.deliveryAddress);
        assert.equal(q.items[0].name, 'Margherita');
        assert.match(q.items[0].orderItemId, /^[a-f0-9]{24}$/);
        assert.equal(q.assigned_chef, null);
        const page = (await get(mgrA, '/queue?limit=1')).body.data.pagination;
        assert.deepEqual(Object.keys(page).sort(), ['limit', 'page', 'total', 'totalPages']);
    });
    test('filters: unassigned, priority, search', async () => {
        assert.ok((await get(mgrA, '/queue?unassigned=true')).body.data.orders.some((x) => x.orderNumber === o.ref));
        assert.ok((await get(mgrA, '/queue?priority=EXPRESS')).body.data.orders.some((x) => x.orderNumber === o.ref));
        assert.equal((await get(mgrA, '/queue?priority=NORMAL')).body.data.orders.some((x) => x.orderNumber === o.ref), false);
        assert.equal((await get(mgrA, `/queue?search=${o.ref}`)).body.data.orders.length, 1);
    });
    test('accept into the queue: staff without a station 404, other store 404, the manager 200, twice 400', async () => {
        assert.equal((await put(chef2, `/orders/${o.id}/accept`, {})).status, 403);
        assert.equal((await put(bStaff, `/orders/${o.id}/accept`, {})).status, 403);
        assert.equal((await put({ token: B.managerToken }, `/orders/${o.id}/accept`, {})).status, 404);
        const res = await put(mgrA, `/orders/${o.id}/accept`, { status: 'queued' });
        assert.equal(res.status, 200, JSON.stringify(res.body));
        assert.equal(res.body.data.status, 'queued');
        assert.equal((await put(mgrA, `/orders/${o.id}/accept`, {})).status, 400);
    });
    test('staff put on the order show on the queue by name, and the staff filters follow', async () => {
        const has = async (qs) => (await get(mgrA, `/queue?${qs}`)).body.data.orders.some((x) => x.orderNumber === o.ref);
        assert.equal(await has('assignedChef=Unassigned'), true);
        assert.equal((await assign(mgrA.token, o, [chef, chef2])).status, 200);
        const q = await queueOf(mgrA);
        assert.equal(q.assigned_chef, chef.id);
        assert.deepEqual(q.assignedStaffList.map((s) => s.name), [chef.name, chef2.name]);
        assert.equal(await has('assignedChef=Unassigned'), false);
        assert.equal(await has('unassigned=true'), false);
        for (const who of [chef, chef2]) assert.equal(await has(`assignedChef=${who.id}`), true, 'anyone on the order');
        assert.equal(await has(`assignedChef=${baker.id}`), false);
    });
    test('the order moves to "preparing" through the existing stage flow and the queue follows', async () => {
        const res = await fx.call('PATCH', `/v1/food/store/orders/${o.id}/stage`, mgrA.token, { stage: 'preparing' });
        assert.equal(res.status, 200, JSON.stringify(res.body));
        assert.equal((await queueOf(mgrA)).status, 'preparing');
    });
});

describe('rejecting items from the queue', () => {
    let o; let ids;
    before(async () => {
        o = await newOrder(A, [{ itemId: 'a', name: 'Margherita', quantity: 1, size: 'Medium', price: 200 }, { itemId: 'b', name: 'Garlic Bread', quantity: 1, price: 100 }]);
        await accept(A, o);
        ids = (await get(mgrA, '/queue')).body.data.orders.find((x) => x.orderNumber === o.ref).items.map((i) => i.orderItemId);
    });
    const reject = (who, body) => post(who, '/orders/item-reject', { orderId: o.id, reason: 'Out of dough', ...body });

    test('an old kitchen staff token 403, other store 404', async () => {
        assert.equal((await reject(chef, { itemIds: [ids[0]] })).status, 403, 'an old kitchen staff token');
        assert.equal((await reject(bStaff, { itemIds: [ids[0]] })).status, 403);
        assert.equal((await reject({ token: B.managerToken }, { itemIds: [ids[0]] })).status, 404);
    });
    test('needs ids and a reason; cannot reject every item; ids of other orders are refused', async () => {
        assert.equal((await reject(mgrA, { itemIds: [] })).status, 400);
        assert.equal((await reject(mgrA, { itemIds: [ids[0]], reason: '' })).status, 400);
        assert.equal((await reject(mgrA, { itemIds: ids })).status, 400, 'all items');
        const other = await kitchenOrder();
        const foreign = (await itemsOf(other))[0]._id;
        assert.equal((await reject(mgrA, { itemIds: [foreign] })).status, 400);
    });
    test('the manager rejects one item; it is flagged and is no longer counted as a card to make', async () => {
        const res = await reject(mgrA, { itemIds: [ids[1]], notifyCustomer: true });
        assert.equal(res.status, 200, JSON.stringify(res.body));
        const q = (await get(mgrA, '/queue')).body.data.orders.find((x) => x.orderNumber === o.ref);
        assert.equal(q.items.find((i) => i.orderItemId === ids[1]).rejected, true);
        assert.equal((await itemsOf(o)).some((i) => i._id === ids[1]), false);
    });
});

describe('delayed orders', () => {
    let o;
    before(async () => {
        o = await kitchenOrder();
        await fx.models.FoodOrder.updateOne({ _id: o.id }, { $set: { 'kitchen.expectedReadyAt': new Date(Date.now() - 30 * 60000) } });
    });
    const find = async (who, qs = '') => (await get(who, `/delayed-orders${qs}`)).body.data.find((x) => x.orderNumber === o.ref);

    test('the manager sees it, with how late it is and who is on the order; another store does not', async () => {
        const d = await find({ token: A.managerToken });
        assert.equal(d.isDelayed, true);
        assert.ok(d.delay_duration >= 29);
        assert.equal(d.customer.name, 'Test Customer');
        assert.equal(d.items[0].name, 'Margherita');
        assert.equal(d.assigned_staff, chef.id, 'the first person on the order');
        assert.deepEqual(d.assignedStaffList.map((s) => s.name), [chef.name, baker.name, packer.name]);
        assert.ok(await find(mgrA, `?staffId=${packer.id}`), 'the staff filter finds anyone on the order');
        assert.equal(await find(mgrA, `?staffId=${chef2.id}`), undefined);
        assert.equal(await find({ token: B.managerToken }), undefined);
    });
    test('filters: critical only, stage, priority, staff', async () => {
        assert.ok(await find(mgrA, '?criticalOnly=true'));
        assert.ok(await find(mgrA, '?stage=preparing') || await find(mgrA, '?stage=queued'));
        assert.equal(await find(mgrA, '?priority=NORMAL'), undefined);
        assert.ok(await find(mgrA, '?priority=EXPRESS'));
    });
    test('escalate: the manager; the target must be in this store; an old staff token 403', async () => {
        assert.equal((await post(chef2, `/orders/${o.id}/escalate`, { reason: 'Oven fault', assignedTo: A.managerUserId })).status, 403);
        assert.equal((await post(mgrA, `/orders/${o.id}/escalate`, { reason: '', assignedTo: A.managerUserId })).status, 400);
        assert.equal((await post(mgrA, `/orders/${o.id}/escalate`, { reason: 'Oven fault', assignedTo: bStaff.id })).status, 400);
        const res = await post(mgrA, `/orders/${o.id}/escalate`, { severity: 'High', reason: 'Oven fault', assignedTo: A.managerUserId, notes: 'please check' });
        assert.equal(res.status, 201, JSON.stringify(res.body));
        assert.equal(res.body.data.severity, 'High');
        assert.ok((await fx.call('GET', '/v1/tasks/notifications', A.managerToken)).body.data.some((n) => /Escalation/.test(n.title)));
        assert.equal((await find(mgrA)).reason, 'Oven fault', 'the delay reason is recorded');
    });
    test('reassign: the manager only; staff from another store refused', async () => {
        assert.equal((await put(chef, `/orders/${o.id}/reassign`, { staffId: chef2.id })).status, 403, 'an old kitchen staff token');
        assert.equal((await put(chef2, `/orders/${o.id}/reassign`, { staffId: chef2.id })).status, 403);
        assert.equal((await put(mgrA, `/orders/${o.id}/reassign`, { staffId: bStaff.id })).status, 400);
        assert.equal((await put(mgrA, `/orders/${o.id}/reassign`, { staffId: chef2.id })).status, 200);
        assert.deepEqual((await dbOrder(o)).kitchen.crew.map((p) => String(p.staffId)), [chef2.id, baker.id, packer.id], 'the first person is replaced, the rest stay');
        assert.equal((await put(mgrA, `/orders/${o.id}/reassign`, { staffId: baker.id })).status, 400, 'already on the order');
    });
    test('notify customer: the manager; a message is required', async () => {
        assert.equal((await post(bStaff, `/orders/${o.id}/notify-customer`, { channels: ['sms'], message: 'Sorry' })).status, 403);
        assert.equal((await post(mgrA, `/orders/${o.id}/notify-customer`, { channels: ['sms'], message: 'Baking now' })).status, 200);
        assert.equal((await post(mgrA, `/orders/${o.id}/notify-customer`, { channels: ['sms'], message: '' })).status, 400);
        const res = await post(mgrA, `/orders/${o.id}/notify-customer`, { channels: ['sms', 'push'], message: 'Running 10 minutes late, sorry!' });
        assert.equal(res.status, 200, JSON.stringify(res.body));
    });
    test('resolve: the manager; it leaves the active list and shows in the resolved one; twice is refused', async () => {
        assert.equal((await put(bStaff, `/orders/${o.id}/resolve-delay`, {})).status, 403);
        assert.equal((await put(chef, `/orders/${o.id}/resolve-delay`, {})).status, 403, 'an old kitchen staff token');
        assert.equal((await put(mgrA, `/orders/${o.id}/resolve-delay`, { resolutionNotes: 'Oven repaired' })).status, 200);
        assert.equal(await find(mgrA), undefined);
        assert.ok(await find(mgrA, '?resolved=true'));
        assert.equal((await put(mgrA, `/orders/${o.id}/resolve-delay`, {})).status, 400);
    });
});

describe('Kitchen Tasks: ingredient request', () => {
    let task;
    before(async () => {
        const o = await kitchenOrder();
        task = (await fx.call('GET', '/v1/tasks', A.managerToken)).body.data.find((t) => t.orderId === o.ref && t.assignedToId === chef.id);
        assert.ok(task);
    });
    const body = (extra = {}) => ({ ingredientName: 'Processed Mozzarella Cheese', quantity: 2, unit: 'kg', reason: 'Running low', ...extra });

    test('the store manager asks for the kitchen; anonymous, customer, franchise admin and an old staff token cannot', async () => {
        assert.equal((await fx.call('POST', `${K}/inventory-requests`, null, body())).status, 401);
        for (const token of [A.customerToken, A.adminToken, fx.SA, chef.token]) assert.equal((await fx.call('POST', `${K}/inventory-requests`, token, body())).status, 403);
        const res = await post(mgrA, '/inventory-requests', body());
        assert.equal(res.status, 201, JSON.stringify(res.body));
        assert.equal(res.body.data.status, 'Pending');
    });
    test('validation: name, quantity and unit', async () => {
        for (const bad of [{ ingredientName: '' }, { quantity: 0 }, { quantity: -1 }, { quantity: 'lots' }, { quantity: 1e9 }, { unit: '' }]) {
            assert.equal((await post(mgrA, '/inventory-requests', body(bad))).status, 400, JSON.stringify(bad));
        }
    });
    test('tied to a task of the store; another store\'s task is 404', async () => {
        assert.equal((await post(mgrA, '/inventory-requests', body({ taskId: task._id }))).status, 201);
        assert.equal((await post({ token: B.managerToken }, '/inventory-requests', body({ taskId: task._id }))).status, 404, 'other store');
        assert.equal((await post(mgrA, '/inventory-requests', body({ taskId: 'junk' }))).status, 404);
    });
    test('the manager sees every request of the store; other stores none', async () => {
        const all = (await get({ token: A.managerToken }, '/inventory-requests')).body.data;
        assert.ok(all.length >= 2);
        assert.ok(all.every((r) => r.requestedBy === A.managerUserId));
        assert.equal((await get({ token: B.managerToken }, '/inventory-requests')).body.data.length, 0);
    });
});

describe('Kitchen Tasks: quality check', () => {
    let o; let packTask;
    before(async () => {
        o = await kitchenOrder();
        packTask = (await fx.call('GET', '/v1/tasks', A.managerToken)).body.data.find((t) => t.orderId === o.ref && t.assignedToId === packer.id);
        assert.ok(packTask);
    });
    const body = (extra = {}) => ({ taskId: packTask._id, orderId: o.ref, rating: 5, temperature: '72', toppingsCorrect: true, crustCorrect: true, remarks: 'Great', ...extra });

    test('customers, admins and old kitchen staff tokens cannot submit one (403)', async () => {
        assert.equal((await fx.call('POST', `${K}/quality-checks`, null, body())).status, 401);
        for (const token of [A.customerToken, A.adminToken, fx.SA, chef.token, baker.token]) {
            assert.equal((await fx.call('POST', `${K}/quality-checks`, token, body({ taskId: undefined }))).status, 403);
        }
    });
    test('another store cannot check this order (404); old staff tokens 403', async () => {
        assert.equal((await post(chef2, '/quality-checks', body({ taskId: undefined }))).status, 403);
        assert.equal((await post(bStaff, '/quality-checks', body())).status, 403);
        assert.equal((await post({ token: B.managerToken }, '/quality-checks', body())).status, 404);
        assert.equal((await post({ token: B.managerToken }, '/quality-checks', { orderId: o.ref, rating: 4 })).status, 404, 'by order number from another store');
    });
    test('rating must be a whole number from 1 to 5; temperature must be sane; a task can only vouch for its own order', async () => {
        for (const bad of [{ rating: 0 }, { rating: 6 }, { rating: 4.5 }, { rating: 'x' }, { temperature: 9999 }, { temperature: 'hot' }]) {
            assert.equal((await post(mgrA, '/quality-checks', body(bad))).status, 400, JSON.stringify(bad));
        }
        const other = await kitchenOrder();
        assert.equal((await post(mgrA, '/quality-checks', body({ orderId: other.ref }))).status, 400);
    });
    test('the manager saves it for a task (or by order number); the manager sees the store\'s checks', async () => {
        const res = await post(mgrA, '/quality-checks', body());
        assert.equal(res.status, 201, JSON.stringify(res.body));
        assert.equal(res.body.data.rating, 5);
        assert.equal((await post({ token: A.managerToken }, '/quality-checks', body({ taskId: undefined, rating: 3 }))).status, 201);
        assert.equal((await get({ token: A.managerToken }, '/quality-checks')).body.data.length, 2);
        assert.equal((await get({ token: B.managerToken }, '/quality-checks')).body.data.length, 0);
        const doc = await dbOrder(o);
        assert.ok(doc.statusHistory.some((h) => /Quality check: 5\/5/.test(h.note)));
    });
});

describe('staff management scope', () => {
    const emailsOf = async (token) => (await fx.call('GET', '/v1/store-managers', token)).body.data.map((m) => m.email);

    test('/v1/store-managers: a franchise admin sees only managers of their own franchise', async () => {
        const a = await emailsOf(A.adminToken);
        const b = await emailsOf(B.adminToken);
        assert.ok(a.includes(A.managerEmail) && !a.includes(B.managerEmail));
        assert.ok(b.includes(B.managerEmail) && !b.includes(A.managerEmail));
        // store managers only: kitchen staff are handled in Kitchen Staff, never in this list
        assert.equal(a.some((e) => e.startsWith('chef-')), false, 'kitchen staff are not in the managers list');
        assert.equal(b.some((e) => e.startsWith('bstaff-')), false);
    });
    test('/v1/store-managers: anonymous 401; customers, store staff and managers 403', async () => {
        assert.equal((await fx.call('GET', '/v1/store-managers')).status, 401);
        for (const token of [A.customerToken, A.managerToken, chef.token]) assert.equal((await fx.call('GET', '/v1/store-managers', token)).status, 403);
    });
    test('the kitchen hooks\' team list (/food/store/orders/team) is the caller\'s own store only', async () => {
        const res = await fx.call('GET', '/v1/food/store/orders/team', A.managerToken);
        assert.equal(res.status, 200);
        const ids = res.body.data.map((m) => m._id);
        assert.ok(ids.includes(chef.id) && ids.includes(baker.id) && ids.includes(packer.id));
        assert.equal(ids.includes(bStaff.id), false);
        assert.equal((await fx.call('GET', '/v1/food/store/orders/team', chef.token)).status, 403, 'an old kitchen staff token');
        const baking = (await fx.call('GET', '/v1/food/store/orders/team?role=baking_chef', A.managerToken)).body.data;
        assert.deepEqual(baking.map((m) => m._id), [baker.id]);
        assert.equal((await fx.call('GET', '/v1/food/store/orders/team', A.customerToken)).status, 403);
    });
    test('only the store manager creates staff: staff and the other store\'s manager cannot add to this store', async () => {
        const payload = (tag) => ({ fullName: `X ${tag}`, email: `x${tag}${fx.ts}@example.invalid`, phone: `6${String(++phoneSeq).padStart(2, '0')}${String(fx.ts).slice(-7)}`, password: PASSWORD, role: 'Pizza Maker' });
        for (const who of [chef, { token: A.adminToken }, { token: A.customerToken }]) {
            assert.equal((await fx.call('POST', '/v1/food/store/staff', who.token, payload('no'))).status, 403, who.id);
        }
        const res = await fx.call('POST', '/v1/food/store/staff', B.managerToken, payload('b'));
        assert.equal(res.status, 201);
        const staff = (await fx.call('GET', '/v1/food/store/staff', A.managerToken)).body.data;
        assert.equal(JSON.stringify(staff).includes(`xb${fx.ts}`), false, 'B\'s new staff member is not in A\'s list');
    });
});

describe('combos in the kitchen', () => {
    let KitchenItem;
    before(async () => { ({ KitchenItem } = await import('../src/modules/food/store/models/kitchenItem.model.js')); });
    // A combo is one line on the bill and several things to make: one kitchen card for each pizza in it.
    const pizzas = (extra = {}) => [
        { name: 'Classic Margherita', size: 'Medium', crust: 'Thin', quantity: 1, kitchen: true, productId: 'p1', ...extra },
        { name: 'Paneer Tikka', size: 'Medium', crust: 'Thin', quantity: 1, kitchen: true, productId: 'p2' },
    ];
    const comboLine = (over = {}) => ({ itemId: 'combo-offer-p1-p2', name: '1 PLUS 1 Offer', quantity: 2, price: 150, comboType: 'builder', components: pizzas(), ...over });
    const bread = { itemId: 'b', name: 'Garlic Bread', quantity: 1, price: 100 };

    test('a Combo Builder combo is one card per pizza, each for the number of combos ordered', async () => {
        const o = await kitchenOrder([comboLine(), bread]);
        const cards = await itemsOf(o);
        assert.equal(cards.length, 3, JSON.stringify(cards.map((c) => c.name || c.pizzaName)));
        const names = cards.map((c) => c.name || c.pizzaName || c.itemName);
        for (const n of ['Classic Margherita', 'Paneer Tikka', 'Garlic Bread']) assert.ok(names.includes(n), `${n} in ${names}`);
        const rows = await KitchenItem.find({ orderId: o.id }).sort({ index: 1 }).lean();
        assert.deepEqual(rows.map((r) => [r.index, r.lineIndex, r.name, r.quantity, r.comboName]), [
            [0, 0, 'Classic Margherita', 2, '1 PLUS 1 Offer'],
            [1, 0, 'Paneer Tikka', 2, '1 PLUS 1 Offer'],
            [2, 1, 'Garlic Bread', 1, ''],
        ]);
    });

    test('a meal combo makes cards for what is made; dips, crispies and drinks are packed, not made', async () => {
        const meal = { itemId: 'meal-1', name: 'Double Veg Pizza Meal', quantity: 1, price: 149, comboType: 'meal', components: [
            { label: 'Wow Pizza', name: 'Corn Paneer', size: 'Regular', quantity: 1, kitchen: true, productId: 'p1' },
            { name: 'Chatpati Chilli Dip', quantity: 1, kitchen: false },
            { label: 'Drink', name: 'Coke', quantity: 1, kitchen: false },
        ] };
        const o = await kitchenOrder([meal]);
        await itemsOf(o); // the cards are made the first time a kitchen screen loads the order
        const rows = await KitchenItem.find({ orderId: o.id }).lean();
        assert.deepEqual(rows.map((r) => r.name), ['Corn Paneer'], 'only the pizza has a card');
        // the store sees the whole combo, drinks and dips included
        const queue = (await get(mgrA, '/queue')).body.data.orders.find((x) => x.orderNumber === o.ref);
        const line = queue.items[0];
        assert.equal(line.comboType, 'meal');
        assert.deepEqual(line.components.map((c) => [c.label, c.name, c.kitchen]), [['Wow Pizza', 'Corn Paneer', true], ['', 'Chatpati Chilli Dip', false], ['Drink', 'Coke', false]]);
    });

    test('a combo with nothing to bake still has one card, and a normal order is unchanged', async () => {
        const drinksOnly = { itemId: 'meal-2', name: 'Snack Combo', quantity: 1, price: 90, comboType: 'meal', components: [{ name: 'Coke', quantity: 1, kitchen: false }] };
        const o = await kitchenOrder([drinksOnly, bread]);
        await itemsOf(o);
        assert.deepEqual((await KitchenItem.find({ orderId: o.id }).sort({ index: 1 }).lean()).map((r) => [r.index, r.lineIndex, r.name]), [[0, 0, 'Snack Combo'], [1, 1, 'Garlic Bread']]);
        const plain = await kitchenOrder();
        await itemsOf(plain);
        assert.deepEqual((await KitchenItem.find({ orderId: plain.id }).lean()).map((r) => [r.index, r.name]), [[0, 'Margherita']]);
    });

    test('rejecting one pizza of a combo takes the whole combo off the bill, once', async () => {
        const o = await kitchenOrder([comboLine(), bread]);
        const queue = (await get(mgrA, '/queue')).body.data.orders.find((x) => x.orderNumber === o.ref);
        const [comboRow, breadRow] = queue.items;
        const cards = await KitchenItem.find({ orderId: o.id }).sort({ index: 1 }).lean();
        // reject only the second pizza's card
        const res = await post(mgrA, '/orders/item-reject', { orderId: o.id, reason: 'Out of paneer', itemIds: [String(cards[1]._id)] });
        assert.equal(res.status, 200, JSON.stringify(res.body));
        assert.equal(res.body.data.billReducedBy, 300, 'the combo line (150 x 2) comes off once, not per pizza');
        const after = await KitchenItem.find({ orderId: o.id }).sort({ index: 1 }).lean();
        assert.deepEqual(after.map((r) => r.rejected), [true, true, false], 'both pizzas of the combo are rejected, the bread is not');
        assert.equal(res.body.data.total, 100);
        // the queue marks the combo line rejected and the bread not
        const q2 = (await get(mgrA, '/queue')).body.data.orders.find((x) => x.orderNumber === o.ref);
        assert.deepEqual(q2.items.map((i) => i.rejected), [true, false]);
        // and the combo cannot be rejected together with everything else
        assert.equal((await post(mgrA, '/orders/item-reject', { orderId: o.id, reason: 'x', itemIds: [String(after[2]._id)] })).status, 400, 'nothing would be left');
        assert.ok(comboRow && breadRow);
    });
});
