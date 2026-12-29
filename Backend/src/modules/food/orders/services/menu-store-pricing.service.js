import mongoose from 'mongoose';
import { StoreProductPrice } from '../../franchise/models/storeProductPrice.model.js';
import { applyStorePrice } from '../../franchise/services/storePriceRules.js';
import { markProducts } from '../../store/services/menuStock.service.js';
import { resolveStoreForLocation } from './order-store.service.js';

// Customer menu for one store: the same store price rules the order pricing uses (catalog-pricing.service.js),
// so the price on the menu is the price charged. A request names its store with ?storeId=, or with ?lat&lng
// (the customer's location, the way checkout picks the store). Neither, or no store found: catalogue prices.

/** The store a public menu request is for, or null. */
export async function menuStoreId(query = {}) {
  if (query.storeId && mongoose.isValidObjectId(String(query.storeId))) return String(query.storeId);
  const lat = parseFloat(query.lat);
  const lng = parseFloat(query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  // the store that would take the order now; when all are closed, the one that will take it (a scheduled order)
  for (const options of [{}, { anyHours: true }]) {
    try {
      return String((await resolveStoreForLocation(lat, lng, options)).store._id);
    } catch { /* no such store */ }
  }
  return null;
}

/**
 * Products (plain objects or documents) priced for the requested store. Ones the franchise admin does not sell there are left
 * out; ones that are out of stock stay, with `inStock: false` (the app shows them grey).
 */
export async function priceMenuForStore(products, query = {}) {
  const plain = products.map((p) => (p?.toObject ? p.toObject() : p));
  const storeId = await menuStoreId(query);
  if (!plain.length) return plain;
  if (!storeId) return markProducts(plain, null);
  const rules = new Map(
    (await StoreProductPrice.find({ storeId, productId: { $in: plain.map((p) => p._id) } }).lean()).map((r) => [String(r.productId), r]),
  );
  return markProducts(plain.map((p) => applyStorePrice(p, rules.get(String(p._id)))).filter(Boolean), storeId);
}
