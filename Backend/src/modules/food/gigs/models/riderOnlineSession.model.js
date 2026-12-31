import mongoose from 'mongoose';

// Each time a rider is online: from onAt to offAt (null = online now). At most one open row per rider.
const schema = new mongoose.Schema({
  riderId: { type: mongoose.Schema.Types.ObjectId, ref: 'FoodDeliveryPartner', required: true },
  onAt: { type: Date, required: true },
  offAt: { type: Date, default: null },
}, { collection: 'food_rider_online_sessions', timestamps: true });

schema.index({ riderId: 1 }, { unique: true, partialFilterExpression: { offAt: null }, name: 'one_open_per_rider' });
schema.index({ riderId: 1, onAt: 1 });

export const RiderOnlineSession = mongoose.model('RiderOnlineSession', schema);
