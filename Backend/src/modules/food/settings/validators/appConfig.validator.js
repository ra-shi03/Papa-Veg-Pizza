import { z } from 'zod';
import { ValidationError } from '../../../../core/auth/errors.js';

const version = (label) => z.string({ invalid_type_error: `${label} must be text` }).trim()
  .regex(/^\d{1,4}(\.\d{1,4}){0,3}$/, `${label} must look like 2.4.1`);
const text = (label, max) => z.string({ invalid_type_error: `${label} must be text` }).trim()
  .max(max, `${label} is too long (max ${max} characters)`)
  .refine((v) => !/[<>]/.test(v), `${label} cannot contain HTML`);

export const FEATURE_LABELS = {
  paymentOptionEnabled: 'Online payments',
  walletEnabled: 'Wallet payments',
  couponEnabled: 'Coupons',
  reviewsEnabled: 'Customer reviews',
  pushNotificationsEnabled: 'Customer push notifications',
  scheduledOrdersEnabled: 'Scheduled orders',
  codEnabled: 'Cash on delivery',
};
export const FEATURE_KEYS = Object.keys(FEATURE_LABELS);

const schema = z.object({
  ...Object.fromEntries(FEATURE_KEYS.map((key) => [key, z.boolean({ invalid_type_error: `${FEATURE_LABELS[key]} must be on or off` })])),
  forceUpdate: z.boolean(),
  customerAppVersion: version('App version'),
  androidVersion: version('Android minimum version'),
  iosVersion: version('iOS minimum version'),
  releaseNotes: text('Release notes', 1000),
  updateMessage: text('Update message', 300).refine((v) => v.length >= 5, 'Write the message customers see when they must update'),
}).partial();

/** Only the fields above survive; anything else in the request is ignored. */
export function validateAppConfigDto(body) {
  const result = schema.safeParse(body && typeof body === 'object' ? body : {});
  if (!result.success) throw new ValidationError(result.error.issues?.[0]?.message || 'Invalid app configuration');
  return result.data;
}
