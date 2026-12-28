import mongoose from 'mongoose';

const foodDeliveryCashDepositSchema = new mongoose.Schema({
    deliveryPartnerId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'FoodDeliveryPartner',
        required: true,
        index: true
    },
    amount: {
        type: Number,
        required: true,
        min: 0
    },
    paymentMethod: {
        type: String,
        enum: ['cash', 'razorpay', 'upi', 'bank_transfer'],
        default: 'cash'
    },
    status: {
        type: String,
        // Expired: started and not finished within 30 minutes, no money came in (cashflow expireStalePayments); a payment
        // Razorpay still reports later completes it then
        enum: ['Pending', 'Completed', 'Failed', 'Expired'],
        default: 'Pending',
        index: true
    },
    // cod_settlement: paying back COD cash collected; wallet_recharge: the rider adding money to the delivery wallet.
    // Both are money in: the wallet balance is every completed deposit minus the COD cash collected.
    purpose: {
        type: String,
        enum: ['cod_settlement', 'wallet_recharge'],
        default: 'cod_settlement',
        index: true
    },
    razorpayOrderId: {
        type: String,
        default: '',
        index: true
    },
    razorpayPaymentId: String,
    // Cash flow (2026-12-26, modules/food/cashflow): 2 = made under "the rider keeps their share" rule. Only a version 2
    // cod_settlement pays off the rider's cash dues; older rows still count in the wallet balance.
    ledgerVersion: { type: Number },
    // app = Razorpay from the delivery app; office = recorded by the super admin (cash / bank / UPI handed over)
    source: { type: String, enum: ['app', 'office'], default: 'app' },
    // office receipts: the receipt number or UTR (never reused)
    reference: { type: String, default: '', trim: true },
    adminId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    },
    adminName: String,
    adminNote: String,
    expiredAt: Date
}, {
    collection: 'food_delivery_cash_deposits', 
    timestamps: true 
});

foodDeliveryCashDepositSchema.index({ createdAt: -1 });

export const FoodDeliveryCashDeposit = mongoose.model('FoodDeliveryCashDeposit', foodDeliveryCashDepositSchema);
