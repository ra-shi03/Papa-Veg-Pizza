import mongoose from 'mongoose';
import { FoodStore } from '../../store/models/store.model.js';
import { FoodZone } from '../../admin/models/zone.model.js';
import { ValidationError } from '../../../../core/auth/errors.js';
import { haversineKm } from './order.helpers.js';
import { hoursByStore, openStoreIds } from '../../franchise/services/storeHours.js';
import { assertSchedulable, isDeliverableAt } from './order-schedule.service.js';
import { FoodBusinessSettings } from '../../admin/models/businessSettings.model.js';
import { defaultTrainStoreIds } from '../../admin/services/businessSettings.service.js';
import { loadMethods as loadOrderMethods, methodAllowedAt } from '../../settings/services/orderMethods.service.js';

const CLOSED = 'The store is closed right now. Please order during its opening hours.';

const ORDERABLE = { approvalStatus: 'Approved', isActive: { $ne: false } };
const STORE_FIELDS = 'storeName code phone franchiseId zoneId address city state pincode latitude longitude';

const withLocation = (store) => {
  if (!store) return store;
  const hasPoint = Number.isFinite(store.latitude) && Number.isFinite(store.longitude);
  return { ...store, location: hasPoint ? { type: 'Point', coordinates: [store.longitude, store.latitude] } : undefined };
};

// Ray casting; zone coordinates are [{ latitude, longitude }].
const insidePolygon = (lat, lng, polygon = []) => {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if ((a.longitude > lng) !== (b.longitude > lng) &&
      lat < ((b.latitude - a.latitude) * (lng - a.longitude)) / (b.longitude - a.longitude) + a.latitude) {
      inside = !inside;
    }
  }
  return inside;
};

// Store that can take orders (approved + active + open per its operating hours) with a GeoJSON `location` for
// distance maths. Open right now, or for a scheduled order (`at`), able to deliver at that time.
export async function getOrderableStore(storeId, { at } = {}) {
  const store = await FoodStore.findOne({ _id: storeId, ...ORDERABLE }).select(STORE_FIELDS).lean();
  if (!store) throw new ValidationError('Store not accepting orders');
  if (at) await assertSchedulable(store._id, new Date(at));
  else if (!(await openStoreIds([store._id])).has(String(store._id))) throw new ValidationError(CLOSED);
  return withLocation(store);
}

/** A store a customer chose to collect from, whether or not it is open now (for listing its slots). */
export async function findOrderableStore(storeId) {
  const store = mongoose.isValidObjectId(storeId) ? await FoodStore.findOne({ _id: storeId, ...ORDERABLE }).select(STORE_FIELDS).lean() : null;
  if (!store) throw new ValidationError('Store not accepting orders');
  return withLocation(store);
}

export const TRAIN_NOT_AVAILABLE = 'Train delivery is not available yet';

/**
 * For a station that is not listed: of the chosen stores (or all), the first that offers train delivery and can take the
 * order (open now, or able to deliver at `at`). Chosen stores are tried in the order they were picked.
 */
async function defaultTrainStore(trainDelivery, { at, anyHours }) {
  const ids = defaultTrainStoreIds(trainDelivery).map(String);
  if (!trainDelivery?.defaultAllStores && !ids.length) throw new ValidationError(TRAIN_NOT_AVAILABLE);
  const found = await FoodStore.find({ ...ORDERABLE, ...(trainDelivery.defaultAllStores ? {} : { _id: { $in: ids } }) }).select(STORE_FIELDS).lean();
  if (!trainDelivery.defaultAllStores) found.sort((a, b) => ids.indexOf(String(a._id)) - ids.indexOf(String(b._id)));
  if (!found.length) throw new ValidationError(TRAIN_NOT_AVAILABLE);
  const method = (await loadOrderMethods()).find((m) => m.id === 'train');
  const offering = found.filter((s) => methodAllowedAt(method, s));
  const pool = offering.length ? offering : found; // none offers it: order placement says so
  if (at) {
    if (pool.length === 1) { await assertSchedulable(pool[0]._id, new Date(at)); return pool[0]; }
    const hours = await hoursByStore(pool.map((s) => s._id));
    const store = pool.find((s) => isDeliverableAt(hours.get(String(s._id)), at));
    if (!store) throw new ValidationError('No store can deliver at that time. Please pick another slot.');
    return store;
  }
  if (anyHours) return pool[0];
  const open = await openStoreIds(pool.map((s) => s._id));
  const store = pool.find((s) => open.has(String(s._id)));
  if (!store) throw new ValidationError(CLOSED);
  return store;
}

/**
 * The store for a train order, from the super admin's settings: the station's store, else the default train store,
 * else none (refused). Never any other store. The store must be approved and active, and open now, or at `at` for a
 * scheduled order (`anyHours` skips this, for listing delivery slots).
 */
export async function resolveTrainStore(stationCode, { at, anyHours = false } = {}) {
  const settings = await FoodBusinessSettings.findOne().sort({ createdAt: 1 }).select('trainDelivery').lean();
  const code = String(stationCode || '').trim().toUpperCase();
  const station = code ? (settings?.trainDelivery?.stations || []).find((s) => s.code === code) : null;
  if (!station) return { store: withLocation(await defaultTrainStore(settings?.trainDelivery, { at, anyHours })), station: null };
  const storeId = station.storeId;
  const store = await FoodStore.findOne({ _id: storeId, ...ORDERABLE }).select(STORE_FIELDS).lean();
  if (!store) throw new ValidationError(TRAIN_NOT_AVAILABLE);
  if (at) await assertSchedulable(store._id, new Date(at));
  else if (!anyHours && !(await openStoreIds([store._id])).has(String(store._id))) throw new ValidationError(CLOSED);
  return { store: withLocation(store), station };
}

// Nearest orderable, open store to a delivery point. Stores whose zone contains the point win; with a single
// store (or no coordinates) it simply falls back to the first orderable store.
// `at`: open at that time instead of now (scheduled orders). `anyHours`: skip the hours check (delivery slots).
export async function resolveStoreForLocation(lat, lng, { at, anyHours = false } = {}) {
  const stores = (await FoodStore.find(ORDERABLE).select(STORE_FIELDS).lean()).map(withLocation);
  if (stores.length === 0) throw new ValidationError('No store is available right now');

  const hasPoint = Number.isFinite(lat) && Number.isFinite(lng);
  let pool = stores;
  if (hasPoint) {
    const zoneIds = [...new Set(stores.map((s) => s.zoneId && String(s.zoneId)).filter(Boolean))];
    if (zoneIds.length) {
      const zones = await FoodZone.find({ _id: { $in: zoneIds }, isActive: true }).select('coordinates').lean();
      const matching = new Set(zones.filter((z) => insidePolygon(lat, lng, z.coordinates)).map((z) => String(z._id)));
      const inZone = stores.filter((s) => s.zoneId && matching.has(String(s.zoneId)));
      if (inZone.length) pool = inZone;
    }
  }
  // Only stores open right now, or able to deliver at `at` (operating hours, holidays, temporary closure)
  if (at) {
    const hours = await hoursByStore(pool.map((s) => s._id));
    pool = pool.filter((s) => isDeliverableAt(hours.get(String(s._id)), at));
    if (pool.length === 0) throw new ValidationError('No store can deliver at that time. Please pick another slot.');
  } else if (!anyHours) {
    const open = await openStoreIds(pool.map((s) => s._id));
    pool = pool.filter((s) => open.has(String(s._id)));
    if (pool.length === 0) throw new ValidationError(CLOSED);
  }

  const ranked = pool
    .map((store) => ({
      store,
      distanceKm: hasPoint && store.location
        ? haversineKm(lat, lng, store.latitude, store.longitude)
        : null,
    }))
    .sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
  return ranked[0];
}
