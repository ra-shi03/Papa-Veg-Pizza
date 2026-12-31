import mongoose from 'mongoose';

// One rider's booking of one slot on one date. The slot's times and the penalty terms are copied when the rider confirms,
// so later changes never alter what they agreed to.
export const GIG_STATUS = ['booked', 'completed', 'no_show', 'cancelled', 'released'];

const id = mongoose.Schema.Types.ObjectId;
const schema = new mongoose.Schema({
  riderId: { type: id, ref: 'FoodDeliveryPartner', required: true, index: true },
  slotId: { type: id, ref: 'RiderGigSlot', required: true },
  franchiseId: { type: id, ref: 'FoodFranchise', default: null },      // the rider's franchise when booking
  slotName: { type: String, default: '' },
  date: { type: String, required: true },                               // YYYY-MM-DD, India
  startsAt: { type: Date, required: true },
  endsAt: { type: Date, required: true },
  terms: {
    freeCancelHours: { type: Number, default: 0 },
    minOnlinePercent: { type: Number, default: 0 },
    noShowPenalty: { type: Number, default: 0 },
    lateCancelPenalty: { type: Number, default: 0 },
  },
  status: { type: String, enum: GIG_STATUS, default: 'booked' },
  onlineMinutes: { type: Number, default: null },                       // counted when the gig ends
  closedAt: { type: Date, default: null },
  cancelReason: { type: String, default: '' },                          // the rider's, or why it was released
  remindedAt: { type: Date, default: null },
  // what the rider owes for it: part of their delivery wallet (cashflow/services/cashLedger.service.js)
  penalty: {
    status: { type: String, enum: ['none', 'charged', 'waived'], default: 'none' },
    kind: { type: String, enum: ['no_show', 'late_cancel', null], default: null },
    amount: { type: Number, default: 0, min: 0 },
    chargedAt: { type: Date, default: null },
    waivedAt: { type: Date, default: null },
    waivedBy: { type: id, ref: 'User', default: null },
    waiveReason: { type: String, default: '' },
  },
}, { collection: 'food_rider_gig_bookings', timestamps: true });

schema.index({ riderId: 1, slotId: 1, date: 1 }, { unique: true, partialFilterExpression: { status: 'booked' } });
schema.index({ slotId: 1, date: 1, status: 1 });
schema.index({ status: 1, endsAt: 1 });
schema.index({ date: -1 });

export const RiderGigBooking = mongoose.model('RiderGigBooking', schema);
