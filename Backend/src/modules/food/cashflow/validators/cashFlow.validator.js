import { z } from 'zod';
import { ValidationError } from '../../../../core/auth/errors.js';

// Shapes of the request bodies and queries. The rules on the values (limits, dues, unique references) are in
// services/cashFlow.service.js.
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').optional();
const id = z.string().regex(/^[a-f0-9]{24}$/i, 'Not a valid id').optional();
const amount = z.union([z.number(), z.string().regex(/^\d+(\.\d{1,2})?$/, 'Amount must be a number')]);

const schemas = {
  query: z.object({
    from: date, to: date, storeId: id, franchiseId: id, riderId: id,
    status: z.enum(['paid', 'pending', '']).optional(),
    page: z.string().regex(/^\d{1,5}$/).optional(), limit: z.string().regex(/^\d{1,3}$/).optional(),
  }).passthrough(),
  receipt: z.object({
    amount,
    method: z.string().max(20),
    reference: z.string().max(60),
    purpose: z.enum(['cod_settlement', 'wallet_recharge']).optional(),
    note: z.string().max(300).optional(),
  }),
  franchisePay: z.object({ amount: amount.optional() }),
  franchiseVerify: z.object({
    razorpayOrderId: z.string().min(1).max(100),
    razorpayPaymentId: z.string().min(1).max(100),
    razorpaySignature: z.string().min(1).max(200),
  }),
  franchiseReceipt: z.object({
    amount,
    method: z.string().max(20),
    reference: z.string().max(60),
    note: z.string().max(300).optional(),
  }),
};

export function validateCashFlow(name, input) {
  const result = schemas[name].safeParse(input || {});
  if (!result.success) {
    const issue = result.error.errors[0];
    throw new ValidationError(issue.path?.length ? `${issue.path.join('.')}: ${issue.message}` : issue.message);
  }
  return result.data;
}
