// Confirming an order takes the ingredients of its recipes off the store's stock, once (stockUsage.service.js).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, mongoose } from './helpers/fixture.js';

let fx; let A; let B; let cook; let useStockForOrder; let convertQuantity;
let seq = 0;
const INV = '/v1/food/store/inventory';
const O = '/v1/food/store/orders';
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const ok = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.body)); return res.body.data; };
const inv = (method, path, body, token = A.managerToken) => fx.call(method, `${INV}${path}`, token, body);

const ingredient = async (name, unit, count, extra = {}) => {
    const ing = ok(await inv('POST', '', { ingredientName: name, category: 'Other', unit, minimumStock: 1, reorderLevel: 2, ...extra }), 201);
    if (count !== null) assert.equal((await inv('POST', '/update-stock', { ingredientId: ing._id, type: 'adjustment', quantity: count, reason: 'count' })).status, 200);
    return ing;
};
const raw = async (ing) => (await mongoose.connection.collection('food_store_ingredients').findOne({ _id: oid(ing._id) })).currentStock;
const history = async (ing) => (await inv('GET', `/${ing._id}/history?limit=50`)).body.data.filter((t) => /^Used for order/.test(t.reason));
const recipe = (name, size, lines) => inv('POST', '/recipes', { name, size, ingredients: lines.map(([ing, quantity, unit]) => ({ ingredientId: ing._id, quantity, unit })) });
const newOrder = async (items) => {
    const ref = `SU${fx.ts}${seq++}`;
    const r = await fx.models.FoodOrder.collection.insertOne({
        order_id: ref, orderId: ref, userId: oid(A.customerId), storeId: oid(A.storeId), franchiseId: oid(A.franchiseId),
        orderStatus: 'created', payment: { method: 'cash', status: 'cod_pending' }, pricing: { subtotal: 400, total: 400 },
        deliveryAddress: { street: '1 Test Rd', city: 'Pune', state: 'MH' }, customerPhone: A.phone, customerName: 'Test Customer',
        items: items.map((i) => ({ itemId: 'x', price: 100, quantity: 1, ...i })), createdAt: new Date(), updatedAt: new Date(),
    });
    const o = { id: String(r.insertedId), ref };
    assert.equal((await fx.call('PATCH', `${O}/${o.id}/accept`, A.managerToken, { estimatedPreparationTime: 15 })).status, 200);
    return o;
};
const confirm = async (o) => {
    assert.equal((await fx.call('PATCH', `${O}/${o.id}/assign-staff`, A.managerToken, { staffIds: [cook.id] })).status, 200);
    assert.equal((await fx.call('PATCH', `${O}/${o.id}/stage`, A.managerToken, { stage: 'ready' })).status, 200);
};
/** The stock is taken just after the answer: waits until the ingredient has a history row for the order. */
const taken = async (o, ing) => {
    for (let i = 0; i < 100; i++) {
        const row = (await history(ing)).find((t) => t.reason.includes(o.ref));
        if (row) return row;
        await new Promise((r) => setTimeout(r, 30));
    }
    throw new Error(`no stock was taken for ${o.ref}`);
};

let cheese; let sauce; let box; let uncounted;
before(async () => {
    fx = await createFixture(); A = fx.F.A; B = fx.F.B;
    ({ useStockForOrder, convertQuantity } = await import('../src/modules/food/store/services/stockUsage.service.js'));
    cook = await fx.staff('A', 'Cook', 'sucook');
    cheese = await ingredient('SU Cheese', 'KG', 10);
    sauce = await ingredient('SU Sauce', 'Litre', 5);
    box = await ingredient('SU Box', 'Pcs', 100);
    uncounted = await ingredient('SU Basil', 'KG', null);
});
after(async () => { await fx?.teardown(); });

test('units: grams from KG, ml from Litre, no unit means the stock unit, anything else cannot be compared', () => {
    assert.equal(convertQuantity(180, 'g', 'KG'), 0.18);
    assert.equal(convertQuantity(50, 'ml', 'Litre'), 0.05);
    assert.equal(convertQuantity(2, '', 'Pcs'), 2);
    assert.equal(convertQuantity(1, 'g', 'Pcs'), null);
});

describe('recipes by size', () => {
    test('one recipe per item and size; a unit that does not fit the stock unit is refused', async () => {
        ok(await recipe('Margherita', '', [[cheese, 100, 'g'], [box, 1, ''], [uncounted, 5, 'g']]), 201);
        const medium = ok(await recipe('Margherita', 'Medium', [[cheese, 180, 'g'], [sauce, 80, 'ml'], [box, 1, 'Pcs']]), 201);
        assert.equal(medium.size, 'Medium');
        assert.equal((await recipe('margherita', 'medium', [[cheese, 1, 'g']])).status, 400, 'the same item and size');
        assert.equal((await recipe('Bad', '', [[box, 5, 'g']])).status, 400, 'boxes are not weighed');
        ok(await recipe('Extra Cheese', '', [[cheese, 50, 'g']]), 201);
        ok(await recipe('Coke', '', [[box, 2, 'Pcs']]), 201);
    });
});

describe('confirming an order', () => {
    test('takes size and quantity into account, adds the add-on, and writes the history', async () => {
        const before = [await raw(cheese), await raw(sauce), await raw(box)];
        const o = await newOrder([{ name: 'Margherita', size: 'Medium', quantity: 2, selectedAddons: [{ name: 'Extra Cheese' }] }, { name: 'Margherita', size: 'Large' }, { name: 'Garlic Bread' }]);
        assert.equal(await raw(cheese), before[0], 'accepting takes nothing');
        await confirm(o);
        const row = await taken(o, cheese);
        assert.equal(row.quantity, 0.56, '2 x 180 g + 2 x 50 g + 100 g');
        await taken(o, box);
        assert.deepEqual([await raw(cheese), await raw(sauce), await raw(box)], [9.44, 4.84, 97]);
        assert.equal(await raw(uncounted), 0);
        assert.equal((await history(uncounted)).length, 0, 'an ingredient nobody counted is left alone');
        assert.ok((await fx.models.FoodOrder.findById(o.id).lean()).kitchen.stockUsedAt);
    });

    test('once per order, also when asked many times at the same moment', async () => {
        const o = await newOrder([{ name: 'Margherita', size: 'Medium' }]);
        const before = await raw(cheese);
        const changed = await Promise.all(Array.from({ length: 6 }, () => useStockForOrder(o.id)));
        assert.equal(changed.filter((n) => n > 0).length, 1);
        await confirm(o);
        assert.equal(await useStockForOrder(o.id), 0);
        assert.equal((await history(cheese)).filter((t) => t.reason.includes(o.ref)).length, 1);
        assert.equal(await raw(cheese), Math.round((before - 0.18) * 10000) / 10000);
    });

    test('a combo uses what is inside it, times the number of combos', async () => {
        const o = await newOrder([{ name: 'Meal', quantity: 2, comboType: 'meal', components: [{ name: 'Margherita', size: 'Medium', quantity: 1, kitchen: true }, { name: 'Coke', quantity: 1, kitchen: false }] }]);
        await confirm(o);
        assert.equal((await taken(o, cheese)).quantity, 0.36);
        assert.equal((await taken(o, box)).quantity, 6, '2 pizza boxes + 2 x 2');
    });

    test('an item the kitchen rejected uses nothing', async () => {
        const o = await newOrder([{ name: 'Margherita', size: 'Medium' }, { name: 'Coke' }]);
        const line = (await fx.call('GET', '/v1/food/store/kitchen/queue', A.managerToken)).body.data.orders.find((x) => x._id === o.id).items[0];
        assert.equal((await fx.call('POST', '/v1/food/store/kitchen/orders/item-reject', A.managerToken, { orderId: o.id, itemIds: [line.orderItemId], reason: 'No dough' })).status, 200);
        await confirm(o);
        assert.equal((await taken(o, box)).quantity, 2, 'only the Coke');
        assert.equal((await history(cheese)).some((t) => t.reason.includes(o.ref)), false);
    });

    test('never below zero: what is left is taken, the history says so and the shortage opens', async () => {
        assert.equal((await inv('POST', '/update-stock', { ingredientId: sauce._id, type: 'adjustment', quantity: 0.05, reason: 'count' })).status, 200);
        const o = await newOrder([{ name: 'Margherita', size: 'Medium' }]);
        await confirm(o);
        const row = await taken(o, sauce);
        assert.equal(row.quantity, 0.05);
        assert.match(row.reason, /needed 0\.08 Litre, only 0\.05/);
        assert.equal(await raw(sauce), 0);
        const shortages = async () => (await inv('GET', '/ingredient-shortages?search=SU Sauce')).body.data.length;
        for (let i = 0; i < 50 && !(await shortages()); i++) await new Promise((r) => setTimeout(r, 30));
        assert.equal(await shortages(), 1);
    });

    test('a store without recipes is untouched', async () => {
        assert.equal((await inv('GET', '/recipes', undefined, B.managerToken)).body.data.length, 0);
    });
});
