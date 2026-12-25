import mongoose from 'mongoose';

const deliveryFeeRangeSchema = new mongoose.Schema(
    {
        min: { type: Number, required: true, min: 0 },
        max: { type: Number, required: true, min: 0 },
        fee: { type: Number, required: true, min: 0 }
    },
    { _id: false }
);

// Delivery fee of one zone: base fee covers the first km, then perKmFee for every km after it.
const zoneDeliveryFeeSchema = new mongoose.Schema(
    {
        zoneId: { type: mongoose.Schema.Types.ObjectId, ref: 'FoodZone', required: true },
        zoneName: { type: String, trim: true },
        baseFee: { type: Number, required: true, min: 0 },
        perKmFee: { type: Number, required: true, min: 0 }
    },
    { _id: false }
);

const feeSettingsSchema = new mongoose.Schema(
    {
        // No defaults here; admin must explicitly configure values.
        deliveryFee: { type: Number, min: 0 },
        // Old order-value/distance slabs: kept so saved data is not lost, no longer used to price orders.
        deliveryFeeRanges: { type: [deliveryFeeRangeSchema], default: [] },
        // Delivery fee = deliveryFee (first km) + (distance - 1) x perKmFee. A zone row below replaces both numbers for that zone.
        perKmFee: { type: Number, min: 0 },
        zoneDeliveryFees: { type: [zoneDeliveryFeeSchema], default: [] },
        freeDeliveryUpTo: { type: Number, min: 0 },
        freeDeliveryThreshold: { type: Number, min: 0 },
        platformFee: { type: Number, min: 0 },
        packagingFee: { type: Number, min: 0 },
        gstRate: { type: Number, min: 0, max: 100 },
        // Flat handling charge added to every order (taxable).
        handlingFee: { type: Number, min: 0 },
        // Flat fee kept when a customer cancels a paid order after the free window; refund = total - fee.
        cancellationFee: { type: Number, min: 0 },
        // Minutes after placing an order during which cancelling is free.
        cancellationFreeMinutes: { type: Number, min: 0 },
        // Per-field switch: false hides that charge from the customer's cart and bill and it is not applied.
        // A key that is missing counts as on.
        feeToggles: { type: mongoose.Schema.Types.Mixed, default: {} },
        // How far (km) from a store a rider may be to get its order offers and appear in its rider lists.
        // Not set = the NEARBY_RADIUS_KM env value, else 10 km (store/services/nearby.js).
        riderSearchRadiusKm: { type: Number, min: 1, max: 200 },
        // Commission set by the super admin (fixed ₹ or %, see feeTypes). Stored only for now; not applied to any order yet.
        commissionFee: { type: Number, min: 0 },
        // Per-charge kind: 'fixed' (₹ amount, the default when missing) or 'percent' (% of the food total; the
        // cancellation fee is a % of the order total). Keys: FEE_TYPE_KEYS below.
        feeTypes: { type: mongoose.Schema.Types.Mixed, default: {} },
        isActive: { type: Boolean, default: true, index: true }
    },
    { collection: 'food_fee_settings', timestamps: true }
);

feeSettingsSchema.index({ isActive: 1, createdAt: -1 });

// Charges the super admin may set as a fixed amount or as a percentage.
export const FEE_TYPE_KEYS = ['handlingFee', 'platformFee', 'packagingFee', 'cancellationFee', 'commissionFee'];

export const FoodFeeSettings = mongoose.model('FoodFeeSettings', feeSettingsSchema);

