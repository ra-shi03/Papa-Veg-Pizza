import { rewardForOrder, rewardOrderLine } from '../../user/services/rewardRedemption.service.js';
import { isPickupMethod } from '../../settings/services/orderMethods.service.js';
import mongoose from 'mongoose';
import { FoodOrder } from '../models/order.model.js';
import { FoodStore as FoodStore } from '../../store/models/store.model.js';
import { FoodFeeSettings } from '../../admin/models/feeSettings.model.js';
import { FoodAppConfig } from '../../settings/models/appConfig.model.js';
import { FoodCoupon } from '../../settings/models/foodCoupon.model.js';
import { couponToOffer, evaluateCoupon, findCouponOfferByCode } from '../../settings/services/couponOffer.service.js';
import { ValidationError } from '../../../../core/auth/errors.js';
import { haversineKm } from './order.helpers.js';
import { priceCartItems } from './catalog-pricing.service.js';
import { outOfStockIds } from '../../store/services/menuStock.service.js';
import { getOrderableStore } from './order-store.service.js';

// Until the super admin saves fees, nothing is charged.
const DEFAULT_FEES = {
  deliveryFee: 0,
  perKmFee: 0,
  zoneDeliveryFees: [],
  freeDeliveryUpTo: 0,
  freeDeliveryThreshold: 0,
  platformFee: 0,
  packagingFee: 0,
  handlingFee: 0,
  cancellationFee: 0,
  cancellationFreeMinutes: 0,
  gstRate: 0,
  feeTypes: {},
};

const round2 = (n) => Math.round(n * 100) / 100;
// A charge the super admin set as a percentage (feeTypes[key] === 'percent') is that % of `base`; otherwise the fixed amount.
export function chargeAmount(feeSettings, key, base) {
  const value = Number(feeSettings?.[key]);
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (feeSettings?.feeTypes?.[key] === 'percent') return round2(Math.max(0, Number(base) || 0) * (value / 100));
  return value;
}

// Delivery fee, km wise and zone wise (set by the super admin):
//   fee = base fee (covers the first km) + (distance - 1) x per km fee, rounded up to a whole rupee.
// The store's zone may have its own base fee and per km fee; otherwise the default ones apply.
// Distance unknown (no coordinates) = base fee only.
export function quoteDeliveryFee(feeSettings, { distanceKm, zoneId }) {
  const zoneRow = zoneId
    ? (feeSettings.zoneDeliveryFees || []).find((z) => String(z.zoneId) === String(zoneId))
    : null;
  const baseFee = Math.max(0, Number(zoneRow ? zoneRow.baseFee : feeSettings.deliveryFee) || 0);
  const perKmFee = Math.max(0, Number(zoneRow ? zoneRow.perKmFee : feeSettings.perKmFee) || 0);
  const km = Number.isFinite(distanceKm) ? Math.max(0, distanceKm) : null;
  const extraKm = km != null && km > 1 ? km - 1 : 0;
  const fee = Math.ceil(Math.round((baseFee + extraKm * perKmFee) * 100) / 100);
  return {
    fee,
    breakdown: {
      source: zoneRow ? 'zone' : 'default',
      ...(zoneRow ? { zoneId: String(zoneRow.zoneId), zoneName: zoneRow.zoneName || '' } : {}),
      distanceKm: km != null ? Math.round(km * 100) / 100 : undefined,
      baseFee,
      perKmFee,
      extraKm: Math.round(extraKm * 100) / 100,
      fee,
    },
  };
}

// The fees the super admin configured (all zero until they save any).
async function loadFeeSettings() {
  const doc = await FoodFeeSettings.findOne({ isActive: true }).sort({ createdAt: -1 }).lean();
  if (!doc) return DEFAULT_FEES;
  // A charge the super admin switched off (Fees & Charges toggle) is not applied and not shown: treat it as 0.
  const toggles = doc.feeToggles || {};
  const off = (k) => toggles[k] === false;
  const effective = { ...doc };
  for (const k of ['handlingFee', 'platformFee', 'packagingFee', 'deliveryFee', 'freeDeliveryThreshold', 'gstRate', 'cancellationFee', 'cancellationFreeMinutes']) {
    if (off(k)) effective[k] = 0;
  }
  // Own switches for the per km rate and the zone fees (Fees & Charges); the whole delivery fee off switches all three
  if (off('perKmFee') || off('deliveryFee')) effective.perKmFee = 0;
  if (off('zoneDeliveryFees') || off('deliveryFee')) effective.zoneDeliveryFees = [];
  if (off('deliveryFee')) effective.freeDeliveryUpTo = 0;
  // Once the super admin has saved settings, a field they left blank means 0, not the built-in default.
  return effective;
}

// Public view of the fees, so the cart can show the same numbers the server will charge.
export async function getPublicFeeConfig() {
  const f = await loadFeeSettings();
  const pick = (k) => Number(f[k]) || 0;
  return {
    deliveryFee: pick('deliveryFee'),
    perKmFee: pick('perKmFee'),
    zoneDeliveryFees: (f.zoneDeliveryFees || []).map((z) => ({ zoneId: String(z.zoneId), zoneName: z.zoneName || '', baseFee: Number(z.baseFee) || 0, perKmFee: Number(z.perKmFee) || 0 })),
    freeDeliveryUpTo: pick('freeDeliveryUpTo'),
    freeDeliveryThreshold: pick('freeDeliveryThreshold'),
    platformFee: pick('platformFee'),
    packagingFee: pick('packagingFee'),
    handlingFee: pick('handlingFee'),
    gstRate: pick('gstRate'),
    cancellationFee: pick('cancellationFee'),
    cancellationFreeMinutes: pick('cancellationFreeMinutes'),
    // which charges the customer should see; a switched-off one is already 0 above
    feeToggles: f.feeToggles || {},
    // 'percent' = the value above is a % (of the food total; cancellation: of the order total), else a fixed ₹ amount
    feeTypes: f.feeTypes || {},
  };
}

// Quote for a quick price check. Nothing is spent here.
export async function calculateOrderPricing(userId, dto) {
  const { pricing, items: allItems, reward } = await buildOrderPricing(userId, dto);
  // the free reward item is shown apart, so `lines` stays one per cart line
  const items = reward ? allItems.slice(0, -1) : allItems;
  // One priced line per cart line, in the same order: the cart shows these prices on its rows
  const lines = (items || []).map((it) => ({
    itemId: String(it.itemId || ''),
    name: it.name || '',
    size: it.size || '',
    quantity: Number(it.quantity) || 0,
    price: Number(it.price) || 0,
    lineTotal: Math.round((Number(it.price) || 0) * (Number(it.quantity) || 0) * 100) / 100,
  }));
  return { pricing, lines, ...(reward ? { rewardLine: { code: reward.code, name: reward.product.name, size: reward.product.size || '', crust: reward.product.crust || '' } } : {}) };
}

// Everything is rebuilt from the catalogue and the fee settings; prices and totals sent by the client are ignored.
export async function buildOrderPricing(userId, dto) {
  const store = await getOrderableStore(dto.storeId, { at: dto.scheduledAt });

  const { items: pricedItems, subtotal, offerClaims } = await priceCartItems(userId, dto.items, { storeId: store._id, at: dto.scheduledAt });
  // A reward code the customer applied: the free item is added to the order at no charge (it changes no price)
  const reward = dto.rewardCode ? await rewardForOrder(userId, dto.rewardCode) : null;
  if (reward && (await outOfStockIds(store._id, [reward.product.productId], { at: dto.scheduledAt })).size) {
    throw new ValidationError(`${reward.product.name} is out of stock at this store right now, so this reward code cannot be used on this order.`);
  }
  const items = reward ? [...pricedItems, rewardOrderLine(reward)] : pricedItems;

  const feeSettings = await loadFeeSettings();

  // Fixed ₹ or a % of the food total (Fees & Charges)
  const packagingFee = chargeAmount(feeSettings, 'packagingFee', subtotal);
  const platformFee = chargeAmount(feeSettings, 'platformFee', subtotal);

  const freeUpTo = Number(feeSettings.freeDeliveryUpTo || 0);
  const freeThreshold = Number(feeSettings.freeDeliveryThreshold || 0);
  let distanceKm = null;
  if (
    store?.location?.coordinates?.length === 2 &&
    dto?.deliveryAddress?.location?.coordinates?.length === 2
  ) {
    const [rLng, rLat] = store.location.coordinates;
    const [dLng, dLat] = dto.deliveryAddress.location.coordinates;
    const d = haversineKm(rLat, rLng, dLat, dLng);
    distanceKm = Number.isFinite(d) ? d : null;
  }
  let deliveryFee = 0;
  let deliveryFeeBreakdown = null;
  if (
    Number.isFinite(freeUpTo) &&
    freeUpTo > 0 &&
    subtotal >= freeUpTo
  ) {
    deliveryFee = 0;
  } else if (
    Number.isFinite(freeThreshold) &&
    freeThreshold > 0 &&
    subtotal >= freeThreshold
  ) {
    deliveryFee = 0;
  } else {
    const quote = quoteDeliveryFee(feeSettings, { distanceKm, zoneId: store?.zoneId });
    deliveryFee = quote.fee;
    deliveryFeeBreakdown = quote.breakdown;
  }

  const handlingFee = chargeAmount(feeSettings, 'handlingFee', subtotal);
  const cancellationFreeMinutes = Number(feeSettings.cancellationFreeMinutes) > 0 ? Number(feeSettings.cancellationFreeMinutes) : 0;
  const gstRate = feeSettings.gstRate != null ? Number(feeSettings.gstRate) : 0;

  let discount = 0;
  let appliedCoupon = null;
  const codeRaw = dto.couponCode
    ? String(dto.couponCode).trim().toUpperCase()
    : "";

  if (codeRaw) {
    const appConfig = await FoodAppConfig.findOne().lean();
    if (appConfig && appConfig.couponEnabled === false) {
      throw new ValidationError("Coupon system is currently disabled globally");
    }
    // Only coupons the super admin manages (Marketing > Coupons); the rules are in evaluateCoupon.
    const offer = await findCouponOfferByCode(codeRaw);
    if (offer) {
      const result = await evaluateCoupon(offer, { userId, store, items, subtotal });
      if (result.ok) {
        discount = result.discount;
        appliedCoupon = { code: codeRaw, discount };
      }
    }
  }

  // GST is charged on the food after discount plus the handling charge (what the cart shows).
  const taxable = Math.max(0, subtotal - discount + handlingFee);
  const tax =
    Number.isFinite(gstRate) && gstRate > 0
      ? Math.round(taxable * (gstRate / 100))
      : 0;

  // Collected at the store: nothing is delivered, so no delivery fee
  if (isPickupMethod(dto.orderMethod)) { deliveryFee = 0; deliveryFeeBreakdown = null; }

  const total = Math.max(
    0,
    subtotal + packagingFee + deliveryFee + platformFee + handlingFee + tax - discount,
  );

  // Kept from a late cancellation: fixed ₹, or a % of this order's total (stored on the order as a ₹ amount)
  const cancellationFee = chargeAmount(feeSettings, 'cancellationFee', total);

  // The super admin's commission rule, kept on the order when it is placed (not part of the customer's bill)
  const commissionValue = Number(feeSettings.commissionFee) > 0 ? Number(feeSettings.commissionFee) : 0;
  const commission = commissionValue > 0
    ? { type: feeSettings.feeTypes?.commissionFee === 'percent' ? 'percent' : 'fixed', value: commissionValue }
    : null;

  return {
    items,
    reward,
    offerClaims,
    commission,
    pricing: {
      subtotal,
      tax,
      packagingFee,
      deliveryFee,
      deliveryFeeBreakdown: deliveryFeeBreakdown || undefined,
      freeDeliveryUpTo: Number.isFinite(freeUpTo) ? freeUpTo : undefined,
      platformFee,
      handlingFee,
      cancellationFee,
      cancellationFreeMinutes,
      discount,
      total,
      gstRate: Number.isFinite(gstRate) ? gstRate : 0,
      currency: "INR",
      couponCode: appliedCoupon?.code || codeRaw || null,
      appliedCoupon,
    },
  };
}

// For each coupon the super admin published: does it work for this cart, why not, and what would it save.
// The cart uses this to enable or lock the Apply button.
export async function getCouponEligibility(userId, dto) {
  // Whether a coupon fits this cart does not depend on opening hours, so a closed store must not hide the answer.
  const store = await FoodStore.findOne({ _id: dto.storeId, approvalStatus: 'Approved', isActive: { $ne: false } }).select('_id').lean();
  if (!store) throw new ValidationError('Store not accepting orders');
  // nor on what is out of stock: checkout says that
  const { items, subtotal } = await priceCartItems(userId, dto.items, { storeId: store._id, checkStock: false });
  const appConfig = await FoodAppConfig.findOne().lean();
  if (appConfig && appConfig.couponEnabled === false) return { coupons: [] };
  const coupons = await FoodCoupon.find({ isActive: { $ne: false } }).lean();
  const out = [];
  for (const c of coupons) {
    const offer = couponToOffer(c);
    const r = await evaluateCoupon(offer, { userId, store, items, subtotal });
    out.push({ couponCode: offer.couponCode, eligible: r.ok, reason: r.reason, saving: r.discount, eligibleSubtotal: r.eligibleSubtotal });
  }
  return { coupons: out };
}
