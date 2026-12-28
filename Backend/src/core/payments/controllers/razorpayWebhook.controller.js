import crypto from 'crypto';
import mongoose from 'mongoose';
import { FoodOrder } from '../../../modules/food/orders/models/order.model.js';
import * as foodTransactionService from '../../../modules/food/orders/services/foodTransaction.service.js';
import { FoodTransaction } from '../../../modules/food/orders/models/foodTransaction.model.js';
import { config } from '../../../config/env.js';
import { getRazorpayWebhookSecret, safeEqual } from '../../../modules/food/orders/helpers/razorpay.helper.js';
import { logger } from '../../../utils/logger.js';
import { completeDepositFromWebhook } from '../../../modules/food/delivery/services/deliveryFinance.service.js';
import { completeFranchisePaymentFromWebhook } from '../../../modules/food/cashflow/services/franchiseCashPayment.service.js';

/**
 * ✅ NEW: Centralized Razorpay Webhook Handler (Core Layer)
 * Manages atomic updates for order payments and refunds across all modules.
 */
export const handleRazorpayWebhook = async (req, res) => {
    const signature = req.headers['x-razorpay-signature'];
    const secret = getRazorpayWebhookSecret();

    // 1. Verify Signature using raw body buffer
    if (!signature || !secret || !req.rawBody) {
        logger.warn('Razorpay Webhook: Missing signature or rawBody buffer.');
        return res.status(400).send('Invalid signature');
    }

    const expected = crypto
        .createHmac('sha256', secret)
        .update(req.rawBody)
        .digest('hex');

    // constant-time: how many leading characters matched must not be observable
    if (!safeEqual(expected, signature)) {
        logger.warn('Razorpay Webhook: Signature verification failed.');
        return res.status(400).send('Invalid signature');
    }

    const { event, payload } = req.body;
    logger.info(`Razorpay Webhook Received: ${event}`);

    try {
        // --- 🟢 Handle Payment Captured (Success) ---
        if (event === 'payment.captured') {
            const paymentObj = payload.payment.entity;
            const rzOrderId = paymentObj.order_id;
            const rzPaymentId = paymentObj.id;

            // Atomic update to mark as paid if not already
            const order = await FoodOrder.findOneAndUpdate(
                { 
                    "payment.razorpay.orderId": rzOrderId, 
                    "payment.status": { $ne: 'paid' } 
                },
                { 
                    $set: { 
                        "payment.status": 'paid', 
                        "payment.razorpay.paymentId": rzPaymentId 
                    } 
                },
                { new: true }
            );

            if (order) {
                // ✅ UPDATED: Wrapped in try-catch to prevent secondary failures from breaking the webhook response
                try {
                    await foodTransactionService.updateTransactionStatus(order._id, 'captured', {
                        status: 'captured',
                        razorpayPaymentId: rzPaymentId,
                        note: 'Payment status synced via Webhook (payment.captured)'
                    });
                } catch (ledgerErr) {
                    logger.error(`Webhook Ledger Error (Order ${order.orderId}): ${ledgerErr.message}`);
                }
                logger.info(`Webhook [payment.captured]: Synced Order ${order.orderId} (Status=paid)`);
            } else if (await completeDepositFromWebhook(rzOrderId, rzPaymentId, paymentObj.amount)) {
                // a delivery partner's payment from the app (Pay to company / wallet recharge, modules/food/cashflow)
                logger.info(`Webhook [payment.captured]: rider payment ${rzOrderId} handled`);
            } else if (await completeFranchisePaymentFromWebhook(rzOrderId, rzPaymentId, paymentObj.amount)) {
                // a franchise's Pay to company (cash its stores took at the counter, modules/food/cashflow)
                logger.info(`Webhook [payment.captured]: franchise payment ${rzOrderId} handled`);
            } else {
                // ✅ ADDED: Log warn if order not found but payment was captured
                logger.warn(`Webhook [payment.captured]: Order not found or already paid for RZ-Order: ${rzOrderId}`);
            }
        }

        // --- COD paid online at the door: the rider's QR is a payment link on the super admin's Razorpay account ---
        // The rider app also polls for it; this marks it paid even when nobody is polling. The order itself becomes
        // 'razorpay_qr' paid when the rider completes the delivery (order-delivery.service.js).
        if (event === 'payment_link.paid') {
            const linkId = payload?.payment_link?.entity?.id;
            if (linkId) {
                const r = await FoodTransaction.updateOne(
                    { 'payment.qr.paymentLinkId': linkId, 'payment.status': { $ne: 'paid' } },
                    { $set: { 'payment.status': 'paid', 'payment.qr.status': 'paid' } },
                );
                logger.info(`Webhook [payment_link.paid]: link ${linkId} ${r.modifiedCount ? 'marked paid' : 'already paid or unknown'}`);
            }
        }

        // --- 🔴 Handle Refund Processed ---
        if (event === 'refund.processed') {
            const refundObj = payload.refund.entity;
            const rzPaymentId = refundObj.payment_id;
            const rzRefundId = refundObj.id;
            const refundAmount = refundObj.amount / 100; // to major unit

            // Sync refund fields in the order
            const order = await FoodOrder.findOneAndUpdate(
                { 
                    "payment.razorpay.paymentId": rzPaymentId,
                    "payment.refund.status": { $ne: 'processed' }
                },
                { 
                    $set: { 
                        "payment.status": 'refunded',
                        "payment.refund": {
                            status: 'processed',
                            amount: refundAmount,
                            refundId: rzRefundId,
                            processedAt: new Date()
                        }
                    } 
                },
                { new: true }
            );

            if (order) {
                logger.info(`Webhook [refund.processed]: Synced Order ${order.orderId} (Refunded)`);
            } else {
                // ✅ ADDED: Log warn if order not found for refund
                logger.warn(`Webhook [refund.processed]: Order not found or already refunded for RZ-Payment: ${rzPaymentId}`);
            }
        }

        res.status(200).json({ status: 'ok' });
    } catch (err) {
        logger.error(`Razorpay Webhook Logic Error: ${err.message}`);
        res.status(500).json({ message: 'Internal Server Error' });
    }
};
