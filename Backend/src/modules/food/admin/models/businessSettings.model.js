import mongoose from 'mongoose';

const businessSettingsSchema = new mongoose.Schema(
    {
        // Empty until the super admin fills them in: an empty contact is hidden in the apps
        companyName: { type: String, default: '', trim: true },
        email: { type: String, default: '', trim: true },
        website: { type: String, default: '', trim: true },
        phone: {
            countryCode: { type: String, default: '+91' },
            number: { type: String, default: '' }
        },
        address: { type: String, default: '' },
        state: { type: String, default: '' },
        pincode: { type: String, default: '' },
        region: { type: String, default: 'India' },
        logo: {
            url: { type: String, default: '' },
            publicId: { type: String, default: '' }
        },
        favicon: {
            url: { type: String, default: '' },
            publicId: { type: String, default: '' }
        },
        supportEmail: { type: String, default: '', trim: true },
        supportPhone: { type: String, default: '', trim: true },
        supportHours: { type: String, default: '', trim: true },
        cateringPhone: { type: String, default: '', trim: true },
        cateringEmail: { type: String, default: '', trim: true },
        whatsappNumber: { type: String, default: '', trim: true },
        gstin: { type: String, default: '', trim: true },
        faqContactText: { type: String, default: '', trim: true },
        // Train delivery: which store serves each station (never public). No store here means no train delivery.
        trainDelivery: {
            // Stores for stations not listed: every store, or the chosen ones (the first that can take the order gets it).
            // defaultStoreId is the first chosen one; records saved before several could be chosen only have that.
            defaultAllStores: { type: Boolean, default: false },
            defaultStoreIds: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'FoodStore' }], default: [] },
            defaultStoreId: { type: mongoose.Schema.Types.ObjectId, ref: 'FoodStore', default: null },
            stations: {
                type: [{
                    _id: false,
                    name: { type: String, required: true, trim: true },
                    code: { type: String, required: true, trim: true, uppercase: true },
                    storeId: { type: mongoose.Schema.Types.ObjectId, ref: 'FoodStore', required: true },
                }],
                default: [],
            },
        },
        // Super admin > Settings tabs. Enforced by the server: minimumOrderAmount and maxDeliveryRadiusKm (order
        // placement), refundWindowHours (customer refund requests); the invoice fields are printed on invoices; the first six are how the
        // admin panels show money, dates and language (Frontend utils/panelLocale.jsx). 0 = no limit / server default.
        platform: {
            currency: { type: String, default: 'INR' },
            currencySymbol: { type: String, default: '₹' },
            language: { type: String, default: 'English (IN)' },
            timezone: { type: String, default: 'Asia/Kolkata' },
            dateFormat: { type: String, default: 'DD/MM/YYYY' },
            numberFormat: { type: String, default: 'IN' },
            minimumOrderAmount: { type: Number, default: 0, min: 0 },
            maxDeliveryRadiusKm: { type: Number, default: 0, min: 0 },
            refundWindowHours: { type: Number, default: 0, min: 0 },
            invoicePrefix: { type: String, default: 'PVP-', trim: true },
            invoiceNumberFormat: { type: String, default: 'YEAR-SEQ' },
            invoiceFooter: { type: String, default: 'Thank you for choosing Papa Veg Pizza! Visit again.', trim: true },
            invoiceTerms: { type: String, default: '', trim: true },
        },
        updatedByName: { type: String, default: '' },
        // Theme / branding colors set by Superadmin — applied across all panels
        primaryColor: { type: String, default: '#a43c12' },
        secondaryColor: { type: String, default: '#ff7f50' },
        themeMode: { type: String, enum: ['light', 'dark'], default: 'light' },
        // Super admin header switch: while on, customers cannot place orders (the apps stay open to browse)
        maintenanceMode: { type: Boolean, default: false },
        // System Settings > Toggle Management (enforced on the server: order placement and sign-ups). 'Online payment
        // only' is not stored here: it is App Configuration's codEnabled (the cart and order placement already use it).
        maxCodAmount: { type: Number, default: 0, min: 0 }, // 0 = no limit on cash-on-delivery orders
        customerRegistration: { type: Boolean, default: true },
        storeRegistration: { type: Boolean, default: true },
        deliveryRegistration: { type: Boolean, default: true },
        // Food licence number, shown with the business details
        fssai: { type: String, default: '', trim: true },
        // System Settings > Theme Settings: per app overrides of the brand colours, font and logo (empty = use the
        // brand colours above)
        appThemes: {
            type: Map,
            of: new mongoose.Schema(
                {
                    primaryColor: { type: String, default: '' },
                    secondaryColor: { type: String, default: '' },
                    fontFamily: { type: String, default: '' },
                    logoUrl: { type: String, default: '' },
                },
                { _id: false }
            ),
            default: undefined,
        }
    },
    { timestamps: true }
);

export const FoodBusinessSettings = mongoose.model('FoodBusinessSettings', businessSettingsSchema);
