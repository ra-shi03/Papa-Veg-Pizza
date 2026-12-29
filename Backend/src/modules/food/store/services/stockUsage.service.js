import { FoodOrder } from '../../orders/models/order.model.js';
import { KitchenItem } from '../models/kitchenItem.model.js';
import { Recipe } from '../models/recipe.model.js';
import { StoreIngredient } from '../models/storeIngredient.model.js';
import { StockTransaction } from '../models/stockTransaction.model.js';
import { nameKeyOf } from './inventoryAccess.js';
import { syncStockSignals } from './inventory.service.js';
import { lineOf } from './kitchenItems.service.js';

// Stock used by orders. When an order is confirmed (ready for the rider) the ingredients of its recipes come off the
// store's stock, once per order (`kitchen.stockUsedAt`), however it was confirmed: the panel, Pet Pooja or a bulk order.
//   - a line uses the recipe with the same name and size, else the one with the same name and no size (all sizes);
//   - a combo uses the recipe of each thing inside it; add-ons (extra cheese...) use a recipe named like the add-on;
//   - items without a recipe, items the kitchen rejected and ingredients nobody has counted yet change nothing.
// Stock never goes below zero: what is left is taken and the history says how much was needed.

const round4 = (n) => Math.round((Number(n) || 0) * 10000) / 10000;

const UNITS = {
  kg: ['mass', 1000], kgs: ['mass', 1000], kilogram: ['mass', 1000], g: ['mass', 1], gm: ['mass', 1], gms: ['mass', 1], gram: ['mass', 1], grams: ['mass', 1],
  litre: ['volume', 1000], litres: ['volume', 1000], liter: ['volume', 1000], l: ['volume', 1000], ltr: ['volume', 1000], ml: ['volume', 1],
  pcs: ['count', 1], pc: ['count', 1], piece: ['count', 1], pieces: ['count', 1],
};
const unitKey = (u) => String(u || '').trim().toLowerCase().replace(/\.$/, '');

/** `quantity` given in `from`, in the stock unit `to`; null when the two cannot be compared (grams of a thing counted in pieces). */
export function convertQuantity(quantity, from, to) {
  const a = unitKey(from);
  const b = unitKey(to);
  if (!a || a === b) return Number(quantity);
  const ua = UNITS[a];
  const ub = UNITS[b];
  if (!ua || !ub || ua[0] !== ub[0]) return null;
  return (Number(quantity) * ua[1]) / ub[1];
}

/** (name, size) -> the store's recipe for it, or null. */
export function recipeFinder(recipes) {
  const byKey = new Map(recipes.map((r) => [`${nameKeyOf(r.name)}|${nameKeyOf(r.size)}`, r]));
  return (name, size) => byKey.get(`${nameKeyOf(name)}|${nameKeyOf(size)}`) || byKey.get(`${nameKeyOf(name)}|`) || null;
}

/** What was made for an order: [{ name, size, count }]. */
function madeIn(order, rejectedLines) {
  const made = [];
  (order.items || []).forEach((it, index) => {
    if (rejectedLines.has(index)) return;
    const qty = Math.max(1, Number(it.quantity) || 1);
    const size = it.size || it.variantName || '';
    if (it.components?.length) it.components.forEach((c) => made.push({ name: c.name, size: c.size, count: (c.quantity || 1) * qty }));
    else made.push({ name: it.name, size, count: qty });
    (it.selectedAddons || []).forEach((a) => made.push({ name: a.name, size, count: qty }));
  });
  return made;
}

/** Takes the ingredients of one order off its store's stock. -> number of ingredients changed (0 when already done). */
export async function useStockForOrder(orderId) {
  const order = await FoodOrder.findById(orderId).select('order_id storeId items kitchen.stockUsedAt').lean();
  if (!order?.storeId || order.kitchen?.stockUsedAt) return 0;
  const recipes = await Recipe.find({ storeId: order.storeId }).select('name size ingredients').lean();
  if (!recipes.length) return 0;

  // whoever sets the mark takes the stock, so a repeated or simultaneous confirmation changes nothing
  const claimed = await FoodOrder.updateOne({ _id: order._id, 'kitchen.stockUsedAt': null }, { $set: { 'kitchen.stockUsedAt': new Date() } });
  if (!claimed.modifiedCount) return 0;

  const rejected = await KitchenItem.find({ orderId: order._id, rejected: true }).select('index lineIndex').lean();
  const find = recipeFinder(recipes);
  const lines = new Map();   // ingredient id -> [{ quantity, unit }]
  for (const { name, size, count } of madeIn(order, new Set(rejected.map(lineOf)))) {
    for (const line of find(name, size)?.ingredients || []) {
      if (!line.ingredientId || !(line.quantity > 0)) continue;
      const key = String(line.ingredientId);
      lines.set(key, [...(lines.get(key) || []), { quantity: line.quantity * count, unit: line.unit }]);
    }
  }
  if (!lines.size) return 0;

  const stock = await StoreIngredient.find({ _id: { $in: [...lines.keys()] }, storeId: order.storeId, tracked: true }).select('unit').lean();
  let changed = 0;
  for (const ing of stock) {
    const needed = round4(lines.get(String(ing._id)).reduce((n, l) => n + (convertQuantity(l.quantity, l.unit, ing.unit) || 0), 0));
    if (!(needed > 0)) continue;
    const before = await StoreIngredient.findOneAndUpdate(
      { _id: ing._id, storeId: order.storeId },
      [{ $set: { currentStock: { $max: [0, { $round: [{ $subtract: ['$currentStock', needed] }, 4] }] }, lastUpdatedBy: 'Orders', updatedAt: '$$NOW' } }],
      { returnDocument: 'before' },
    ).lean();
    if (!before || !(before.currentStock > 0)) continue;   // nothing left to take; the shortage is already open
    const taken = round4(Math.min(before.currentStock, needed));
    const newStock = round4(before.currentStock - taken);
    await StockTransaction.create({
      storeId: order.storeId, ingredientId: ing._id, type: 'stock_out', quantity: taken, previousStock: before.currentStock, newStock,
      reason: `Used for order ${order.order_id}${taken < needed ? ` (needed ${needed} ${ing.unit}, only ${taken} was in stock)` : ''}`,
      source: 'order', createdBy: 'Orders',
    });
    await syncStockSignals(order.storeId, { ...before, currentStock: newStock });
    changed += 1;
  }
  return changed;
}

/** Never holds up or fails the order. */
export function useStockForOrderSafely(orderId) {
  useStockForOrder(orderId).catch((err) => console.error(`[stock] could not take the stock of order ${orderId}: ${err.message}`));
}
