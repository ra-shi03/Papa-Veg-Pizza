// Online payment flow (2026-12-25): the super admin keeps GST + platform fee + commission; the franchise gets the order
// amount (after coupon) + packaging (with handling) + delivery fee + cancellation fee, minus the commission cut from that.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, mongoose } from './helpers/fixture.js';
import { splitOrder, commissionOn } from '../src/modules/food/revenue/services/orderSplit.js';

let fx; let A; let B; let pizza; let placed;
const ok = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.body)); return res.body.data; };
const FEES = '/v1/food/admin/fee-settings';

before(async () => {
    fx = await createFixture(); A = fx.F.A; B = fx.F.B;
    const { Product } = await import('../src/modules/food/admin/models/product.model.js');
    pizza = await Product.create({ name: 'Margherita', categoryId: new mongoose.Types.ObjectId(), status: 'Active', price: 200 });
});
after(async () => { await fx?.teardown(); });

describe('the split of one order', () => {
    const pricing = { subtotal: 500, discount: 50, packagingFee: 20, handlingFee: 10, deliveryFee: 30, platformFee: 8, tax: 25, cancellationFeeCharged: 0, commissionType: 'percent', commissionValue: 10 };
    test('delivered: franchise gets food after discount + packaging + handling + delivery, minus commission on that', () => {
        const s = splitOrder({ orderStatus: 'delivered', pricing, payment: { method: 'razorpay_qr' } });
        assert.deepEqual([s.foodAmount, s.packagingAmount, s.deliveryFee, s.franchiseRevenue], [450, 30, 30, 510]);
        assert.deepEqual([s.commission, s.franchiseNet, s.superAdminShare], [51, 459, 84]);   // 25 GST + 8 platform + 51
        assert.equal(s.channel, 'cod_online');
    });
    test('a fixed commission is per order and never more than the revenue', () => {
        assert.equal(commissionOn(510, 'fixed', 40), 40);
        assert.equal(commissionOn(20, 'fixed', 40), 20);
    });
    test('cancelled with a fee kept: only the fee, with commission cut from it; no GST or platform fee', () => {
        const s = splitOrder({ orderStatus: 'cancelled_by_user', pricing: { ...pricing, cancellationFeeCharged: 40 } });
        assert.deepEqual([s.kind, s.franchiseRevenue, s.commission, s.franchiseNet, s.gst, s.platformFee], ['cancelled', 40, 4, 36, 0, 0]);
    });
    test('fully refunded or cancelled without a fee: nothing', () => {
        assert.equal(splitOrder({ orderStatus: 'delivered', pricing }, { status: 'refunded' }).counted, false);
        assert.equal(splitOrder({ orderStatus: 'cancelled_by_store', pricing }).counted, false);
    });
});

describe('placing an order keeps the commission rule; the revenue pages add it up', () => {
    test('the commission set in Fees & Charges is kept with the order', async () => {
        ok(await fx.call('PUT', FEES, fx.SA, {
            handlingFee: 10, platformFee: 5, packagingFee: 20, deliveryFee: 30, freeDeliveryThreshold: 0, freeDeliveryUpTo: 0, gstRate: 10, commissionFee: 10,
            feeTypes: { commissionFee: 'percent' },
        }));
        const res = await fx.call('POST', '/v1/food/orders', A.customerToken, {
            items: [{ itemId: String(pizza._id), name: 'Margherita', price: 1, quantity: 1, kind: 'product' }],
            address: { street: '1 Test St', city: 'Indore', state: 'MP' }, storeId: A.storeId, paymentMethod: 'cash',
        });
        assert.equal(res.status, 201, JSON.stringify(res.body));
        placed = await fx.models.FoodOrder.findById(res.body.data.order._id).lean();
        assert.deepEqual([placed.pricing.commissionType, placed.pricing.commissionValue], ['percent', 10]);
        assert.equal(placed.pricing.storeCommission, 26, '10% of food 200 + packaging 20 + handling 10 + delivery 30');
        // a later change does not touch the placed order
        ok(await fx.call('PUT', FEES, fx.SA, { commissionFee: 50, feeTypes: { commissionFee: 'fixed' } }));
        await fx.models.FoodOrder.updateOne({ _id: placed._id }, { $set: { orderStatus: 'delivered', 'deliveryState.deliveredAt': new Date(), 'payment.method': 'razorpay_qr', 'payment.status': 'paid' } });
    });
    test('super admin revenue: GST, platform fee and commission tabs, and the overall total', async () => {
        const d = ok(await fx.call('GET', '/v1/food/admin/revenue', fx.SA));
        // tax = 10% of (200 + 10 handling) = 21
        assert.deepEqual([d.totals.gst, d.totals.platformFee, d.totals.commission, d.totals.overall], [21, 5, 26, 52]);
        assert.equal(d.totals.byChannel.cod_online, placed.pricing.total);
        assert.equal(d.rows[0].orderId, placed.orderId || placed.order_id || String(placed._id));
        assert.equal(ok(await fx.call('GET', '/v1/food/admin/revenue?tab=commission', fx.SA)).rows.length, 1);
        assert.equal(ok(await fx.call('GET', `/v1/food/admin/revenue?franchiseId=${B.franchiseId}`, fx.SA)).totals.orders, 0);
        assert.equal((await fx.call('GET', '/v1/food/admin/revenue', A.adminToken)).status, 403);
    });
    test('franchise revenue: order amount, packaging, delivery and cancellation; commission cut; only its own', async () => {
        const d = ok(await fx.call('GET', '/v1/food/franchise/revenue', A.adminToken));
        assert.deepEqual([d.totals.food, d.totals.packaging, d.totals.delivery, d.totals.cancellation, d.totals.revenue, d.totals.commission, d.totals.net], [200, 30, 30, 0, 260, 26, 234]);
        assert.equal(ok(await fx.call('GET', '/v1/food/franchise/revenue', B.adminToken)).totals.orders, 0);
        assert.equal((await fx.call('GET', '/v1/food/franchise/revenue', A.managerToken)).status, 403);
        assert.equal((await fx.call('GET', '/v1/food/franchise/revenue', fx.SA)).status, 403);
    });
});
