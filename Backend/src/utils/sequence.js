import mongoose from 'mongoose';

/**
 * Named counters that only go up (collection food_counters, one document per name). nextSequence is a single atomic
 * $inc, so two requests at the same moment never get the same number.
 */
const counterSchema = new mongoose.Schema(
    { _id: { type: String }, seq: { type: Number, default: 0 } },
    { collection: 'food_counters', versionKey: false }
);

export const Counter = mongoose.models.FoodCounter || mongoose.model('FoodCounter', counterSchema);

export async function nextSequence(name) {
    const doc = await Counter.findOneAndUpdate({ _id: String(name) }, { $inc: { seq: 1 } }, { new: true, upsert: true }).lean();
    return doc.seq;
}
