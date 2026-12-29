// Menu Stock: the store manager switches a pizza off; that store's customers see it as out of stock and cannot order it.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, mongoose } from './helpers/fixture.js';

let fx; let A; let B; let ids; let StoreItemStock; let StoreProductPrice; let svc; let meal; let picky; let Product;
const URL = '/v1/food/store/menu-stock';
const ADDRESS = { street: '1 Test Street', city: 'Indore', state: 'MP' };
const CATEGORY = new mongoose.Types.ObjectId();

const set = (productId, body, token = A.managerToken) => fx.call('PATCH', `${URL}/${productId}`, token, body);
const off = (id, back = 'manual') => set(id, { inStock: false, back });
const on = (id) => set(id, { inStock: true });
const menu = async (storeId, path = '/v1/food/products/public') => (await fx.call('GET', `${path}?storeId=${storeId}`)).body.data;
const onMenu = async (storeId, id) => (await menu(storeId)).find((p) => String(p._id) === String(id));
const plain = (id, name) => ({ itemId: String(id), name, price: 1, quantity: 1, size: 'Medium', kind: 'product' });
const body = (items, over = {}) => ({ items, address: ADDRESS, storeId: A.storeId, paymentMethod: 'cash', pricing: { subtotal: 1, total: 1 }, ...over });
const place = (items, over) => fx.call('POST', '/v1/food/orders', A.customerToken, body(items, over));
const quote = (items, over) => fx.call('POST', '/v1/food/orders/calculate', A.customerToken, body(items, over));

before(async () => {
    fx = await createFixture(); ({ A, B } = fx.F);
    ({ Product } = await import('../src/modules/food/admin/models/product.model.js'));
    const { FoodCombo } = await import('../src/modules/food/admin/models/combo.model.js');
    const { ComboPage } = await import('../src/modules/food/settings/models/comboPage.model.js');
    ({ StoreItemStock } = await import('../src/modules/food/store/models/storeItemStock.model.js'));
    ({ StoreProductPrice } = await import('../src/modules/food/franchise/models/storeProductPrice.model.js'));
    svc = await import('../src/modules/food/store/services/menuStock.service.js');
    const mk = async (name) => (await Product.create({ name, categoryId: CATEGORY, status: 'Active', sizes: [{ size: 'Medium', price: 300 }], price: 300 }))._id;
    ids = { margherita: await mk('Margherita'), farm: await mk('Farm Veggie'), paneer: await mk('Paneer Tikka') };
    meal = await FoodCombo.create({ name: 'Margherita Meal', price: 199, status: 'active', items: [{ name: 'Margherita', productId: ids.margherita, size: 'Medium' }, { name: 'Coke' }] });
    picky = await FoodCombo.create({ name: 'Pick a Pizza Meal', price: 199, status: 'active', items: [{ name: 'Pizza', choices: [{ name: 'Margherita', productId: ids.margherita }, { name: 'Farm Veggie', productId: ids.farm }] }] });
    await ComboPage.create({ isActive: true, offerName: '1 PLUS 1', slotCount: 2, sizeName: 'Medium', discountType: 'flat', discountValue: 50, eligibleProductIds: Object.values(ids), defaultProductIds: [ids.margherita] });
});
after(async () => { await fx?.teardown(); });

describe('who can use it', () => {
    test('only the store manager; bad values and unknown products are refused', async () => {
        assert.equal((await fx.call('GET', URL)).status, 401);
        for (const t of [A.customerToken, A.adminToken, fx.SA]) {
            assert.equal((await fx.call('GET', URL, t)).status, 403);
            assert.equal((await set(ids.farm, { inStock: false }, t)).status, 403);
        }
        assert.equal((await set(ids.farm, {})).status, 400);
        assert.equal((await set(ids.farm, { inStock: 'no' })).status, 400);
        assert.equal((await set(ids.farm, { inStock: false, back: 'next year' })).status, 400);
        assert.equal((await set(new mongoose.Types.ObjectId(), { inStock: false })).status, 404);
        assert.equal((await set('nope', { inStock: false })).status, 404);
        assert.equal(await StoreItemStock.countDocuments(), 0);
    });

    test('a manager changes only their own store, whatever store they send', async () => {
        const r = await set(ids.farm, { inStock: false, storeId: String(B.storeId) });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.body.data.inStock, false);
        assert.equal(await StoreItemStock.countDocuments({ storeId: B.storeId }), 0);
        await on(ids.farm);
    });
});

describe('what customers see', () => {
    test('off: still listed, inStock false, at this store only; on again: normal', async () => {
        await off(ids.margherita);
        const mine = await onMenu(A.storeId, ids.margherita);
        assert.equal(mine.inStock, false);
        assert.equal(mine.price, 300);
        assert.equal((await onMenu(A.storeId, ids.farm)).inStock, true);
        assert.equal((await onMenu(B.storeId, ids.margherita)).inStock, true, 'another store still sells it');
        assert.equal((await menu(A.storeId, `/v1/food/products/public/${ids.margherita}`)).inStock, false);
        assert.equal((await menu(A.storeId, '/v1/food/admin/menu/public')).products.find((p) => p.name === 'Margherita').inStock, false);
        const page = (await fx.call('GET', URL, A.managerToken)).body.data;
        assert.equal(page.outCount, 1);
        assert.equal(page.items.find((i) => i.name === 'Margherita').backAt, null);
        await on(ids.margherita);
        assert.equal((await onMenu(A.storeId, ids.margherita)).inStock, true);
    });

    test('it comes back by itself at the time chosen', async () => {
        const r = await off(ids.margherita, '2h');
        const wait = new Date(r.body.data.backAt) - Date.now();
        assert.ok(wait > 7100000 && wait <= 7200000, `2 hours, got ${wait}`);
        assert.equal((await onMenu(A.storeId, ids.margherita)).inStock, false);
        await StoreItemStock.updateOne({ productId: ids.margherita }, { $set: { backAt: new Date(Date.now() - 1000) } });
        assert.equal((await onMenu(A.storeId, ids.margherita)).inStock, true, 'no job has to run');
        assert.equal((await fx.call('GET', URL, A.managerToken)).body.data.outCount, 0);
        assert.equal((await quote([plain(ids.margherita, 'Margherita')])).status, 200);
        await on(ids.margherita);
    });

    test('"tomorrow" is the next 5:00 AM in India, also just after midnight', () => {
        assert.equal(svc.backAtFor('tomorrow', new Date('2026-12-28T20:00:00+05:30')).toISOString(), new Date('2026-12-29T05:00:00+05:30').toISOString());
        assert.equal(svc.backAtFor('tomorrow', new Date('2026-12-31T10:00:00+05:30')).toISOString(), new Date('2027-01-01T05:00:00+05:30').toISOString());
        assert.equal(svc.backAtFor('tomorrow', new Date('2026-12-29T00:30:00+05:30')).toISOString(), new Date('2026-12-29T05:00:00+05:30').toISOString());
        assert.equal(svc.backAtFor('manual'), null);
    });
});

describe('the cart and the order', () => {
    before(() => off(ids.margherita));
    after(() => on(ids.margherita));

    test('the cart total and the order are refused, naming the item and its cart line', async () => {
        const items = [plain(ids.farm, 'Farm Veggie'), plain(ids.margherita, 'Margherita')];
        for (const r of [await quote(items), await place(items)]) {
            assert.equal(r.status, 400);
            assert.equal(r.body.code, 'OUT_OF_STOCK');
            assert.equal(r.body.message, '"Margherita" is out of stock at this store right now. Please remove it from your cart.');
            assert.deepEqual(r.body.data.lines, [1]);
        }
        assert.equal((await place([items[0]])).status, 201, 'without it the order goes through');
    });

    test('every missing item is named at once', async () => {
        await off(ids.farm);
        const r = await quote([plain(ids.farm, 'Farm Veggie'), plain(ids.margherita, 'Margherita')]);
        assert.match(r.body.message, /^"Farm Veggie", "Margherita" are out of stock .* remove them /);
        assert.deepEqual(r.body.data.lines, [0, 1]);
        await on(ids.farm);
    });

    test('another store takes the same order', async () => {
        const r = await quote([plain(ids.margherita, 'Margherita')], { storeId: B.storeId });
        assert.equal(r.status, 200, JSON.stringify(r.body));
    });

    test('an order scheduled for after it is back is accepted', async () => {
        const { priceCartItems } = await import('../src/modules/food/orders/services/catalog-pricing.service.js');
        await off(ids.margherita, '2h');
        const cart = [plain(ids.margherita, 'Margherita')];
        const at = (h) => ({ storeId: A.storeId, at: new Date(Date.now() + h * 3600000) });
        await assert.rejects(priceCartItems(null, cart, at(1)), /out of stock/);
        assert.equal((await priceCartItems(null, cart, at(3))).subtotal, 300);
        await off(ids.margherita);
    });
});

describe('combos', () => {
    before(() => off(ids.margherita));
    after(() => on(ids.margherita));
    const combo = (c, over = {}) => ({ itemId: String(c._id), name: c.name, price: 1, quantity: 1, size: '', kind: 'product', ...over });
    const choose = (name) => combo(picky, { comboChoices: { [String(picky.items[0]._id)]: name } });

    test('a meal with the pizza inside is out of stock and refused', async () => {
        const list = await menu(A.storeId, '/v1/food/combos/public');
        assert.equal(list.find((c) => c.name === 'Margherita Meal').inStock, false);
        assert.equal((await menu(B.storeId, '/v1/food/combos/public')).find((c) => c.name === 'Margherita Meal').inStock, true);
        const r = await place([combo(meal)]);
        assert.equal(r.status, 400);
        assert.match(r.body.message, /"Margherita" in "Margherita Meal" is out of stock/);
    });

    test('a meal with another choice stays on; only the missing choice is refused', async () => {
        const c = (await menu(A.storeId, '/v1/food/combos/public')).find((x) => x.name === 'Pick a Pizza Meal');
        assert.equal(c.inStock, true);
        assert.deepEqual(c.items[0].choices.map((x) => [x.name, x.inStock]), [['Margherita', false], ['Farm Veggie', true]]);
        assert.equal((await quote([choose('Margherita')])).body.code, 'OUT_OF_STOCK');
        assert.equal((await place([choose('Farm Veggie')])).status, 201);
    });

    test('a "pick one" item that is itself a product is one of the options; a plain heading is not', async () => {
        const { FoodCombo } = await import('../src/modules/food/admin/models/combo.model.js');
        const c = await FoodCombo.create({ name: 'Own Item Meal', price: 149, status: 'active', items: [{ name: 'Farm Veggie', productId: ids.farm, choices: [{ name: 'Margherita', productId: ids.margherita }] }, { name: 'Drink', choices: [{ name: 'Coke' }] }] });
        const ask = (a, b) => quote([combo(c, { comboChoices: { [String(c.items[0]._id)]: a, [String(c.items[1]._id)]: b } })]);
        assert.equal((await ask('Farm Veggie', 'Coke')).status, 200);
        assert.equal((await ask('Margherita', 'Coke')).body.code, 'OUT_OF_STOCK');
        assert.match((await ask('Farm Veggie', 'Drink')).body.error, /not available/);
        assert.equal((await menu(A.storeId, '/v1/food/combos/public')).find((x) => x.name === 'Own Item Meal').inStock, true);
        await off(ids.farm);
        assert.equal((await menu(A.storeId, '/v1/food/combos/public')).find((x) => x.name === 'Own Item Meal').inStock, false);
        await on(ids.farm);
    });

    test('Combo Builder: listed as out of stock, never picked for the customer, refused at checkout', async () => {
        const d = await menu(A.storeId, '/v1/settings/combo-page/build');
        assert.deepEqual(d.options.filter((o) => !o.inStock).map((o) => o.name), ['Margherita']);
        assert.equal(d.defaults.length, 2);
        assert.ok(!d.defaults.includes(String(ids.margherita)));
        const build = (...p) => ({ itemId: 'combo-offer-x', name: 'x', price: 1, quantity: 1, size: '', kind: 'product', comboLines: p.map((id) => ({ productId: String(id) })) });
        assert.equal((await quote([build(ids.margherita, ids.farm)])).body.code, 'OUT_OF_STOCK');
        assert.equal((await quote([build(ids.paneer, ids.farm)])).status, 200);
    });
});

describe('switched off above the store', () => {
    test('head office: grey everywhere, refused, and the manager cannot switch it on', async () => {
        await Product.updateOne({ _id: ids.paneer }, { $set: { availability: 'Out Of Stock' } });
        assert.equal((await onMenu(B.storeId, ids.paneer)).inStock, false);
        assert.equal((await quote([plain(ids.paneer, 'Paneer Tikka')])).body.code, 'OUT_OF_STOCK');
        const r = await on(ids.paneer);
        assert.equal(r.status, 400);
        assert.match(r.body.error, /head office/);
        await Product.updateOne({ _id: ids.paneer }, { $set: { availability: 'In Stock' } });
    });

    test('franchise admin (Store Pricing): not on the menu, locked on the page, and a combo with it is refused', async () => {
        await StoreProductPrice.create({ storeId: A.storeId, franchiseId: A.franchiseId, productId: ids.margherita, availability: 'UNAVAILABLE', updatedBy: 'Owner' });
        assert.equal(await onMenu(A.storeId, ids.margherita), undefined);
        const item = (await fx.call('GET', URL, A.managerToken)).body.data.items.find((i) => i.name === 'Margherita');
        assert.equal(item.lockedBy, 'Franchise admin');
        assert.equal((await on(ids.margherita)).status, 400);
        assert.equal((await place([{ itemId: String(meal._id), name: 'x', price: 1, quantity: 1, size: '', kind: 'product' }])).status, 400);
        await StoreProductPrice.deleteMany({});
    });
});
