import mongoose from 'mongoose';
import { StoreItemStock } from '../models/storeItemStock.model.js';
import { Product } from '../../admin/models/product.model.js';
import '../../admin/models/categoryProduct.model.js';
import { StoreProductPrice } from '../../franchise/models/storeProductPrice.model.js';
import { StoreManager } from '../../franchise/models/storeManager.model.js';
import { NotFoundError, ValidationError } from '../../../../core/auth/errors.js';
import { emitStoreEvent } from '../../../../config/socket.js';
import { myStore } from './storeOpenStatus.service.js';

// Out of stock, per store. One place answers "can this product be ordered at this store?" for the customer menu, the
// combos, the cart and checkout, so what a customer sees greyed out is exactly what the order refuses.

export const PET_POOJA = 'Pet Pooja';
const HOUR = 3600000;
const IST = 5.5 * HOUR;
const REOPEN_HOUR = 5;   // "tomorrow" = the next 5:00 AM (India), after the latest closing and before any store opens

const ids = (list) => [...new Set((list || []).map((v) => String(v || '')).filter((v) => mongoose.isValidObjectId(v)))];
const stillOff = (at) => ({ $or: [{ backAt: null }, { backAt: { $gt: at } }] });
const switchedOffByHeadOffice = { $or: [{ inStock: false }, { availability: 'Out Of Stock' }] };
const active = { status: { $regex: /^active$/i } };

/** When a product switched off now comes back: '2h', 'tomorrow', or 'manual' (null: when the manager switches it on). */
export function backAtFor(back, now = new Date()) {
    if (back === '2h') return new Date(now.getTime() + 2 * HOUR);
    if (back === 'tomorrow') {
        const local = new Date(now.getTime() + IST);   // India's clock, read through the UTC getters
        const day = local.getUTCDate() + (local.getUTCHours() < REOPEN_HOUR ? 0 : 1);
        return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), day, REOPEN_HOUR) - IST);
    }
    return null;
}

/**
 * Which of these products cannot be ordered from the store at `at` (now, or the time an order is scheduled for):
 * switched off by the store or its Pet Pooja, out of stock everywhere (super admin), or not sold there (Store Pricing).
 */
export async function outOfStockIds(storeId, productIds, { at } = {}) {
    const wanted = ids(productIds);
    if (!wanted.length) return new Set();
    const store = mongoose.isValidObjectId(String(storeId || '')) ? storeId : null;
    const [off, everywhere, notSold] = await Promise.all([
        store ? StoreItemStock.find({ storeId: store, productId: { $in: wanted }, ...stillOff(at ? new Date(at) : new Date()) }).distinct('productId') : [],
        Product.find({ _id: { $in: wanted }, ...switchedOffByHeadOffice }).distinct('_id'),
        store ? StoreProductPrice.find({ storeId: store, productId: { $in: wanted }, status: 'ACTIVE', availability: 'UNAVAILABLE' }).distinct('productId') : [],
    ]);
    return new Set([...off, ...everywhere, ...notSold].map(String));
}

/** Menu products with `inStock: false` on the ones that are out of stock. */
export async function markProducts(products, storeId) {
    const out = await outOfStockIds(storeId, products.map((p) => p._id));
    if (!out.size) return products;
    return products.map((p) => (out.has(String(p._id)) ? { ...p, inStock: false, availability: 'Out Of Stock' } : p));
}

/**
 * Meal combos with `inStock` on the combo, its items and their options. A combo is out of stock when a fixed item is, or
 * when every option of a "pick one" item is. The item's own product is one of its options (`selfInStock`).
 */
export async function markCombos(combos, storeId) {
    const partIds = (c) => (c.items || []).flatMap((i) => [i.productId, ...(i.choices || []).map((ch) => ch.productId)]);
    const out = await outOfStockIds(storeId, combos.flatMap(partIds));
    const has = (part) => !(part.productId && out.has(String(part.productId)));
    return combos.map((c) => {
        const items = (c.items || []).map((item) => {
            const choices = (item.choices || []).map((ch) => ({ ...ch, inStock: has(ch) }));
            const selfInStock = has(item);
            const isOption = !choices.length || !!(item.productId || item.addonId);
            return { ...item, choices, selfInStock, inStock: (isOption && selfInStock) || choices.some((ch) => ch.inStock) };
        });
        return { ...c, items, inStock: items.every((i) => i.inStock) };
    });
}

// ----- switching on and off -----

/** -> number of products that were on and are now off (a product already off takes the new time). */
export async function switchOff(storeId, productIds, { backAt = null, by = '' } = {}) {
    const list = ids(productIds);
    const now = new Date();
    const already = new Set((await StoreItemStock.find({ storeId, productId: { $in: list }, ...stillOff(now) }).distinct('productId')).map(String));
    for (const productId of list) {
        const set = { backAt, by, ...(already.has(productId) ? {} : { offAt: now }) };
        await StoreItemStock.updateOne({ storeId, productId }, { $set: set }, { upsert: true });
    }
    return list.length - already.size;
}

/** -> number of products that were off and are now on. A product the franchise admin does not sell there stays off. */
export async function switchOn(storeId, productIds) {
    const list = ids(productIds);
    const was = await StoreItemStock.countDocuments({ storeId, productId: { $in: list }, ...stillOff(new Date()) });
    await StoreItemStock.deleteMany({ storeId, productId: { $in: list } });
    // before Menu Stock, Pet Pooja's "out of stock" was written on the store's price rule
    const old = await StoreProductPrice.updateMany(
        { storeId, productId: { $in: list }, availability: 'UNAVAILABLE', updatedBy: PET_POOJA },
        { $set: { availability: 'AVAILABLE' } },
    );
    return was + old.modifiedCount;
}

// ----- the store manager's Menu Stock page -----

const view = (product, row, rule) => {
    const petPoojaRule = rule?.updatedBy === PET_POOJA;
    const lockedBy = product.inStock === false || product.availability === 'Out Of Stock' ? 'Head office'
        : rule && !petPoojaRule ? 'Franchise admin' : '';
    const off = !!(lockedBy || row || rule);
    return {
        productId: String(product._id),
        name: product.name,
        image: product.image || '',
        category: product.categoryId?.label || product.categoryId?.name || 'Other',
        vegType: product.vegType || 'veg',
        inStock: !off,
        lockedBy,   // switched off above the store: the manager cannot switch it on
        by: off ? lockedBy || row?.by || PET_POOJA : '',
        offAt: row?.offAt || null,
        backAt: lockedBy ? null : row?.backAt || null,
    };
};

async function readItems(storeId, filter = {}) {
    const products = await Product.find({ ...active, ...filter }).select('name image vegType inStock availability categoryId')
        .populate('categoryId', 'label name').sort({ name: 1 }).lean();
    const productId = { $in: products.map((p) => p._id) };
    const [rows, rules] = await Promise.all([
        StoreItemStock.find({ storeId, productId, ...stillOff(new Date()) }).lean(),
        StoreProductPrice.find({ storeId, productId, status: 'ACTIVE', availability: 'UNAVAILABLE' }).select('productId updatedBy').lean(),
    ]);
    const byId = (list) => new Map(list.map((r) => [String(r.productId), r]));
    const row = byId(rows); const rule = byId(rules);
    return products.map((p) => view(p, row.get(String(p._id)), rule.get(String(p._id))));
}

export async function listMenuStock(user) {
    const store = await myStore(user);
    const items = await readItems(store._id);
    return { items, outCount: items.filter((i) => !i.inStock).length };
}

export async function setMenuStock(user, productId, { inStock, back }) {
    const store = await myStore(user);
    const [item] = mongoose.isValidObjectId(productId) ? await readItems(store._id, { _id: productId }) : [];
    if (!item) throw new NotFoundError('Product not found');
    if (item.lockedBy) throw new ValidationError(`${item.name} was switched off by the ${item.lockedBy.toLowerCase()}. Ask them to switch it on.`);

    if (inStock) await switchOn(store._id, [productId]);
    else {
        const me = await StoreManager.findOne({ userId: user.userId, storeId: String(store._id) }).select('name').lean();
        await switchOff(store._id, [productId], { backAt: backAtFor(back), by: me?.name || 'Store Manager' });
    }
    emitStoreEvent(store._id, 'menu_stock');
    return (await readItems(store._id, { _id: productId }))[0];
}
