// Super admin > Reports > Daily Sales & Cash Audit
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture } from './helpers/fixture.js';

let fx; let A; let FoodOrder;
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
before(async () => { fx = await createFixture(); A = fx.F.A; ({ FoodOrder } = await import('../src/modules/food/orders/models/order.model.js')); });
after(async () => { await fx?.teardown(); });

const make = async (total, method, status = 'delivered', deliveredAt = new Date(), riderId) => {
    const o = new FoodOrder({
        userId: A.customerId, storeId: A.storeId, franchiseId: A.franchiseId, customerName: 'Asha', customerPhone: '9812345678',
        orderStatus: status, items: [{ name: 'Margherita', quantity: 2, price: total / 2 }],
        pricing: { subtotal: total - 20, deliveryFee: 20, tax: 0, total, storeCommission: 10 },
        payment: { method, status: method === 'cash' ? 'cod_pending' : 'paid' }, deliveryState: { deliveredAt }, riderEarning: 25, ...(riderId ? { dispatch: { deliveryPartnerId: riderId } } : {}),
    });
    await o.save({ validateBeforeSave: false }); return o;
};

test('one day: delivered orders only, cash vs online, per store, newest first', async () => {
    await make(300, 'cash'); await make(500, 'razorpay'); await make(999, 'cash', 'cancelled_by_user');
    const res = await fx.call('GET', '/v1/food/admin/reports/daily-sales', fx.SA);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const d = res.body.data;
    assert.equal(d.date, today());
    assert.equal(d.overallSummary.totalOrders, 2, 'the cancelled order is not a sale');
    assert.equal(d.overallSummary.totalCustomerPaid, 800);
    assert.equal(d.overallSummary.totalCodCollected, 300);
    assert.equal(d.overallSummary.totalOnlinePaid, 500);
    assert.equal(d.storesSummary.length, 1);
    assert.equal(d.storesSummary[0].grossSales, 800);
    assert.equal(d.foodOrders.length, 2);
    assert.ok(d.foodOrders[0].orderId.startsWith('FOD-'), 'shows the order number, not the database id');
});
test('another day is empty; a bad date means today; only the super admin reads it', async () => {
    const other = (await fx.call('GET', '/v1/food/admin/reports/daily-sales?date=2020-01-01', fx.SA)).body.data;
    assert.equal(other.overallSummary.totalOrders, 0); assert.deepEqual(other.foodOrders, []);
    assert.equal((await fx.call('GET', '/v1/food/admin/reports/daily-sales?date=nonsense', fx.SA)).body.data.date, today());
    assert.ok([401, 403].includes((await fx.call('GET', '/v1/food/admin/reports/daily-sales', A.adminToken)).status));
});

test('a rider\'s cash and online handling, and the earnings split, add up', async () => {
    const { FoodDeliveryPartner } = await import('../src/modules/food/delivery/models/deliveryPartner.model.js').catch(() => ({}));
    const Rider = FoodDeliveryPartner || (await import('mongoose')).default.model('FoodDeliveryPartner');
    const rider = await Rider.collection.insertOne({ name: 'Ravi', phone: '9000000001', vehicleType: 'Bike', status: 'approved', createdAt: new Date() });
    await make(200, 'cash', 'delivered', new Date(), rider.insertedId); await make(350, 'razorpay_qr', 'delivered', new Date(), rider.insertedId);
    const d = (await fx.call('GET', '/v1/food/admin/reports/daily-sales', fx.SA)).body.data;
    const r = d.deliveryBoysSummary.find((x) => x.name === 'Ravi');
    assert.ok(r, JSON.stringify(d.deliveryBoysSummary));
    assert.equal(r.totalOrdersCount, 2); assert.equal(r.codCashCollected, 200); assert.equal(r.qrPaymentsCollected, 350); assert.equal(r.totalEarnings, 50);
    for (const o of d.foodOrders) assert.equal(Math.round((o.shares.storeEarned + o.shares.adminEarned + o.shares.riderEarned) * 100) / 100, o.pricing.totalPaid, `${o.orderId}: the three shares add up to what the customer paid`);
});

// ── Reports > Transaction Report ──
test('transactions: real orders with the totals over all of them, the table limited, and the chosen currency published', async () => {
    const before = (await fx.call('GET', '/v1/food/admin/reports/transactions', fx.SA)).body.data;
    const base = before.total;
    await make(100, 'razorpay'); await make(200, 'cash'); await make(300, 'razorpay', 'cancelled_by_user');
    const all = (await fx.call('GET', '/v1/food/admin/reports/transactions', fx.SA)).body.data;
    assert.equal(all.total, base + 3);
    assert.equal(all.summary.completedTransaction - before.summary.completedTransaction, 300, 'only delivered orders are completed money; the cancelled one is not');
    const small = (await fx.call('GET', '/v1/food/admin/reports/transactions?limit=2', fx.SA)).body.data;
    assert.equal(small.transactions.length, 2);
    assert.equal(small.total, all.total, 'the count is not cut by the row limit');
    assert.equal(small.summary.completedTransaction, all.summary.completedTransaction, 'totals cover every order, not only the rows shown');
    assert.equal(all.transactions.find((t) => t.status === 'cancelled').orderAmount, 300);
    assert.equal(all.transactions[0].customerName, 'Asha');
    assert.ok(all.filters.stores.length >= 1);
    assert.ok([401, 403].includes((await fx.call('GET', '/v1/food/admin/reports/transactions', A.adminToken)).status));
});
test('the currency set in Settings > Localization is published for the panels', async () => {
    const read = async () => (await fx.call('GET', '/v1/food/admin/business-settings/public')).body.data.currency;
    assert.deepEqual(await read(), { code: 'INR', symbol: '₹', numberFormat: 'IN' });
    const res = await fx.call('PATCH', '/v1/food/admin/business-settings', fx.SA, { platform: { currencySymbol: 'Rs.', numberFormat: 'US', language: 'Hindi', timezone: 'UTC', dateFormat: 'YYYY-MM-DD' } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(await read(), { code: 'INR', symbol: 'Rs.', numberFormat: 'US' });
    const info = (await fx.call('GET', '/v1/food/admin/business-settings/public')).body.data;
    assert.deepEqual(info.localization, { language: 'Hindi', timezone: 'UTC', dateFormat: 'YYYY-MM-DD' });
    // payments are in rupees only
    for (const bad of [{ currency: 'USD' }, { currencySymbol: '$' }, { language: 'French' }]) assert.equal((await fx.call('PATCH', '/v1/food/admin/business-settings', fx.SA, { platform: bad })).status, 400);
});

// ── Reports: date range, status, search and paging on the Transaction and Order reports ──
test('order and transaction reports: custom dates, status, search and pages', async () => {
    const day = (offset) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(Date.now() + offset * 86400000));
    const old = await make(111, 'razorpay', 'delivered', new Date('2024-03-10T08:00:00Z'));
    await FoodOrder.collection.updateOne({ _id: old._id }, { $set: { createdAt: new Date('2024-03-10T08:00:00Z') } });
    const placed = await make(222, 'cash', 'created');
    const ordersUrl = (qs) => `/v1/food/admin/reports/orders?${qs}`;
    const get = async (url) => { const r = await fx.call('GET', url, fx.SA); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.data; };

    // a custom day range: only that day's orders, whatever else exists
    const march = await get(ordersUrl('from=2024-03-01&to=2024-03-31'));
    assert.equal(march.summary.orders, 1); assert.equal(march.orders[0].totalAmount, 111); assert.equal(march.orders[0].orderStatus, 'Delivered');
    assert.equal(march.summary.deliveredAmount, 111);
    const today = await get(ordersUrl(`from=${day(0)}&to=${day(0)}`));
    assert.ok(today.orders.every((o) => o.totalAmount !== 111), 'the March order is not in today');
    assert.ok(today.statusCounts.Placed >= 1 && today.statusCounts.Delivered >= 1);
    // status, search and paging narrow the table but not the counts
    const placedOnly = await get(ordersUrl(`from=${day(0)}&to=${day(0)}&status=placed`));
    assert.ok(placedOnly.orders.length >= 1 && placedOnly.orders.every((o) => o.orderStatus === 'Placed'));
    assert.equal(placedOnly.statusCounts.Delivered, today.statusCounts.Delivered);
    const found = await get(ordersUrl(`search=${encodeURIComponent(placed.order_id)}`));
    assert.equal(found.total, 1); assert.equal(found.orders[0].totalAmount, 222);
    const page1 = await get(ordersUrl('pageSize=2&page=1')); const page2 = await get(ordersUrl('pageSize=2&page=2'));
    assert.equal(page1.orders.length, 2); assert.notEqual(page1.orders[0].orderId, page2.orders[0].orderId); assert.ok(page1.pages >= 2);
    assert.equal((await fx.call('GET', ordersUrl('from=2025-02-01&to=2025-01-01'), fx.SA)).status, 400, 'from after to');

    // transactions: same date range and a status bucket
    const trxMarch = await get('/v1/food/admin/reports/transactions?from=2024-03-01&to=2024-03-31');
    assert.equal(trxMarch.total, 1); assert.equal(trxMarch.summary.completedTransaction, 111); assert.ok(trxMarch.transactions[0].createdAt);
    const canceled = await get(`/v1/food/admin/reports/transactions?status=cancelled&from=${day(0)}&to=${day(0)}`);
    assert.ok(canceled.transactions.length >= 1 && canceled.transactions.every((t) => t.status === 'cancelled'));
    assert.ok(canceled.statusCounts.delivered >= 1, 'counts still cover every status');
});

// ── Reports: Tax and Store ──
test('tax report: delivered orders per store with tax and rate, dates, search and a store drill-down', async () => {
    const taxed = async (subtotal, tax, status = 'delivered') => {
        const o = new FoodOrder({ userId: A.customerId, storeId: A.storeId, franchiseId: A.franchiseId, customerName: 'Asha', orderStatus: status, items: [],
            pricing: { subtotal, tax, total: subtotal + tax }, payment: { method: 'razorpay', status: 'paid' }, deliveryState: { deliveredAt: new Date() } });
        await o.save({ validateBeforeSave: false });
        await FoodOrder.collection.updateOne({ _id: o._id }, { $set: { createdAt: new Date('2023-05-15T08:00:00Z') } });
    };
    await taxed(1000, 50); await taxed(2000, 100); await taxed(500, 25, 'cancelled_by_user');
    const get = async (url) => { const r = await fx.call('GET', url, fx.SA); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.data; };
    const may = await get('/v1/food/admin/reports/tax?from=2023-05-01&to=2023-05-31');
    assert.equal(may.reports.length, 1);
    const row = may.reports[0];
    assert.equal(row.orderCount, 2); assert.equal(row.totalTax, 150); assert.equal(row.itemTotal, 3000); assert.equal(row.taxRate, 5); assert.equal(row.totalIncome, 3150);
    assert.deepEqual([may.stats.totalTax, may.stats.orders, may.stats.stores], [150, 2, 1], 'the cancelled order has no tax in the report');
    assert.equal((await get('/v1/food/admin/reports/tax?from=2023-06-01&to=2023-06-30')).reports.length, 0);
    assert.equal((await get('/v1/food/admin/reports/tax?search=zzz-no-such-store')).reports.length, 0);
    const detail = await get(`/v1/food/admin/reports/tax/${row.id}?from=2023-05-01&to=2023-05-31`);
    assert.equal(detail.orders.length, 2); assert.equal(detail.totalTax, 150);
    assert.equal((await fx.call('GET', '/v1/food/admin/reports/tax/not-an-id', fx.SA)).status, 400);
    assert.ok([401, 403].includes((await fx.call('GET', '/v1/food/admin/reports/tax', A.adminToken)).status));
});
test('store report: per store money and ratings for a period, totals over every store, filters and paging', async () => {
    const get = async (url) => { const r = await fx.call('GET', url, fx.SA); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.data; };
    const may = await get('/v1/food/admin/reports/stores?from=2023-05-01&to=2023-05-31');
    const a = may.stores.find((x) => String(x._id) === String(A.storeId));
    assert.equal(a.totalOrder, 2); assert.equal(a.totalOrderAmount, 3150); assert.equal(a.totalVATTAX, 150); assert.equal(typeof a.totalOrderAmount, 'number');
    assert.equal(may.summary.totalOrders, 2); assert.equal(may.summary.totalAmount, 3150);
    assert.ok(may.total >= 2, 'every store is listed, even with no orders in the period');
    const one = await get(`/v1/food/admin/reports/stores?store=${A.storeId}`);
    assert.equal(one.total, 1);
    const paged = await get('/v1/food/admin/reports/stores?pageSize=1&page=2');
    assert.equal(paged.stores.length, 1); assert.ok(paged.pages >= 2); assert.ok(paged.summary.totalOrders >= 2, 'the totals are not cut by the page');
    assert.equal((await get('/v1/food/admin/reports/stores?search=zzz-none')).total, 0);
    assert.equal((await fx.call('GET', '/v1/food/admin/reports/stores?from=2024-02-01&to=2024-01-01', fx.SA)).status, 400);
});
