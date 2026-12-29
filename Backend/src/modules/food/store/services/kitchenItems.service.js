import { FoodOrder } from '../../orders/models/order.model.js';
import { KitchenItem } from '../models/kitchenItem.model.js';
import { requireStore, toObjectId } from './storeOrders.service.js';

// The orders in a store's kitchen and the cards behind them (one per thing the kitchen makes; the Kitchen Queue rejects
// items by card). There are no stations: staff are put on the order itself (storeOrders.service.js assignStaff).
// Every query is scoped by the storeId in the token.

export const IN_KITCHEN = ['confirmed', 'preparing'];

export const priorityLabel = (order) => (order?.kitchen?.priority === 'urgent' ? 'EXPRESS' : 'NORMAL');

export const isDelayed = (order) => !!order.kitchen?.expectedReadyAt && new Date(order.kitchen.expectedReadyAt) < new Date() && !order.kitchen?.delayResolvedAt;

/** Orders in the kitchen of the caller's store (the store manager sees them all). */
export async function visibleKitchenOrders(user, extra = {}) {
  const storeId = toObjectId(requireStore(user));
  const filter = { storeId, orderStatus: { $in: IN_KITCHEN }, ...extra };
  return FoodOrder.find(filter).sort({ createdAt: -1 }).limit(200).lean();
}

/**
 * The cards the kitchen works on for an order: one per thing it makes. A normal line is one card. A combo is one card for
 * each pizza (sandwich, taco) in it; the dips, crispies and drinks in it are packed, not made, so they have no card (they are listed on the order).
 */
export function kitchenUnits(order) {
  const units = [];
  (order.items || []).forEach((it, lineIndex) => {
    const made = (it.components || []).filter((c) => c.kitchen);
    if (made.length > 0) {
      made.forEach((c) => units.push({
        lineIndex, name: c.name || '', size: c.size || '', crust: c.crust || '', toppings: [],
        quantity: Math.max(1, (c.quantity || 1) * (it.quantity || 1)), comboName: it.name || '',
      }));
    } else {
      units.push({
        lineIndex, name: it.name || '', size: it.size || it.variantName || '', crust: it.crust || '',
        toppings: (it.selectedAddons || []).map((a) => a.name), quantity: it.quantity || 1, comboName: '',
      });
    }
  });
  return units;
}

/** The order line a kitchen card belongs to. Cards made before combos existed have no lineIndex: theirs is the index. */
export const lineOf = (row) => (Number.isInteger(row.lineIndex) ? row.lineIndex : row.index);

/** Creates the per-pizza rows of orders that entered the kitchen (idempotent). */
export async function ensureItems(orders) {
  const ops = [];
  for (const order of orders) {
    kitchenUnits(order).forEach((unit, index) => {
      ops.push({
        updateOne: {
          filter: { orderId: order._id, index },
          update: {
            $setOnInsert: {
              orderId: order._id,
              storeId: order.storeId,
              index,
              lineIndex: unit.lineIndex,
              comboName: unit.comboName,
              name: unit.name,
              size: unit.size,
              crust: unit.crust,
              toppings: unit.toppings,
              quantity: unit.quantity,
            },
          },
          upsert: true,
        },
      });
    });
  }
  if (ops.length) await KitchenItem.bulkWrite(ops, { ordered: false });
}
