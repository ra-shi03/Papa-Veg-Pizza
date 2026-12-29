import { z } from 'zod';
import { ValidationError } from '../../../../core/auth/errors.js';

const schema = z.object({
    inStock: z.boolean({ required_error: 'inStock: send true (on) or false (out of stock)', invalid_type_error: 'inStock: send true (on) or false (out of stock)' }),
    back: z.enum(['2h', 'tomorrow', 'manual'], { errorMap: () => ({ message: 'Choose when it comes back: 2h, tomorrow or manual' }) }).default('manual'),
});

export function validateMenuStock(body) {
    const parsed = schema.safeParse(body || {});
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0].message);
    return parsed.data;
}
