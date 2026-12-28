import mongoose from 'mongoose';

// Money a franchise pays the super admin (cash flow, counter cash, 2026-12-28). A store keeps the cash it takes at the
// counter for pickup orders; the super admin's share of it (GST + platform fee + commission) comes off what the super
// admin pays the franchise. When the franchise owes more than it is owed, it pays the difference here:
//   source 'app'    = Razorpay from the franchise admin panel (Pay to company). The amount is saved on a Pending row
//                     when the payment starts; verify and the Razorpay webhook only complete that row.
//   source 'office' = recorded by the super admin (bank transfer / UPI / cash); the reference (UTR) is never reused.
// Completed payments are added to the franchise's earnings (payouts/services/payoutBalance.service.js).
const franchiseCashPaymentSchema = new mongoose.Schema({
  franchiseId: { type: mongoose.Schema.Types.ObjectId, ref: 'FoodFranchise', required: true, index: true },
  amount: { type: Number, required: true, min: 0 },
  // Expired: started and not finished within 30 minutes (cashLedger.service.js expireStalePayments); no money came in
  status: { type: String, enum: ['Pending', 'Completed', 'Expired'], default: 'Pending', index: true },
  source: { type: String, enum: ['app', 'office'], default: 'app' },
  method: { type: String, enum: ['razorpay', 'bank_transfer', 'upi', 'cash'], default: 'razorpay' },
  razorpayOrderId: { type: String, default: undefined },
  razorpayPaymentId: { type: String, default: undefined },
  reference: { type: String, default: '', trim: true },
  paidById: { type: mongoose.Schema.Types.ObjectId },
  paidByName: { type: String, default: '' },
  adminId: { type: mongoose.Schema.Types.ObjectId },
  adminName: { type: String, default: '' },
  note: { type: String, default: '' },
  completedAt: { type: Date },
  expiredAt: { type: Date },
}, { collection: 'food_franchise_cash_payments', timestamps: true });

franchiseCashPaymentSchema.index({ razorpayOrderId: 1 }, { unique: true, partialFilterExpression: { razorpayOrderId: { $type: 'string' } } });
franchiseCashPaymentSchema.index({ razorpayPaymentId: 1 }, { unique: true, partialFilterExpression: { razorpayPaymentId: { $type: 'string' } } });
franchiseCashPaymentSchema.index({ createdAt: -1 });

export const FranchiseCashPayment = mongoose.models.FranchiseCashPayment
  || mongoose.model('FranchiseCashPayment', franchiseCashPaymentSchema);
