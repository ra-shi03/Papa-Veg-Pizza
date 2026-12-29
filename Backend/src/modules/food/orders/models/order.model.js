import mongoose from 'mongoose';

const orderItemSchema = new mongoose.Schema(
    {
        itemId: { type: String, required: true, trim: true },
        name: { type: String, required: true, trim: true },
        variantId: { type: String, trim: true, default: '' },
        variantName: { type: String, trim: true, default: '' },
        variantPrice: { type: Number, min: 0, default: 0 },
        price: { type: Number, required: true, min: 0 },
        quantity: { type: Number, required: true, min: 1 },
        isVeg: { type: Boolean, default: true },
        image: { type: String, default: '' },
        notes: { type: String, default: '' },
        kind: { type: String, enum: ['product', 'addon', 'topping'], default: 'product' },
        size: { type: String, trim: true, default: '' },
        crust: { type: String, trim: true, default: '' },
        selectedAddons: {
            type: [{
                _id: false,
                id: { type: String, default: '' },
                name: { type: String, required: true, trim: true },
                type: { type: String, default: '' },
                price: { type: Number, default: 0, min: 0 }
            }],
            default: []
        },
        isLimitedOffer: { type: Boolean, default: false },
        // A combo is one line on the bill and several things to make. `components` is what is inside it, decided by the
        // server (from the combo the super admin made, or from the pizzas picked in the Combo Builder), never by the app:
        //   kitchen: true  -> a pizza / sandwich / taco the kitchen makes (one kitchen card each)
        //   kitchen: false -> a dip, crispies or a drink that is packed with the order
        comboType: { type: String, enum: ['', 'builder', 'meal'], default: '' },
        components: {
            type: [{
                _id: false,
                label: { type: String, trim: true, default: '' }, // the slot, e.g. "Drink"
                name: { type: String, required: true, trim: true },
                size: { type: String, trim: true, default: '' },
                crust: { type: String, trim: true, default: '' },
                quantity: { type: Number, min: 1, default: 1 }, // per one combo
                kitchen: { type: Boolean, default: false },
                productId: { type: String, trim: true, default: '' },
                slot: { type: String, trim: true, default: '' } // the combo item this was chosen for (to rebuild a reorder)
            }],
            default: []
        }
    },
    { _id: false }
);

const deliveryAddressSchema = new mongoose.Schema(
    {
        label: { type: String, enum: ['Home', 'Office', 'Other'], default: 'Home' },
        name: { type: String, default: '', trim: true },
        fullName: { type: String, default: '', trim: true },
        street: { type: String, required: true, trim: true },
        additionalDetails: { type: String, default: '', trim: true },
        city: { type: String, required: true, trim: true },
        state: { type: String, required: true, trim: true },
        zipCode: { type: String, default: '', trim: true },
        phone: { type: String, default: '', trim: true },
        // No default for `type`: an address without coordinates must not produce a half-built GeoJSON point.
        location: {
            type: { type: String, enum: ['Point'] },
            coordinates: { type: [Number], default: undefined }
        }
    },
    { _id: false }
);

const pricingSchema = new mongoose.Schema(
    {
        subtotal: { type: Number, required: true, min: 0 },
        tax: { type: Number, default: 0, min: 0 },
        packagingFee: { type: Number, default: 0, min: 0 },
        deliveryFee: { type: Number, default: 0, min: 0 },
        platformFee: { type: Number, default: 0, min: 0 },
        storeCommission: { type: Number, default: 0, min: 0 },
        // The super admin's commission as it was set when the order was placed (Fees & Charges): 'percent' of the
        // franchise revenue or a 'fixed' ₹ per order. Empty on older orders. revenue/services/orderSplit.js applies it.
        commissionType: { type: String, enum: ['', 'fixed', 'percent'], default: '' },
        commissionValue: { type: Number, default: 0, min: 0 },
        discount: { type: Number, default: 0, min: 0 },
        handlingFee: { type: Number, default: 0, min: 0 },
        // The coupon applied and the GST rate charged, as they were when the order was placed
        couponCode: { type: String, default: '', trim: true },
        gstRate: { type: Number, default: 0, min: 0 },
        // Cancellation policy as it was when the order was placed, so later fee changes do not touch it.
        cancellationFee: { type: Number, default: 0, min: 0 },
        cancellationFreeMinutes: { type: Number, default: 0, min: 0 },
        cancellationFeeCharged: { type: Number, default: 0, min: 0 },
        // Items the kitchen could not prepare come off the bill: the total the customer first saw, and the food value removed
        originalTotal: { type: Number, default: 0, min: 0 },
        rejectedItemsAmount: { type: Number, default: 0, min: 0 },
        total: { type: Number, required: true, min: 0 },
        currency: { type: String, default: 'INR' }
    },
    { _id: false }
);

const paymentSchema = new mongoose.Schema(
    {
        method: {
            type: String,
            enum: ['cash', 'razorpay', 'razorpay_qr', 'wallet'],
            required: true
        },
        status: {
            type: String,
            enum: [
                'cod_pending',
                'created',
                'authorized',
                'paid',
                'failed',
                'refunded',
                'pending_qr'
            ],
            default: 'cod_pending'
        },
        amountDue: { type: Number, min: 0 },
        razorpay: {
            orderId: { type: String },
            paymentId: { type: String },
            signature: { type: String }
        },
        qr: {
            qrId: { type: String },
            imageUrl: { type: String },
            paymentLinkId: { type: String },
            shortUrl: { type: String },
            status: { type: String },
            expiresAt: { type: Date }
        },
        // ✅ NEW: Added refund object to track refund status without breaking existing flow
        refund: {
            status: { 
                type: String, 
                enum: ['none', 'pending', 'processed', 'failed'], 
                default: 'none' 
            },
            destination: {
                type: String,
                enum: ['source', 'wallet'],
                default: 'source'
            },
            amount: { type: Number, default: 0 },
            refundId: { type: String, default: '' },
            processedAt: { type: Date }
        }
    },
    { _id: false }
);

const dispatchSchema = new mongoose.Schema(
    {
        modeAtCreation: { type: String, enum: ['auto'], default: 'auto' },
        status: {
            type: String,
            enum: ['unassigned', 'assigned', 'accepted', 'rejected', 'cancelled'],
            default: 'unassigned'
        },
        deliveryPartnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'FoodDeliveryPartner', default: null },
        // true when the store manager picked this rider: auto-dispatch must not take the order back (until the rider rejects it)
        manual: { type: Boolean, default: false },
        assignedAt: { type: Date },
        acceptedAt: { type: Date },
        /** List of partners who were offered this order (to avoid repeats and track timeouts) */
        offeredTo: [{
            partnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'FoodDeliveryPartner' },
            at: { type: Date, default: Date.now },
            action: { type: String, enum: ['offered', 'rejected', 'timeout'], default: 'offered' },
            allowOverLimit: { type: Boolean, default: false },
            requiredCashForOrder: { type: Number, default: 0 }
        }],
        dispatchingAt: { type: Date }
    },
    { _id: false }
);

const deliveryStateSchema = new mongoose.Schema(
    {
        currentPhase: {
            type: String,
            enum: [
                'en_route_to_pickup',
                'at_pickup',
                'en_route_to_delivery',
                'at_drop',
                'delivered',
                'completed'
            ],
            default: 'en_route_to_pickup'
        },
        status: { type: String, default: '' },
        reachedPickupAt: { type: Date, default: null },
        reachedDropAt: { type: Date, default: null },
        pickedUpAt: { type: Date, default: null },
        deliveredAt: { type: Date, default: null },
        // Photo of the bill / order at the store, taken by the rider before pickup; required to take the order out of the store
        billImageUrl: { type: String, default: '' },
        billImageAt: { type: Date, default: null },
        pickupConfirmedBy: { type: String, enum: ['', 'rider', 'store'], default: '' }
    },
    { _id: false }
);

const statusHistorySchema = new mongoose.Schema(
    {
        at: { type: Date, default: Date.now },
        byRole: { type: String, enum: ['USER', 'STORE', 'DELIVERY_PARTNER', 'ADMIN', 'SYSTEM', 'STORE_MANAGER', 'KITCHEN_SUPERVISOR', 'KITCHEN_STAFF'] },
        byId: { type: mongoose.Schema.Types.ObjectId },
        from: { type: String },
        to: { type: String },
        note: { type: String, default: '' }
    },
    { _id: false }
);

// Who holds a station. `staffId` is the staff record (kitchen staff have no login since 2026-11-26,
// docs/kitchen-staff-removal.md); `userId` is only set on orders from before that (or for a converted record).
const kitchenPersonSchema = new mongoose.Schema(
    {
        staffId: { type: mongoose.Schema.Types.ObjectId, ref: 'StoreManager' },
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        name: { type: String, default: '', trim: true },
        assignedAt: { type: Date, default: Date.now }
    },
    { _id: false }
);

/** Packaging station state of an order: ready_for_packaging -> packaging_started -> quality_checked -> sealed -> ready_for_pickup. */
const packagingSchema = new mongoose.Schema(
    {
        status: {
            type: String,
            enum: ['ready_for_packaging', 'packaging_started', 'quality_checked', 'sealed', 'ready_for_pickup'],
            default: 'ready_for_packaging'
        },
        staff: { type: kitchenPersonSchema, default: undefined },
        startedAt: { type: Date, default: null },
        checklist: {
            pizzaCountVerified: { type: Boolean, default: false },
            saucesIncluded: { type: Boolean, default: false },
            cutleryIncluded: { type: Boolean, default: false },
            billAttached: { type: Boolean, default: false },
            qualityVerified: { type: Boolean, default: false },
            packagingSealed: { type: Boolean, default: false },
            notes: { type: String, default: '', trim: true, maxlength: 1000 }
        },
        sealedAt: { type: Date, default: null },
        sealRemarks: { type: String, default: '', trim: true, maxlength: 500 }
    },
    { _id: false }
);

/** Kitchen workflow: store manager -> kitchen staff (per station). `supervisor` is kept on orders accepted before the
 *  kitchen supervisor role was removed; it is information only, never a permission. */
const kitchenSchema = new mongoose.Schema(
    {
        stage: {
            type: String,
            enum: ['pending', 'preparing', 'baking', 'packaging', 'ready'],
            default: 'pending'
        },
        supervisor: { type: kitchenPersonSchema, default: undefined },
        // The staff the store manager put on this order (no stations: just the people who worked it). Orders from before
        // this existed name their people in `staff` below, which is still read for them.
        crew: { type: [kitchenPersonSchema], default: [] },
        staff: {
            pizza_chef: { type: kitchenPersonSchema, default: undefined },
            baking_chef: { type: kitchenPersonSchema, default: undefined },
            packaging_staff: { type: kitchenPersonSchema, default: undefined }
        },
        priority: { type: String, enum: ['normal', 'urgent'], default: 'normal' },
        notes: { type: String, default: '', trim: true },
        // The kitchen team has acknowledged the order (Kitchen Queue: confirmed -> queued).
        queuedAt: { type: Date, default: null },
        // Why the order is running late, and how/when the lead closed that delay (Delayed Orders screen).
        delayReason: { type: String, default: '', trim: true },
        delayResolvedAt: { type: Date, default: null },
        delayResolution: { type: String, default: '', trim: true },
        packaging: { type: packagingSchema, default: undefined },
        isPaused: { type: Boolean, default: false },
        pauseReason: { type: String, default: '', trim: true },
        estimatedPrepMinutes: { type: Number, default: 0, min: 0 },
        acceptedAt: { type: Date, default: null },
        expectedReadyAt: { type: Date, default: null },
        readyAt: { type: Date, default: null },
        // When this order's ingredients were taken off the store's stock (store/services/stockUsage.service.js), once
        stockUsedAt: { type: Date, default: null }
    },
    { _id: false }
);

const orderEntityRatingSchema = new mongoose.Schema(
    {
        rating: { type: Number, min: 1, max: 5 },
        comment: { type: String, default: '', trim: true },
        ratedAt: { type: Date, default: Date.now }
    },
    { _id: false }
);

const orderRatingsSchema = new mongoose.Schema(
    {
        store: { type: orderEntityRatingSchema, default: undefined },
        deliveryPartner: { type: orderEntityRatingSchema, default: undefined },
        // The store manager's public reply to the customer's store rating (Reviews screen).
        storeReply: {
            type: new mongoose.Schema({
                text: { type: String, required: true, trim: true, maxlength: 1000 },
                repliedBy: { type: String, default: '', trim: true },
                repliedById: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
                repliedAt: { type: Date, default: Date.now }
            }, { _id: false }),
            default: undefined
        }
    },
    { _id: false }
);

const deliveryVerificationSchema = new mongoose.Schema(
    {
        dropOtp: {
            required: { type: Boolean, default: false },
            verified: { type: Boolean, default: false },
            // Tries spent on the customer's OTP (verify-drop-otp and complete). Five, then 429 until the store resets it.
            failedAttempts: { type: Number, default: 0, min: 0 }
        },
        /** Proof of delivery: photo the rider takes at the door (required to complete). */
        handoverPhotoUrl: { type: String, default: '' },
        handoverPhotoAt: { type: Date }
    },
    { _id: false }
);

const orderSchema = new mongoose.Schema(
    {
        order_id: {
            type: String,
            unique: true,
            sparse: true,
            index: true
        },
        /** Compatibility alias: satisfies rogue unique index 'orderId_1' found in legacy deployments. */
        orderId: {
            type: String,
            unique: true,
            sparse: true,
            index: true
        },
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            // The user model is registered as 'User' (FoodUser is only an import alias); a 'FoodUser'
            // ref made every populate('userId') on orders fail with "Schema hasn't been registered".
            ref: 'User',
            required: true
        },
        franchiseId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'FoodFranchise',
            required: true,
            index: true
        },
        storeId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'FoodStore',
            required: true,
            index: true
        },
        zoneId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'FoodZone',
            index: true
        },
        transactionId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'FoodTransaction',
            index: true
        },
        items: {
            type: [orderItemSchema],
            required: true,
            validate: (v) => Array.isArray(v) && v.length > 0
        },
        deliveryAddress: {
            type: deliveryAddressSchema,
            required: true
        },
        customerName: { type: String, default: '', trim: true },
        customerPhone: { type: String, default: '', trim: true },
        customerEmail: { type: String, default: '', trim: true, lowercase: true },
        pricing: {
            type: pricingSchema,
            required: false
        },
        /**
         * Denormalized payment snapshot for fast reads & legacy clients.
         * Authoritative audit trail: collection `food_order_payments` (FoodOrderPayment model).
         */
        payment: {
            type: paymentSchema,
            required: false
        },
        orderStatus: {
            type: String,
            enum: [
                'created',
                'confirmed',
                'preparing',
                'ready_for_pickup',
                'reached_pickup',
                'picked_up',
                'reached_drop',
                'delivered',
                'cancelled_by_user',
                'cancelled_by_store',
                'cancelled_by_admin'
            ],
            default: 'created'
        },
        // System Settings > Store Delay Alerts: when admins were alerted that the store had not accepted this order
        // (set once, so a slow order is reported only one time)
        storeDelayAlertAt: { type: Date, default: null },
        dispatch: {
            type: dispatchSchema,
            default: () => ({})
        },
        deliveryState: {
            type: deliveryStateSchema,
            default: () => ({})
        },
        statusHistory: {
            type: [statusHistorySchema],
            default: []
        },
        kitchen: {
            type: kitchenSchema,
            default: () => ({})
        },
        // The store's POS (Pet Pooja), when the store runs its orders there (modules/food/pos). Information only: the order
        // flow is the same with or without it.
        pos: {
            type: new mongoose.Schema({
                provider: { type: String, enum: ['petpooja'], default: 'petpooja' },
                status: { type: String, enum: ['pending', 'sent', 'failed', 'skipped', 'cancelled'], default: 'pending' },
                posOrderId: { type: String, default: '', trim: true },
                lastPosStatus: { type: String, default: '', trim: true },
                lastSyncAt: { type: Date, default: null },
                note: { type: String, default: '', trim: true, maxlength: 300 },
            }, { _id: false }),
            default: undefined,
        },
        ratings: {
            type: orderRatingsSchema,
            default: () => ({})
        },
        storeNote: { type: String, default: '', trim: true },
        // Why the store rejected / cancelled the order, and the message it wrote for the customer
        cancellation: {
            reason: { type: String, default: '', trim: true },
            message: { type: String, default: '', trim: true },
            at: { type: Date, default: null }
        },
        note: { type: String, default: '', trim: true },
        train: {
            // The PNR is not kept here: it is only part of the rider's delivery note (note)
            type: new mongoose.Schema({
                coach: { type: String, default: '' },
                seat: { type: String, default: '' },
                stationCode: { type: String, default: '' },
                stationName: { type: String, default: '' },
                trainNo: { type: String, default: '' },
            }, { _id: false }),
            default: undefined,
        },
        sendCutlery: { type: Boolean, default: true },
        // How the customer chose to order (Settings > order methods decides where each is offered)
        orderMethod: { type: String, default: 'delivery' },
        // Collected at the store (takeaway, in-car, dine-in, ...): no delivery fee, no rider, the store hands it over
        isPickup: { type: Boolean, default: false },
        deliveryFleet: { type: String, default: 'standard', trim: true },
        scheduledAt: { type: Date, default: null },
        riderEarning: { type: Number, default: 0, min: 0 },
        /**
         * Cash flow (client decision 2026-12-26, modules/food/cashflow): written once, when a rider completes a cash
         * delivery. The rider keeps their pay out of the cash (riderKept) and owes the super admin the rest (payable).
         * Orders delivered before this have no cashSettlement: the rider owed the whole bill and was paid separately.
         */
        cashSettlement: {
            type: new mongoose.Schema({
                version: { type: Number, default: 2 },
                collected: { type: Number, default: 0, min: 0 },
                riderKept: { type: Number, default: 0, min: 0 },
                payable: { type: Number, default: 0, min: 0 },
                recordedAt: { type: Date, default: null },
            }, { _id: false }),
            default: undefined,
        },
        /**
         * Cash flow at the counter (2026-12-28, modules/food/cashflow): written once, when the store hands a pickup order
         * to a customer who pays at the store. The store keeps the cash; the super admin's share of it is owed by the
         * franchise (revenue/services/orderSplit.js franchiseDue).
         */
        counterCash: {
            type: new mongoose.Schema({
                collected: { type: Number, default: 0, min: 0 },
                recordedAt: { type: Date, default: null },
                recordedById: { type: mongoose.Schema.Types.ObjectId, default: null },
            }, { _id: false }),
            default: undefined,
        },
        platformProfit: { type: Number, default: 0, min: 0 },
        /** Plain 4-digit OTP for handover; cleared after successful verify (never expose to partner in API responses). */
        deliveryOtp: { type: String, default: '', select: false },
        deliveryVerification: {
            type: deliveryVerificationSchema,
            default: () => ({})
        },
        /** Latest rider location for this specific order (GeoJSON Point) */
        lastRiderLocation: {
            type: { type: String, enum: ['Point'] },
            coordinates: { type: [Number] }
        }
    },
    {
        collection: 'food_orders',
        timestamps: true
    }
);

orderSchema.index({ 'deliveryAddress.location': '2dsphere' });
orderSchema.index({ lastRiderLocation: '2dsphere' });
orderSchema.index({ userId: 1, createdAt: -1 });
orderSchema.index({ storeId: 1, orderStatus: 1, createdAt: -1 });
// Dashboards: a store's or a franchise's orders over a date range (any status)
orderSchema.index({ storeId: 1, createdAt: -1 });
orderSchema.index({ franchiseId: 1, createdAt: -1 });
orderSchema.index({ franchiseId: 1, orderStatus: 1 });
// Store performance: a store's ratings over time
orderSchema.index({ storeId: 1, 'ratings.store.ratedAt': -1 }, { partialFilterExpression: { 'ratings.store.rating': { $exists: true } } });
orderSchema.index({ 'dispatch.deliveryPartnerId': 1, orderStatus: 1 });
orderSchema.index({ 'dispatch.status': 1, orderStatus: 1 });
orderSchema.index({ 'dispatch.status': 1, orderStatus: 1, updatedAt: -1 });
orderSchema.index({ 'dispatch.deliveryPartnerId': 1, 'dispatch.status': 1, updatedAt: -1 });
orderSchema.index({ 'payment.status': 1, createdAt: -1 });
orderSchema.index({ 'payment.method': 1, createdAt: -1 });

orderSchema.pre('save', async function (next) {
    if (!this.order_id) {
        const timestamp = Date.now().toString().slice(-4);
        const random = Math.floor(100 + Math.random() * 900);
        this.order_id = `FOD-${timestamp}${random}`;
    }
    // Synchronize camelCase alias to satisfy unique index 'orderId_1'
    if (this.order_id) {
        this.orderId = this.order_id;
    }
    next();
});

export const FoodOrder = mongoose.model('FoodOrder', orderSchema);

const settingsSchema = new mongoose.Schema(
    {
        key: { type: String, required: true, unique: true, trim: true },
        dispatchMode: { type: String, enum: ['auto'], default: 'auto' },
        updatedBy: {
            role: { type: String },
            adminId: { type: mongoose.Schema.Types.ObjectId },
            at: { type: Date }
        }
    },
    { collection: 'food_settings', timestamps: true }
);

export const FoodSettings = mongoose.model('FoodSettings', settingsSchema);
