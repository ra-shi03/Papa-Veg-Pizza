import mongoose from 'mongoose';

// Super admin > App Configuration. Every switch here is read by the server (order placement, ratings, customer push) or by
// the apps; versions are checked by appVersionGate.js. Things that already have their own setting are not repeated here:
// pickup / takeaway (Order Methods), maintenance (the header switch), loyalty (Rewards Program), referrals (Referral Settings).
const appConfigSchema = new mongoose.Schema(
  {
    // ── App Versions (the mobile apps send x-app-platform / x-app-version) ──
    customerAppVersion: { type: String, default: '1.0.0', trim: true },
    androidVersion: { type: String, default: '1.0.0', trim: true },   // the oldest Android build still allowed
    iosVersion: { type: String, default: '1.0.0', trim: true },       // the oldest iOS build still allowed
    forceUpdate: { type: Boolean, default: false },                   // refuse builds older than the two above
    releaseNotes: { type: String, default: '' },
    updateMessage: { type: String, default: 'A new version of the app is available. Please update to continue ordering.' },

    // ── Customer features ──
    paymentOptionEnabled: { type: Boolean, default: true },   // online payment; off = cash on delivery only
    walletEnabled: { type: Boolean, default: true },
    couponEnabled: { type: Boolean, default: true },
    reviewsEnabled: { type: Boolean, default: true },         // customers can rate delivered orders
    pushNotificationsEnabled: { type: Boolean, default: true }, // push messages to customers

    // ── Order features ──
    scheduledOrdersEnabled: { type: Boolean, default: true },
    codEnabled: { type: Boolean, default: true },

    // ── Audit ──
    updatedBy: { type: String, default: '' },
    versionHistory: [
      {
        _id: false,
        version: { type: String, default: '' },
        notes: { type: String, default: '' },
        user: { type: String, default: '' },
        date: { type: Date, default: Date.now }
      }
    ]
  },
  {
    collection: 'food_app_configurations',
    timestamps: true
  }
);

export const FoodAppConfig = mongoose.model('FoodAppConfig', appConfigSchema);
