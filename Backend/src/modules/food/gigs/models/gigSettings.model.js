import mongoose from 'mongoose';

// The gig booking rules, one document for the platform (super admin > Delivery App > Gig Booking).
const schema = new mongoose.Schema({
  key: { type: String, default: 'default', unique: true, immutable: true },
  enabled: { type: Boolean, default: true },
  requireGigToGoOnline: { type: Boolean, default: false },
  bookingDaysAhead: { type: Number, default: 7, min: 1, max: 30 },     // today included
  freeCancelHours: { type: Number, default: 4, min: 0, max: 72 },
  minOnlinePercent: { type: Number, default: 60, min: 1, max: 100 },
  noShowPenalty: { type: Number, default: 50, min: 0, max: 5000 },
  lateCancelPenalty: { type: Number, default: 25, min: 0, max: 5000 },
}, { collection: 'food_rider_gig_settings', timestamps: true });

export const RiderGigSettings = mongoose.model('RiderGigSettings', schema);
