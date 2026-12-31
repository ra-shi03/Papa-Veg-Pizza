import mongoose from 'mongoose';
import { FoodOrder } from '../../orders/models/order.model.js';
import { FoodTransaction } from '../../orders/models/foodTransaction.model.js';
import { FoodDeliveryWithdrawal } from '../models/foodDeliveryWithdrawal.model.js';
import { FoodDeliveryCashDeposit } from '../models/foodDeliveryCashDeposit.model.js';
import { FoodDeliveryPartner } from '../models/deliveryPartner.model.js';
import { DeliveryBonusTransaction } from '../../admin/models/deliveryBonusTransaction.model.js';
import { getDeliveryCashLimitSettings } from '../../admin/services/admin.service.js';
import { ValidationError } from '../../../../core/auth/errors.js';
import { createRazorpayOrder, getRazorpayKeyId, isRazorpayConfigured, verifyPaymentSignature, fetchRazorpayPayment } from '../../orders/helpers/razorpay.helper.js';
import { LEDGER_VERSION, expireStalePayments } from '../../cashflow/services/cashLedger.service.js';
import { logger } from '../../../../utils/logger.js';
import { riderWalletStatus } from './riderReadiness.service.js';
import { FoodPayout } from '../../payouts/models/payout.model.js';
import { RiderGigBooking } from '../../gigs/models/gigBooking.model.js';
import { riderBalances, HOLD_HOURS } from '../../payouts/services/payoutBalance.service.js';
import { requestRiderWithdrawals, DISPUTE_DAYS } from '../../payouts/services/payout.service.js';

const PURPOSES = ['cod_settlement', 'wallet_recharge'];
const purposeOf = (p) => (PURPOSES.includes(p) ? p : 'cod_settlement');
// Without a payment gateway a payment cannot be checked: only a dev server accepts it then (never production)
const canSkipSignature = () => !isRazorpayConfigured() && process.env.NODE_ENV !== 'production';

/**
 * Enhanced wallet fetch for delivery partners.
 * Integrates:
 * 1. Historical orders (earnings)
 * 2. Admin bonuses
 * 3. Withdrawals (pending/payout)
 * 4. Cash collected vs limit
 */
export const getDeliveryPartnerWalletEnhanced = async (deliveryPartnerId) => {
    if (!deliveryPartnerId || !mongoose.Types.ObjectId.isValid(deliveryPartnerId)) {
        throw new ValidationError('Invalid delivery partner ID');
    }

    const partnerId = new mongoose.Types.ObjectId(deliveryPartnerId);
    const partner = await FoodDeliveryPartner.findById(partnerId).lean();
    if (!partner) throw new ValidationError('Delivery partner not found');
    await expireStalePayments();

    const [cashLimitSettings, earningsAgg, bonusAgg, withdrawalAgg, withdrawalsList, depositList] = await Promise.all([
        getDeliveryCashLimitSettings(),
        // 1. Total Earnings from Delivered Orders
        FoodOrder.aggregate([
            { $match: { 'dispatch.deliveryPartnerId': partnerId, orderStatus: 'delivered' } },
            { $group: { _id: null, totalEarned: { $sum: { $ifNull: ['$riderEarning', 0] } } } }
        ]),
        // 4. Admin Bonuses
        DeliveryBonusTransaction.aggregate([
            { $match: { deliveryPartnerId: partnerId } },
            { $group: { _id: null, total: { $sum: { $ifNull: ['$amount', 0] } } } }
        ]),
        // 5. Withdrawal Aggregates (Approved vs Pending)
        FoodDeliveryWithdrawal.aggregate([
            { $match: { deliveryPartnerId: partnerId } },
            { 
                $group: { 
                    _id: null, 
                    totalWithdrawn: { $sum: { $cond: [{ $eq: ['$status', 'approved'] }, '$amount', 0] } },
                    pendingWithdrawals: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, '$amount', 0] } }
                } 
            }
        ]),
        // 6. Recent Withdrawals for History
        FoodDeliveryWithdrawal.find({ deliveryPartnerId: partnerId })
            .sort({ createdAt: -1 })
            .limit(50)
            .lean(),
        FoodDeliveryCashDeposit.find({ deliveryPartnerId: partnerId })
            .sort({ createdAt: -1 })
            .limit(50)
            .lean()
    ]);

    const totalEarned = Number(earningsAgg?.[0]?.totalEarned) || 0;
    const totalBonus = Number(bonusAgg?.[0]?.total) || 0;
    // Withdrawals are paid by each store the rider delivered for (modules/food/payouts); older requests still count
    const [balances, payouts] = await Promise.all([
        riderBalances(partnerId),
        FoodPayout.find({ kind: 'rider_withdrawal', payeeId: partnerId }).sort({ createdAt: -1 }).limit(50).lean(),
    ]);
    const sumOf = (status) => payouts.filter((p) => p.status === status).reduce((n, p) => n + (Number(p.amount) || 0), 0);
    const totalWithdrawn = (Number(withdrawalAgg?.[0]?.totalWithdrawn) || 0) + sumOf('paid');
    const pendingWithdrawals = (Number(withdrawalAgg?.[0]?.pendingWithdrawals) || 0) + sumOf('pending');
    const availableNow = Math.round(balances.reduce((n, b) => n + b.available, 0) * 100) / 100;
    const onHold = Math.round(balances.reduce((n, b) => n + b.onHold, 0) * 100) / 100;
    const storeNames = new Map(balances.map((b) => [b.storeId, b.storeName]));

    const deliveryWithdrawalLimit = Number(cashLimitSettings.deliveryWithdrawalLimit) || 100;

    // Pocket balance = what can be withdrawn now: earnings past the hold, per store, minus paid and waiting withdrawals
    const pocketBalance = availableNow;

    // Fetch transactions for UI (Orders, Bonuses, Withdrawals)
    const [ordersTx, penaltyTx] = await Promise.all([
        FoodOrder.find({ 'dispatch.deliveryPartnerId': partnerId, orderStatus: 'delivered' })
            .sort({ createdAt: -1 })
            .select('orderId riderEarning payment orderStatus cashSettlement createdAt')
            .limit(20)
            .lean(),
        RiderGigBooking.find({ riderId: partnerId, 'penalty.status': 'charged' })
            .sort({ 'penalty.chargedAt': -1 })
            .select('slotName date penalty')
            .limit(50)
            .lean(),
    ]);

    const transactions = [
        ...(ordersTx || []).map(o => ({
            id: o._id,
            type: 'payment',
            amount: o.riderEarning || 0,
            status: 'Completed',
            date: o.createdAt,
            description: o.cashSettlement?.version === LEDGER_VERSION
                ? 'COD delivery earning (kept from the cash)'
                : o.payment?.method === 'cash' ? 'COD delivery earning' : 'Online delivery earning',
            keptFromCash: o.cashSettlement?.version === LEDGER_VERSION ? Number(o.cashSettlement.riderKept) || 0 : 0,
            orderId: o.orderId
        })),
        // gig penalties (docs/gig-booking.md): owed to the company with the cash dues
        ...penaltyTx.map((b) => ({
            id: b._id,
            type: 'penalty',
            amount: b.penalty.amount,
            status: 'Charged',
            date: b.penalty.chargedAt,
            description: `Gig penalty (${b.penalty.kind === 'late_cancel' ? 'late cancellation' : 'not available'}) · ${b.slotName} · ${b.date}`,
        })),
        ...payouts.map((p) => ({
            id: p._id,
            type: 'withdrawal',
            amount: p.amount,
            status: { pending: 'Pending', paid: 'Completed', rejected: 'Rejected', reversed: 'Reversed' }[p.status] || p.status,
            date: p.createdAt,
            processedAt: p.payment?.paidAt || p.rejection?.at || null,
            description: `Withdrawal · ${storeNames.get(String(p.storeId)) || 'Store'}`,
            storeId: p.storeId ? String(p.storeId) : null,
            payoutMethod: p.payment?.method || 'bank_transfer',
            // the screenshot / receipt photo the franchise admin attached when paying (proof for the rider)
            proofUrl: p.payment?.proofUrl || '',
            reference: p.payment?.reference || '',
            failureReason: p.rejection?.reason || (p.status === 'reversed' ? p.dispute?.resolution || 'Marked not paid' : null),
            dispute: p.dispute?.status && p.dispute.status !== 'none' ? { status: p.dispute.status, outcome: p.dispute.outcome || '', resolution: p.dispute.resolution || '' } : null,
            canReportNotReceived: p.status === 'paid' && (!p.dispute || p.dispute.status === 'none')
                && p.payment?.paidAt && Date.now() - new Date(p.payment.paidAt).getTime() < DISPUTE_DAYS * 86400000,
        })),
        ...(withdrawalsList || []).map(w => ({
            id: w._id,
            type: 'withdrawal',
            amount: w.amount,
            status: w.status === 'pending' ? 'Pending' : (w.status === 'approved' ? 'Completed' : 'Rejected'),
            date: w.createdAt,
            description: `Withdrawal Request - ${w.paymentMethod}`,
            payoutMethod: w.paymentMethod
        })),
        // a payment the rider started and never finished (closed as Expired after 30 minutes) is not money in: not listed
        ...(depositList || []).filter((d) => d.status !== 'Expired').map(d => ({
            id: d._id,
            type: 'deposit',
            amount: d.amount,
            status: d.status || 'Pending',
            date: d.createdAt,
            description: `${d.purpose === 'wallet_recharge' ? 'Wallet recharge' : 'Paid to company (cash orders)'}${d.source === 'office' ? ' · at the office' : ''}`,
            reference: d.reference || '',
            purpose: d.purpose || 'cod_settlement',
            paymentMethod: d.paymentMethod || 'cash',
            razorpayPaymentId: d.razorpayPaymentId || '',
            razorpayOrderId: d.razorpayOrderId || ''
        }))
    ].sort((a, b) => new Date(b.date) - new Date(a.date));

    // The delivery wallet (cash flow, modules/food/cashflow): money paid in minus what the rider owes on delivered cash
    // orders, with their dues and how big a cash order they can take now (rider's own franchise minimum; each order
    // checks its own franchise's minimum on accept)
    const deliveryWallet = await riderWalletStatus(partnerId, partner.franchiseId || null);
    const cashInHand = deliveryWallet.dues;

    return {
        deliveryWallet,
        totalBalance: totalEarned + totalBonus, // Gross lifetime earnings
        pocketBalance, // Available to withdraw (past the hold, all stores)
        onHold, // delivered in the last HOLD_HOURS: withdrawable after that
        holdHours: HOLD_HOURS,
        storeBalances: balances, // what each store owes the rider
        cashInHand, // cash dues: what the rider still has to pay the company from cash orders (after keeping their pay)
        keptFromCash: deliveryWallet.keptFromCash, // the rider's pay they kept out of the cash
        totalWithdrawn, // Actually paid out
        pendingWithdrawals, // In process
        totalEarned,
        totalBonus,
        totalCashLimit: deliveryWallet.deposit, // what the rider keeps in the wallet
        availableCashLimit: deliveryWallet.cashOrderLimit, // the largest cash order (what they would owe on it) they can take now
        deliveryWithdrawalLimit,
        transactions: transactions.slice(0, 50)
    };
};

/**
 * Submits a new withdrawal request for a delivery partner.
 */
/**
 * The rider's Withdraw button: one request to each store that owes the rider (payouts module). The amount and the bank
 * details are worked out on the server; nothing from the request body is trusted except an optional storeId.
 */
export const requestDeliveryWithdrawal = async (deliveryPartnerId, payload = {}) => {
    const storeId = mongoose.Types.ObjectId.isValid(String(payload?.storeId || '')) ? String(payload.storeId) : undefined;
    return requestRiderWithdrawals(deliveryPartnerId, { storeId });
};

/**
 * Starts a payment from the delivery app (Razorpay on the super admin's keys):
 *   purpose 'cod_settlement' = "Pay to company": the cash dues from cash orders (at most what is due);
 *   purpose 'wallet_recharge' = money added to the wallet (any amount).
 * The amount and purpose are saved here, server side, on a Pending row; verify and the Razorpay webhook only complete
 * that row, so the amount credited is always the amount that was charged.
 */
export const createDeliveryCashDepositOrder = async (deliveryPartnerId, amountInr, purposeRaw) => {
    const purpose = purposeOf(purposeRaw);
    const amount = Math.round(Number(amountInr) * 100) / 100;
    if (!Number.isFinite(amount) || amount < 1) {
        throw new ValidationError('Amount must be at least ₹1');
    }
    if (amount > 500000) {
        throw new ValidationError('Maximum deposit is ₹5,00,000');
    }

    // "Pay to company" cannot be more than the rider's cash dues; a wallet recharge can be any amount
    if (purpose === 'cod_settlement') {
        const wallet = await riderWalletStatus(deliveryPartnerId);
        if (!(wallet.dues > 0)) throw new ValidationError('You have nothing to pay the company right now. To add money to your wallet, use Recharge.');
        if (amount > wallet.dues + 0.005) {
            throw new ValidationError(`You owe ₹${wallet.dues.toFixed(2)}: pay at most that. To add more, use Recharge.`);
        }
    }

    const amountPaise = Math.round(amount * 100);
    const receipt = `cash_deposit_${String(deliveryPartnerId).slice(-8)}_${Date.now()}`;

    let razorpay;
    if (!isRazorpayConfigured()) {
        if (!canSkipSignature()) throw new ValidationError('Online payment is not available right now. Please try again later.');
        razorpay = { key: getRazorpayKeyId() || 'rzp_test_dummy', orderId: `order_dev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, amount: amountPaise, currency: 'INR' };
    } else {
        const order = await createRazorpayOrder(amountPaise, 'INR', receipt);
        razorpay = { key: getRazorpayKeyId(), orderId: String(order.id), amount: Number(order.amount) || amountPaise, currency: order.currency || 'INR' };
    }
    const deposit = await FoodDeliveryCashDeposit.create({
        deliveryPartnerId,
        amount: Math.round(razorpay.amount) / 100,
        paymentMethod: 'razorpay',
        status: 'Pending',
        purpose,
        ledgerVersion: LEDGER_VERSION,
        source: 'app',
        razorpayOrderId: razorpay.orderId,
    });
    return { purpose, depositId: String(deposit._id), amount: deposit.amount, razorpay };
};

/**
 * Marks an app payment Completed once (verify and the webhook may both arrive). An Expired one (started, not finished in
 * 30 minutes) is completed too when Razorpay still took the money. Null when it was neither.
 */
async function completeDeposit(depositId, paymentId) {
    return FoodDeliveryCashDeposit.findOneAndUpdate(
        { _id: depositId, status: { $in: ['Pending', 'Expired'] } },
        { $set: { status: 'Completed', razorpayPaymentId: paymentId, paymentMethod: isRazorpayConfigured() ? 'razorpay' : 'cash' }, $unset: { expiredAt: 1 } },
        { new: true },
    ).lean();
}

export const verifyDeliveryCashDepositPayment = async (deliveryPartnerId, payload = {}) => {
    const orderId = String(payload?.razorpayOrderId || '').trim();
    const paymentId = String(payload?.razorpayPaymentId || '').trim();
    const signature = String(payload?.razorpaySignature || '').trim();

    if (!orderId) throw new ValidationError('razorpayOrderId is required');
    if (!paymentId) throw new ValidationError('razorpayPaymentId is required');
    if (!signature) throw new ValidationError('razorpaySignature is required');

    const isValid = isRazorpayConfigured()
        ? verifyPaymentSignature(orderId, paymentId, signature)
        : canSkipSignature();
    if (!isValid) throw new ValidationError('Payment verification failed');

    // the same payment never counts twice, for anyone
    const usedElsewhere = await FoodDeliveryCashDeposit.findOne({ razorpayPaymentId: paymentId, razorpayOrderId: { $ne: orderId } }).select('_id').lean();
    if (usedElsewhere) throw new ValidationError('This payment was already recorded.');

    let row = await FoodDeliveryCashDeposit.findOne({ deliveryPartnerId, razorpayOrderId: orderId }).lean();
    if (!row) {
        // a payment started before amounts were saved server side: take the amount Razorpay actually charged
        if (!isRazorpayConfigured()) throw new ValidationError('Unknown payment. Start the payment again from the app.');
        const payment = await fetchRazorpayPayment(paymentId);
        if (String(payment?.order_id || '') !== orderId || !['captured', 'authorized'].includes(String(payment?.status || ''))) {
            throw new ValidationError('Payment verification failed');
        }
        row = (await FoodDeliveryCashDeposit.create({
            deliveryPartnerId, amount: Math.round(Number(payment.amount) || 0) / 100, paymentMethod: 'razorpay', status: 'Pending',
            purpose: purposeOf(payload?.purpose), ledgerVersion: LEDGER_VERSION, source: 'app', razorpayOrderId: orderId,
        })).toObject();
    }

    const deposit = row.status === 'Completed' ? row : (await completeDeposit(row._id, paymentId)) || await FoodDeliveryCashDeposit.findById(row._id).lean();
    return {
        deposit,
        wallet: await getDeliveryPartnerWalletEnhanced(deliveryPartnerId)
    };
};

/**
 * Razorpay webhook (payment.captured) for a delivery app payment: completes the Pending row even when the app was
 * closed before it could verify. The amount must match what was saved when the payment started. True when handled.
 */
export const completeDepositFromWebhook = async (razorpayOrderId, razorpayPaymentId, amountPaise) => {
    if (!razorpayOrderId) return false;
    const row = await FoodDeliveryCashDeposit.findOne({ razorpayOrderId: String(razorpayOrderId) }).lean();
    if (!row) return false;
    if (row.status === 'Completed') return true;
    if (Math.round(Number(row.amount) * 100) !== Math.round(Number(amountPaise) || 0)) {
        logger.warn(`Rider payment ${razorpayOrderId}: captured ${amountPaise} paise but ${row.amount} was expected; left pending for a check`);
        return true;
    }
    await completeDeposit(row._id, String(razorpayPaymentId || ''));
    logger.info(`Rider payment ${razorpayOrderId} completed by webhook (${row.purpose}, ₹${row.amount})`);
    return true;
};
