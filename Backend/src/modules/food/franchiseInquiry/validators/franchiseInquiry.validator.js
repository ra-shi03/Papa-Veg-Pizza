import { z } from 'zod';
import { ValidationError } from '../../../../core/auth/errors.js';
import { FRANCHISE_INQUIRY_STATUSES } from '../models/franchiseInquiry.model.js';

const clean = (max) => z.string().trim().max(max);
const createSchema = z.object({
    name: clean(80).min(2, 'Please enter your name'),
    phone: z.string().trim().transform((v) => v.replace(/[\s()-]/g, '')).refine((v) => /^(\+?91)?[6-9]\d{9}$/.test(v), 'Enter a valid 10 digit mobile number'),
    email: clean(120).email('Enter a valid email address'),
    city: clean(80).min(2, 'Tell us the city you want the franchise in'),
    state: clean(80).optional().default(''),
    investmentRange: clean(60).optional().default(''),
    hasSpace: z.enum(['yes', 'no', 'looking', '']).optional().default(''),
    experience: clean(200).optional().default(''),
    message: clean(1500).optional().default(''),
});
const updateSchema = z.object({
    status: z.enum(FRANCHISE_INQUIRY_STATUSES).optional(),
    adminNotes: clean(2000).optional(),
});

const run = (schema, body) => {
    const r = schema.safeParse(body || {});
    if (!r.success) {
        const issue = r.error.errors?.[0];
        throw new ValidationError(issue?.message || 'Validation failed');
    }
    return r.data;
};
export const validateFranchiseInquiry = (body) => run(createSchema, body);
export const validateFranchiseInquiryUpdate = (body) => run(updateSchema, body);
