// Customers can customize every category unless the super admin switches it off or limits the add-on types; the menu
// sends what is offered and an order accepts exactly that.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, mongoose } from './helpers/fixture.js';

let fx; let A; let pizza; let coke;
const PIZZAS = new mongoose.Types.ObjectId();
const DRINKS = new mongoose.Types.ObjectId();
const ADDRESS = { street: '1 Test Street', city: 'Indore', state: 'MP' };
const addon = {};

before(async () => {
    fx = await createFixture(); A = fx.F.A;
    const { Product } = await import('../src/modules/food/admin/models/product.model.js');
    const { Addon } = await import('../src/modules/food/admin/models/addon.model.js');
    const { CategoryProduct } = await import('../src/modules/food/admin/models/categoryProduct.model.js');
    await CategoryProduct.create([{ _id: PIZZAS, label: 'Pizzas' }, { _id: DRINKS, label: 'Drinks', customizable: false }]);
    for (const [key, name, type, price] of [['thin', 'Thin Crust', 'Crust', 20], ['corn', 'Corn', 'Toppings', 30], ['olive', 'Olive', 'Toppings', 40], ['oregano', 'Oregano', 'Extras', 0], ['ketchup', 'Ketchup', 'Extras', 2]]) {
        addon[key] = await Addon.create({ name, type, prices: [{ size: 'Default', price }] });
    }
    pizza = await Product.create({ name: 'Margherita', categoryId: PIZZAS, status: 'Active', price: 200, toppings: [addon.corn._id] });
    coke = await Product.create({ name: 'Coke', categoryId: DRINKS, status: 'Active', price: 50 });
});
after(async () => { await fx?.teardown(); });

const offered = async (product) => {
    const res = await fx.call('GET', '/v1/food/admin/products/public');
    return res.body.data.find((p) => p._id === String(product._id)).customization;
};
const order = (product, extra) => fx.call('POST', '/v1/food/orders', A.customerToken, {
    storeId: A.storeId, address: ADDRESS, paymentMethod: 'cash', pricing: { subtotal: 1, total: 1 },
    items: [{ itemId: String(product._id), name: product.name, price: 1, quantity: 1, kind: 'product', ...extra }],
});
const line = async (res) => (await fx.models.FoodOrder.findById(res.body.data.order._id).lean()).items[0];
const ids = (...keys) => keys.map((k) => String(addon[k]._id)).sort();

test('a category is customizable with every add-on; assigned toppings limit only the toppings', async () => {
    const c = await offered(pizza);
    assert.equal(c.customizable, true);
    assert.deepEqual(c.crustIds, ids('thin'));
    assert.deepEqual([...c.addonIds].sort(), ids('corn', 'oregano', 'ketchup'));
    const res = await order(pizza, { crust: 'Thin Crust', toppings: ['Corn'], meals: ['Oregano', 'Ketchup'] });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal((await line(res)).price, 252);
    assert.equal((await order(pizza, { toppings: ['Olive'] })).status, 400);
});

test('a category switched off offers nothing and takes nothing', async () => {
    assert.deepEqual(await offered(coke), { customizable: false, crustIds: [], addonIds: [] });
    assert.equal((await order(coke, { meals: ['Ketchup'] })).status, 400);
    assert.equal((await order(coke, { crust: 'Thin Crust' })).status, 400);
    const res = await order(coke, {});
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal((await line(res)).price, 50);
});

test('the super admin can limit a category to some add-on types', async () => {
    const saved = await fx.call('PATCH', `/v1/food/admin/category-products/${PIZZAS}`, fx.SA, { customizeTypes: ['Extras'] });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const c = await offered(pizza);
    assert.deepEqual(c.crustIds, []);
    assert.deepEqual([...c.addonIds].sort(), ids('oregano', 'ketchup'));
    assert.equal((await order(pizza, { toppings: ['Corn'] })).status, 400);
});
