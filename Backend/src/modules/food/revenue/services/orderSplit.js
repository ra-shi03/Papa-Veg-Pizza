// Who gets what from one order (the online payment flow, client decision 2026-12-25):
//
//   Every rupee a customer pays reaches the super admin first (online, wallet, the rider's QR at the door, and the cash
//   riders deposit). The super admin keeps its share and owes the franchise the rest; the franchise pays its store
//   managers, kitchen staff and riders.
//
//   franchise revenue  = order amount (food after the coupon discount)
//                      + packaging (packaging fee + handling charge: the same thing for the client)
//                      + delivery fee
//                      + cancellation fee kept on a late cancellation
//   commission         = cut from the franchise revenue: a % of it, or a fixed ₹ per order (never more than the revenue),
//                        as the super admin had it set (Fees & Charges) when the order was placed
//   super admin share  = GST + platform fee + commission
//   franchise net      = franchise revenue - commission   (what the super admin pays the franchise)
//
// A delivered order counts everything. A cancelled order counts only the cancellation fee kept (no food was sold, so no
// GST or platform fee is earned). A fully refunded order counts nothing. Orders placed before the commission setting
// existed use the commission amount they were placed with (pricing.storeCommission).
//
// Cash orders (cash flow, client decision 2026-12-26, modules/food/cashflow): the rider keeps their own pay out of the
// cash (order.cashSettlement.riderKept) and pays the super admin the rest. Rider pay is the franchise's cost, so the
// franchise has in effect paid the rider already: what the super admin owes the franchise for that order is
//   franchiseDue = franchiseNet - riderKeptCash
// (and the rider is not paid that amount again: payouts/services/payoutBalance.service.js). This holds for a refunded
// order too: the rider kept the cash, so the franchise takes it back from the rider's next pay.
//
// Cash at the counter (2026-12-28): a pickup order paid in cash at the store (order.counterCash). The store keeps the
// whole bill, so the franchise already holds its net and the super admin's share:
//   franchiseDue = franchiseNet - riderKeptCash - storeKeptCash      (below 0: the franchise owes the super admin)
// It is netted against what the super admin owes the franchise on its other orders; what is left over the franchise
// pays with Pay to company (modules/food/cashflow). A refunded counter order: the super admin refunded the customer, the
// store still has the cash, so the whole bill is owed.
//
// "Paid at the door" (order.payment.method 'cash' or 'razorpay_qr') is decided when the order is placed. A prepaid
// order (online or wallet) can never be turned into cash later: the rider and the store can only complete it once the
// online payment is verified (orders/services/order-delivery.service.js, store/services/storeDelivery.service.js).
// Pure functions: nothing is read or saved here.

export const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const num = (v) => Math.max(0, Number(v) || 0);

export const CANCELLED_STATUSES = ['cancelled_by_user', 'cancelled_by_store', 'cancelled_by_admin'];
export const ONLINE_METHODS = ['razorpay', 'razorpay_qr', 'wallet'];

/** How the customer paid, in the words the panels use. */
export function paymentChannel(order) {
  const m = String(order?.payment?.method || 'cash');
  if (m === 'razorpay') return 'online';
  if (m === 'razorpay_qr') return 'cod_online';   // COD order paid by UPI QR at the door (super admin's Razorpay)
  if (m === 'wallet') return 'wallet';
  return 'cash';
}

/** The commission on `base` under a rule { type: 'fixed' | 'percent', value }. */
export function commissionOn(base, type, value) {
  const b = num(base);
  const v = num(value);
  if (!(b > 0) || !(v > 0)) return 0;
  if (type === 'percent') return r2(b * (Math.min(v, 100) / 100));
  return r2(Math.min(v, b));
}

/**
 * The split of one order. `tx` (its FoodTransaction, optional) only tells a full refund apart.
 * -> { counted, kind: 'delivered' | 'cancelled' | 'none', channel, foodAmount, packagingAmount, deliveryFee,
 *      cancellationFee, franchiseRevenue, commission, commissionRule, franchiseNet, platformFee, gst, superAdminShare,
 *      riderPay, riderKeptCash, storeKeptCash, franchiseDue }
 */
export function splitOrder(order, tx = null) {
  const p = order?.pricing || {};
  const status = String(order?.orderStatus || '');
  const refunded = tx?.status === 'refunded' || (status === 'delivered' && order?.payment?.status === 'refunded');
  const zero = {
    counted: false, kind: 'none', channel: paymentChannel(order), foodAmount: 0, packagingAmount: 0, deliveryFee: 0,
    cancellationFee: 0, franchiseRevenue: 0, commission: 0, commissionRule: null, franchiseNet: 0, platformFee: 0, gst: 0,
    superAdminShare: 0, riderPay: 0, riderKeptCash: 0, storeKeptCash: 0, franchiseDue: 0,
  };
  const cs = order?.cashSettlement;
  const riderKeptCash = status === 'delivered' && cs && Number(cs.version) === 2 ? r2(num(cs.riderKept)) : 0;
  const storeKeptCash = status === 'delivered' && order?.counterCash ? r2(num(order.counterCash.collected)) : 0;
  if (status === 'delivered' && refunded) return { ...zero, riderKeptCash, storeKeptCash, franchiseDue: r2(-riderKeptCash - storeKeptCash) };
  const rule = p.commissionType ? { type: p.commissionType, value: num(p.commissionValue) } : null;

  if (status === 'delivered' && !refunded) {
    const foodAmount = r2(Math.max(0, num(p.subtotal) - num(p.discount)));
    const packagingAmount = r2(num(p.packagingFee) + num(p.handlingFee));
    const deliveryFee = r2(num(p.deliveryFee));
    const franchiseRevenue = r2(foodAmount + packagingAmount + deliveryFee);
    const commission = rule ? commissionOn(franchiseRevenue, rule.type, rule.value) : r2(Math.min(num(p.storeCommission), franchiseRevenue));
    const platformFee = r2(num(p.platformFee));
    const gst = r2(num(p.tax));
    return {
      ...zero, counted: true, kind: 'delivered', foodAmount, packagingAmount, deliveryFee, franchiseRevenue, commission,
      commissionRule: rule, franchiseNet: r2(franchiseRevenue - commission), platformFee, gst,
      superAdminShare: r2(gst + platformFee + commission), riderPay: r2(num(order?.riderEarning)),
      riderKeptCash, storeKeptCash, franchiseDue: r2(franchiseRevenue - commission - riderKeptCash - storeKeptCash),
    };
  }

  const fee = r2(num(p.cancellationFeeCharged));
  if (CANCELLED_STATUSES.includes(status) && fee > 0) {
    const commission = rule ? commissionOn(fee, rule.type, rule.value) : 0;
    return {
      ...zero, counted: true, kind: 'cancelled', cancellationFee: fee, franchiseRevenue: fee, commission, commissionRule: rule,
      franchiseNet: r2(fee - commission), franchiseDue: r2(fee - commission), superAdminShare: commission,
    };
  }
  return zero;
}

/** When an order's money becomes final: delivery time, or the cancellation time. */
export function settledAtOf(order) {
  if (order?.orderStatus === 'delivered') return order?.deliveryState?.deliveredAt || order?.updatedAt || order?.createdAt || null;
  return order?.updatedAt || order?.createdAt || null;
}

/** Orders that can carry money for a franchise or the super admin: delivered, or cancelled with a fee kept. */
export const MONEY_ORDER_FILTER = {
  $or: [
    { orderStatus: 'delivered' },
    { orderStatus: { $in: CANCELLED_STATUSES }, 'pricing.cancellationFeeCharged': { $gt: 0 } },
  ],
};

/** The fields splitOrder and settledAtOf read. */
export const SPLIT_FIELDS = 'orderId order_id storeId franchiseId orderStatus payment.method payment.status riderEarning cashSettlement counterCash pricing deliveryState.deliveredAt createdAt updatedAt';
