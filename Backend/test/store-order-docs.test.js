// Store manager documents: completed orders report (/v1/food/store/orders/export, JSON or ?format=csv), the same report
// emailed to the manager's own account email (/export/email), and an order's tax invoice (/:orderId/invoice).
// Store from the token: another store's order is 404, another role 403.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, mongoose } from './helpers/fixture.js';

const O = '/v1/food/store/orders';
let fx; let A; let B;
const orders = {};
let seq = 0;
const RIDER = new mongoose.Types.ObjectId();

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(12, 0, 0, 0); return d; };

async function seed(f, { status, at = new Date(), pricing, items, extra = {} }) {
    const ref = `DOC${fx.ts}${seq++}`;
    const doc = {
        order_id: ref, orderId: ref, userId: new mongoose.Types.ObjectId(f.customerId), storeId: new mongoose.Types.ObjectId(f.storeId),
        franchiseId: new mongoose.Types.ObjectId(f.franchiseId), orderStatus: status, payment: { method: 'cash', status: 'paid' },
        pricing: pricing || { subtotal: 400, discount: 0, handlingFee: 0, packagingFee: 20, deliveryFee: 30, platformFee: 5, tax: 20, gstRate: 5, total: 475 },
        deliveryAddress: { street: '1 Test Rd', city: 'Pune', state: 'MH' }, customerName: 'Doc Customer', customerPhone: '9000000001',
        items: items || [{ itemId: 'm', name: 'Margherita', size: 'Medium', quantity: 2, price: 200 }],
        kitchen: { stage: 'ready' }, createdAt: at, updatedAt: new Date(), ...extra,
    };
    const r = await fx.models.FoodOrder.collection.insertOne(doc);
    return { id: String(r.insertedId), ref };
}

before(async () => {
    fx = await createFixture(); A = fx.F.A; B = fx.F.B;
    await fx.models.FoodOrder.deleteMany({});
    await mongoose.connection.collection('food_delivery_partners').insertOne({ _id: RIDER, name: 'Doc Rider', phone: '9333333333', status: 'approved' });
    orders.today = await seed(A, {
        status: 'delivered',
        items: [{ itemId: 'm', name: 'Farmhouse', quantity: 1, price: 400 }],
        extra: { customerName: '=HYPERLINK("x")', dispatch: { deliveryPartnerId: RIDER }, ratings: { store: { rating: 4, ratedAt: new Date() } }, kitchen: { stage: 'ready', crew: [{ staffId: new mongoose.Types.ObjectId(), name: 'Cook One' }] } },
    });
    orders.pickedUp = await seed(A, { status: 'picked_up' });
    orders.preparing = await seed(A, { status: 'preparing' });          // not completed: not in the report
    orders.cancelled = await seed(A, { status: 'cancelled_by_store' }); // not completed, and no invoice
    orders.old = await seed(A, { status: 'delivered', at: daysAgo(10) });
    orders.b = await seed(B, { status: 'delivered' });
});
after(async () => { await fx?.teardown(); });

describe('completed orders report', () => {
    test('today by default: completed orders of this store only, with totals', async () => {
        const r = await fx.call('GET', `${O}/export`, A.managerToken);
        assert.equal(r.status, 200, JSON.stringify(r.body));
        const d = r.body.data;
        assert.deepEqual(d.rows.map((x) => x.orderId).sort(), [orders.today.ref, orders.pickedUp.ref].sort());
        assert.equal(d.totals.orders, 2);
        assert.equal(d.totals.total, 950);
        assert.equal(d.totals.cgst, 20);
        const row = d.rows.find((x) => x.orderId === orders.today.ref);
        assert.equal(row.rider, 'Doc Rider');
        assert.equal(row.rating, 4);
        assert.equal(row.staff, 'Cook One');
        assert.equal(row.taxable, 400);
        assert.equal(row.cgst, 10);
        assert.equal(row.sgst, 10);
        assert.match(d.fileName, /^completed-orders_\d{4}-\d{2}-\d{2}_to_\d{4}-\d{2}-\d{2}\.csv$/);
    });
    test('a date range picks older orders; bad ranges are refused', async () => {
        const r = await fx.call('GET', `${O}/export?from=${ymd(daysAgo(15))}&to=${ymd(new Date())}`, A.managerToken);
        assert.equal(r.status, 200);
        assert.equal(r.body.data.totals.orders, 3);
        assert.equal((await fx.call('GET', `${O}/export?from=${ymd(new Date())}&to=${ymd(daysAgo(3))}`, A.managerToken)).status, 400, 'end before start');
        assert.equal((await fx.call('GET', `${O}/export?from=2020-01-01&to=${ymd(new Date())}`, A.managerToken)).status, 400, 'more than a year');
    });
    test('CSV download: a real file, formulas kept as text', async () => {
        const r = await fx.call('GET', `${O}/export?format=csv`, A.managerToken);
        assert.equal(r.status, 200);
        assert.match(r.headers['content-type'], /text\/csv/);
        assert.match(r.headers['content-disposition'], /attachment; filename="completed-orders_/);
        const lines = r.text.replace(/^\uFEFF/, '').split('\r\n');
        assert.equal(lines.length, 3, 'header + 2 orders');
        assert.match(lines[0], /^Order ID,Placed at,/);
        assert.ok(r.text.includes(`"'=HYPERLINK(""x"")"`), 'a cell starting with = is written as text');
        assert.ok(!r.text.includes(orders.b.ref), 'no other store');
    });
    test('store B sees only its own; other roles are refused', async () => {
        const r = await fx.call('GET', `${O}/export`, B.managerToken);
        assert.deepEqual(r.body.data.rows.map((x) => x.orderId), [orders.b.ref]);
        assert.equal((await fx.call('GET', `${O}/export`, A.adminToken)).status, 403);
        assert.equal((await fx.call('GET', `${O}/export`, A.customerToken)).status, 403);
    });
});

describe('report by email', () => {
    test('goes only to the signed-in manager\'s own email, with the CSV attached', async () => {
        const { setEmailSenderForTests } = await import('../src/utils/email.js');
        const sent = [];
        setEmailSenderForTests(async (mail) => { sent.push(mail); return true; });
        try {
            const r = await fx.call('POST', `${O}/export/email`, A.managerToken, { to: 'someone-else@example.invalid' });
            assert.equal(r.status, 200, JSON.stringify(r.body));
            assert.equal(sent.length, 1);
            assert.equal(sent[0].to, A.managerEmail, 'never to an address from the request');
            assert.match(sent[0].attachments[0].filename, /\.csv$/);
            assert.ok(sent[0].attachments[0].content.includes(orders.today.ref));

            setEmailSenderForTests(async () => false);
            assert.equal((await fx.call('POST', `${O}/export/email`, A.managerToken, {})).status, 502, 'a failed send is reported, not faked');
        } finally {
            setEmailSenderForTests(null);
        }
    });
});

describe('tax invoice', () => {
    test('company GSTIN from Business Settings, outlet, lines and GST as charged', async () => {
        const { FoodBusinessSettings } = await import('../src/modules/food/admin/models/businessSettings.model.js');
        let r = await fx.call('GET', `${O}/${orders.today.id}/invoice`, A.managerToken);
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.ok(r.body.data.missing.includes('GSTIN'), 'says what is missing instead of inventing a GSTIN');

        await FoodBusinessSettings.deleteMany({});
        await FoodBusinessSettings.collection.insertOne({ companyName: 'Papa Veg Pizza Pvt Ltd', gstin: '27AAAPL1234C1ZV', address: '1 HQ Road', state: 'Maharashtra', createdAt: new Date() });
        r = await fx.call('GET', `${O}/${orders.today.ref}/invoice`, A.managerToken);   // the order number works too
        assert.equal(r.status, 200);
        const inv = r.body.data;
        assert.equal(inv.invoiceNumber, `INV-${orders.today.ref}`);
        assert.equal(inv.seller.gstin, '27AAAPL1234C1ZV');
        assert.equal(inv.seller.name, 'Papa Veg Pizza Pvt Ltd');
        assert.deepEqual(inv.missing, []);
        assert.equal(inv.sac, '996331');
        assert.deepEqual(inv.lines.map((l) => [l.quantity, l.rate, l.amount]), [[1, 400, 400]]);
        assert.deepEqual([inv.charges.taxable, inv.charges.cgst, inv.charges.sgst, inv.charges.total], [400, 10, 10, 475]);
    });
    test('franchise admin: the same invoice for an order of their stores; another franchise 404, store manager 403, cancelled 400', async () => {
        const F = '/v1/food/franchise/orders';
        const r = await fx.call('GET', `${F}/${orders.today.id}/invoice`, A.adminToken);
        assert.equal(r.status, 200, JSON.stringify(r.body));
        const store = await fx.call('GET', `${O}/${orders.today.id}/invoice`, A.managerToken);
        assert.deepEqual(r.body.data, store.body.data);
        assert.equal((await fx.call('GET', `${F}/${orders.b.id}/invoice`, A.adminToken)).status, 404);
        assert.equal((await fx.call('GET', `${F}/not-an-id/invoice`, A.adminToken)).status, 404);
        assert.equal((await fx.call('GET', `${F}/${orders.today.id}/invoice`, A.managerToken)).status, 403);
        assert.equal((await fx.call('GET', `${F}/${orders.cancelled.id}/invoice`, A.adminToken)).status, 400);
    });

    test('franchise orders: pages with ?before (same time too), ?from, ?changedWithin; another franchise\'s order is 404', async () => {
        const F = '/v1/food/franchise/orders';
        const at = daysAgo(40);
        const same = [];
        for (let i = 0; i < 3; i += 1) same.push(await seed(A, { status: 'delivered', at }));
        await fx.models.FoodOrder.collection.updateMany({ orderId: { $in: same.map((o) => o.ref) } }, { $set: { updatedAt: at } });
        const list = async (q) => { const r = await fx.call('GET', `${F}?${q}`, A.adminToken); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.data.map((o) => String(o._id)); };
        const all = await list('limit=200');
        const paged = [];
        for (let page = await list('limit=2'); page.length; page = await list(`limit=2&before=${page.at(-1)}`)) paged.push(...page);
        assert.deepEqual(paged, all);
        assert.equal(new Set(paged).size, 8);
        const ids = same.map((o) => o.id);
        assert.ok(!(await list(`from=${daysAgo(20).toISOString()}`)).some((id) => ids.includes(id)));
        const changed = await list('changedWithin=60');
        assert.ok(changed.includes(orders.old.id) && !changed.some((id) => ids.includes(id)));
        assert.equal((await fx.call('GET', `${F}?before=${orders.b.id}`, A.adminToken)).status, 404);
        assert.equal((await fx.call('GET', `${F}?before=nope`, A.adminToken)).status, 400);
    });

    test('cancelled order: no invoice; another store: 404; another role: 403', async () => {
        assert.equal((await fx.call('GET', `${O}/${orders.cancelled.id}/invoice`, A.managerToken)).status, 400);
        assert.equal((await fx.call('GET', `${O}/${orders.b.id}/invoice`, A.managerToken)).status, 404);
        assert.equal((await fx.call('GET', `${O}/${orders.today.id}/invoice`, A.adminToken)).status, 403);
    });
});
