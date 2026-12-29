import { FoodFranchise } from '../models/franchise.model.js';
import { FoodStore } from '../../store/models/store.model.js';
import { FoodOrder } from '../../orders/models/order.model.js';
import { ValidationError } from '../../../../core/auth/errors.js';

// A deactivated franchise stops its stores too (client decision 2026-12-29). Every place that takes orders already reads
// the store's `isActive`, so stopping a store is switching that off; `closedByFranchise` remembers which stores were
// stopped this way, so activating the franchise again opens those and leaves a store that was already off as it was.

export const FRANCHISE_OFF_MESSAGE = 'This franchise is deactivated, so its stores are closed. Please contact the head office.';
const STORE_OFF_MESSAGE = 'The franchise of this store is deactivated. Activate the franchise first.';
const FINISHED = ['delivered', 'cancelled_by_user', 'cancelled_by_store', 'cancelled_by_admin'];
const DAY = 24 * 60 * 60 * 1000;

/** Opens or stops the stores of a franchise together with it. Runs inside the caller's transaction. */
export const setStoresWithFranchise = (franchiseId, active, session) => (active
  ? FoodStore.updateMany({ franchiseId, closedByFranchise: true }, { $set: { isActive: true, closedByFranchise: false } }, { session })
  : FoodStore.updateMany({ franchiseId, isActive: { $ne: false } }, { $set: { isActive: false, closedByFranchise: true } }, { session }));

export async function isFranchiseActive(franchiseId) {
  if (!franchiseId) return true;
  const f = await FoodFranchise.findById(franchiseId).select('isActive').lean();
  return f?.isActive !== false;
}

/** A store cannot be switched on while its franchise is off. */
export async function assertFranchiseActive(franchiseId) {
  if (!(await isFranchiseActive(franchiseId))) throw new ValidationError(STORE_OFF_MESSAGE);
}

/**
 * True when a store manager must be kept out because the store's franchise is deactivated. While the store still has a
 * live order (placed or due in the last day, and paid or cash), the manager stays in to finish or cancel it, so no
 * customer is left waiting on an order that nobody can handle.
 */
export async function managerLockedOut(storeId) {
  if (!storeId) return false;
  const store = await FoodStore.findById(storeId).select('franchiseId').lean();
  if (!store || (await isFranchiseActive(store.franchiseId))) return false;
  const since = new Date(Date.now() - DAY);
  const live = await FoodOrder.exists({
    storeId: store._id,
    orderStatus: { $nin: FINISHED },
    $and: [
      { $or: [{ 'payment.method': { $in: ['cash', 'wallet'] } }, { 'payment.status': { $in: ['paid', 'authorized', 'captured', 'settled'] } }] },
      { $or: [{ createdAt: { $gte: since } }, { scheduledAt: { $gte: since } }] },
    ],
  });
  return !live;
}
