import mongoose from 'mongoose';
import { FoodDeliveryPartner } from '../models/deliveryPartner.model.js';
import {
  riderLedgers, walletView, riderWallet, franchiseMinBalance as minOf, coversOrder, isCashOrder,
} from '../../cashflow/services/cashLedger.service.js';

// What a delivery partner needs before taking orders:
//   1. payout details: bank account (holder, number, IFSC) and a UPI id. Needed to go online and to accept any order.
//   2. for a CASH order only (cash flow, client decision 2026-12-26, modules/food/cashflow): the delivery wallet must
//      cover what the rider will owe on it (the bill minus their own pay), counting the cash orders they are carrying
//      and that order's franchise minimum (FoodFranchise.riderWalletMinBalance, ₹0 when not set). Online orders carry
//      no cash: no wallet check.

const toId = (v) => new mongoose.Types.ObjectId(String(v));

/** An error the app can act on: `code` tells it which screen to open, `data` carries the numbers. */
export const readinessError = (message, code, data = {}) =>
  Object.assign(new Error(message), { name: 'ValidationError', statusCode: 400, publicCode: code, publicData: data });

const PAYOUT_FIELDS = [
  ['bankAccountHolderName', 'account holder name'],
  ['bankAccountNumber', 'account number'],
  ['bankIfscCode', 'IFSC code'],
  ['upiId', 'UPI id'],
];

/** The payout details still missing on a rider record (empty when complete). */
export const missingPayoutDetails = (partner = {}) =>
  PAYOUT_FIELDS.filter(([key]) => !String(partner?.[key] || '').trim()).map(([, label]) => label);

export const PAYOUT_SELECT = PAYOUT_FIELDS.map(([k]) => k).join(' ');

export function assertPayoutDetails(partner) {
  const missing = missingPayoutDetails(partner);
  if (missing.length) {
    throw readinessError(
      `Add your bank and payment details first (missing: ${missing.join(', ')}). Then you can go online and deliver orders.`,
      'PAYOUT_DETAILS_REQUIRED',
      { missing },
    );
  }
}

/** Delivery wallet figures for many riders at once: Map(riderId -> walletView without a minimum). */
export async function walletBalances(riderIds = []) {
  const ledgers = await riderLedgers(riderIds);
  return new Map([...ledgers].map(([id, l]) => [id, walletView(l, 0)]));
}

export const franchiseMinBalance = minOf;

/** The rider's wallet with the rule for one franchise: what the app shows. */
export async function riderWalletStatus(riderId, franchiseId = null) {
  return riderWallet(riderId, franchiseId);
}

const cashMessage = (w, cover) => `This is a cash order: after keeping your pay you will owe ₹${cover.payable.toFixed(2)} for it. `
  + `Your wallet covers ₹${Math.max(0, w.cashOrderLimit - w.shortBy).toFixed(2)} now (balance ₹${w.balance.toFixed(2)}`
  + `${w.carrying > 0 ? `, ₹${w.carrying.toFixed(2)} on cash orders you are carrying` : ''}`
  + `${w.minBalance > 0 ? `, minimum ₹${w.minBalance.toFixed(2)}` : ''}). Recharge or pay your dues: add at least ₹${cover.shortBy.toFixed(2)}.`;

/**
 * Before a rider takes an order: payout details complete; for a cash order, a wallet that covers it.
 * `order` needs pricing.total, riderEarning, payment.method and _id.
 */
export async function assertCanTakeOrder(riderId, franchiseId, order = null) {
  const partner = await FoodDeliveryPartner.findById(riderId).select(PAYOUT_SELECT).lean();
  assertPayoutDetails(partner);
  if (!order || !isCashOrder(order)) return null;
  const wallet = await riderWallet(riderId, franchiseId, { excludeOrderId: order._id });
  const cover = coversOrder(wallet, order);
  if (!cover.ok) {
    throw readinessError(cashMessage(wallet, cover), 'WALLET_RECHARGE_REQUIRED', { ...wallet, orderPayable: cover.payable, shortBy: cover.shortBy });
  }
  return wallet;
}

/** Of these riders, the ones who may take this order now (payout details; for a cash order, a wallet that covers it). */
export async function readyRiderIds(riderIds = [], franchiseId = null, order = null) {
  if (!riderIds.length) return new Set();
  const cash = order && isCashOrder(order);
  const [partners, ledgers, minBalance] = await Promise.all([
    FoodDeliveryPartner.find({ _id: { $in: riderIds.map(toId) } }).select(PAYOUT_SELECT).lean(),
    cash ? riderLedgers(riderIds, { excludeOrderId: order._id }) : Promise.resolve(new Map()),
    cash ? minOf(franchiseId) : Promise.resolve(0),
  ]);
  return new Set(
    partners
      .filter((p) => !missingPayoutDetails(p).length)
      .filter((p) => !cash || coversOrder(walletView(ledgers.get(String(p._id)), minBalance), order).ok)
      .map((p) => String(p._id)),
  );
}

/** For lists: each rider's largest cash order (what they would owe on it) they can take now for this franchise. */
export async function cashOrderLimits(riderIds = [], franchiseId = null) {
  const [ledgers, minBalance] = await Promise.all([riderLedgers(riderIds), minOf(franchiseId)]);
  return new Map([...ledgers].map(([id, l]) => [id, walletView(l, minBalance)]));
}
