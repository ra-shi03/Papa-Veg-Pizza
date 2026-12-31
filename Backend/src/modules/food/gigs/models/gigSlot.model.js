import mongoose from 'mongoose';

// A time slot riders can book, repeated on its days of the week. Times are India time ("HH:mm"); an end at or before the
// start is on the next day.
const schema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 60 },
  startTime: { type: String, required: true },
  endTime: { type: String, required: true },
  days: { type: [Number], default: [0, 1, 2, 3, 4, 5, 6] },            // 0 = Sunday
  capacity: { type: Number, required: true, min: 1, max: 1000 },       // riders per day
  franchiseId: { type: mongoose.Schema.Types.ObjectId, ref: 'FoodFranchise', default: null, index: true }, // null = every rider
  isActive: { type: Boolean, default: true },
  bookSeq: { type: Number, default: 0 },                               // written by every booking, so they run one at a time
  deletedAt: { type: Date, default: null },
}, { collection: 'food_rider_gig_slots', timestamps: true });

export const RiderGigSlot = mongoose.model('RiderGigSlot', schema);
