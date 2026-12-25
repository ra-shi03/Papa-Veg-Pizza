import { z } from 'zod';
import { ValidationError } from '../../../../core/auth/errors.js';
import { FEE_TYPE_KEYS } from '../models/feeSettings.model.js';

const rangeSchema = z.object({
    min: z.number().min(0),
    max: z.number().min(0),
    fee: z.number().min(0)
});

const zoneFeeSchema = z.object({
    zoneId: z.string().regex(/^[a-f\d]{24}$/i, 'Choose a valid zone'),
    baseFee: z.number({ invalid_type_error: 'Zone base fee must be a number' }).min(0, 'Zone base fee cannot be negative'),
    perKmFee: z.number({ invalid_type_error: 'Zone per km fee must be a number' }).min(0, 'Zone per km fee cannot be negative')
});

const feeSettingsUpsertSchema = z.object({
    deliveryFee: z.number().min(0).nullable().optional(),
    deliveryFeeRanges: z.array(rangeSchema).optional(),
    perKmFee: z.number().min(0, 'Per km fee cannot be negative').nullable().optional(),
    zoneDeliveryFees: z.array(zoneFeeSchema).optional(),
    freeDeliveryUpTo: z.number().min(0).nullable().optional(),
    freeDeliveryThreshold: z.number().min(0).nullable().optional(),
    platformFee: z.number().min(0).nullable().optional(),
    packagingFee: z.number().min(0).nullable().optional(),
    gstRate: z.number().min(0).max(100).nullable().optional(),
    handlingFee: z.number().min(0).nullable().optional(),
    cancellationFee: z.number().min(0).nullable().optional(),
    cancellationFreeMinutes: z.number().min(0).nullable().optional(),
    riderSearchRadiusKm: z.number({ invalid_type_error: 'Rider search radius must be a number of km' })
        .min(1, 'Rider search radius must be at least 1 km').max(200, 'Rider search radius can be at most 200 km').nullable().optional(),
    commissionFee: z.number({ invalid_type_error: 'Commission must be a number' }).min(0, 'Commission cannot be negative').nullable().optional(),
    feeTypes: z.object(Object.fromEntries(FEE_TYPE_KEYS.map((k) => [k, z.enum(['fixed', 'percent']).optional()])))
        .strict('Unknown charge in fee types').optional(),
    feeToggles: z.record(z.boolean()).optional(),
    isActive: z.boolean().optional()
});

export const validateFeeSettingsUpsertDto = (body) => {
    const normalized = {
        deliveryFee:
            body?.deliveryFee === null
                ? null
                : body?.deliveryFee !== undefined
                    ? Number(body.deliveryFee)
                    : undefined,
        deliveryFeeRanges: Array.isArray(body?.deliveryFeeRanges)
            ? body.deliveryFeeRanges.map((r) => ({
                min: Number(r?.min),
                max: Number(r?.max),
                fee: Number(r?.fee)
            }))
            : undefined,
        perKmFee: body?.perKmFee === null ? null : body?.perKmFee !== undefined ? Number(body.perKmFee) : undefined,
        zoneDeliveryFees: Array.isArray(body?.zoneDeliveryFees)
            ? body.zoneDeliveryFees.map((z) => ({
                zoneId: String(z?.zoneId || ''),
                baseFee: Number(z?.baseFee),
                perKmFee: Number(z?.perKmFee)
            }))
            : undefined,
        freeDeliveryUpTo:
            body?.freeDeliveryUpTo === null
                ? null
                : body?.freeDeliveryUpTo !== undefined
                    ? Number(body.freeDeliveryUpTo)
                    : undefined,
        freeDeliveryThreshold:
            body?.freeDeliveryThreshold === null
                ? null
                : body?.freeDeliveryThreshold !== undefined
                    ? Number(body.freeDeliveryThreshold)
                    : undefined,
        platformFee:
            body?.platformFee === null ? null : body?.platformFee !== undefined ? Number(body.platformFee) : undefined,
        packagingFee:
            body?.packagingFee === null ? null : body?.packagingFee !== undefined ? Number(body.packagingFee) : undefined,
        gstRate:
            body?.gstRate === null ? null : body?.gstRate !== undefined ? Number(body.gstRate) : undefined,
        feeTypes: body?.feeTypes && typeof body.feeTypes === 'object' ? body.feeTypes : undefined,
        feeToggles: body?.feeToggles && typeof body.feeToggles === 'object'
            ? Object.fromEntries(Object.entries(body.feeToggles).map(([k, v]) => [k, Boolean(v)]))
            : undefined,
        isActive: body?.isActive !== undefined ? Boolean(body.isActive) : undefined
    };
    for (const key of ['handlingFee', 'cancellationFee', 'cancellationFreeMinutes', 'riderSearchRadiusKm', 'commissionFee']) {
        normalized[key] = body?.[key] === null ? null : body?.[key] !== undefined ? Number(body[key]) : undefined;
    }

    const result = feeSettingsUpsertSchema.safeParse(normalized);
    if (!result.success) {
        throw new ValidationError(result.error.errors[0].message);
    }

    // A charge set as a percentage cannot be more than 100%.
    const LABELS = { handlingFee: 'Handling charge', platformFee: 'Platform fee', packagingFee: 'Packaging fee', cancellationFee: 'Cancellation fee', commissionFee: 'Commission' };
    for (const k of FEE_TYPE_KEYS) {
        if (result.data.feeTypes?.[k] === 'percent' && Number(result.data[k]) > 100) {
            throw new ValidationError(`${LABELS[k]} can be at most 100%`);
        }
    }

    const zoneFees = result.data.zoneDeliveryFees;
    if (zoneFees && new Set(zoneFees.map((z) => z.zoneId)).size !== zoneFees.length) {
        throw new ValidationError('A zone can have only one delivery fee');
    }

    // Validate ranges: min < max, non-overlapping after sorting
    const ranges = Array.isArray(result.data.deliveryFeeRanges) ? result.data.deliveryFeeRanges : undefined;
    if (ranges) {
        const sorted = [...ranges].sort((a, b) => a.min - b.min);
        for (const r of sorted) {
            if (r.min >= r.max) {
                throw new ValidationError('Each range must have min less than max');
            }
        }
        for (let i = 1; i < sorted.length; i++) {
            const prev = sorted[i - 1];
            const cur = sorted[i];
            if (cur.min < prev.max) {
                throw new ValidationError('Delivery fee ranges must not overlap');
            }
        }
        result.data.deliveryFeeRanges = sorted;
    }

    return result.data;
};

