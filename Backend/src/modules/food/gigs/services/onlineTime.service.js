import mongoose from 'mongoose';
import { RiderOnlineSession } from '../models/riderOnlineSession.model.js';
import { logger } from '../../../../utils/logger.js';

// When riders are online, so a booked gig can be checked against it (docs/gig-booking.md).

const oid = (v) => new mongoose.Types.ObjectId(String(v));

/** Call wherever a rider's online state is saved. Repeating the same state changes nothing. Never throws. */
export async function recordOnlineState(riderId, online, at = new Date()) {
  try {
    const open = { riderId: oid(riderId), offAt: null };
    if (online) await RiderOnlineSession.updateOne(open, { $setOnInsert: { onAt: at } }, { upsert: true });
    else await RiderOnlineSession.updateOne(open, { $set: { offAt: at } });
  } catch (err) {
    if (err?.code === 11000) return;   // two "online" calls at once: the row is there
    logger.error(`Rider online time not saved (${riderId}): ${err.message}`);
  }
}

/** Minutes the rider was online between two times. */
export async function onlineMinutes(riderId, from, to) {
  const rows = await RiderOnlineSession.find({
    riderId: oid(riderId), onAt: { $lt: to }, $or: [{ offAt: null }, { offAt: { $gt: from } }],
  }).select('onAt offAt').lean();
  const ms = rows.reduce((n, r) => {
    const start = Math.max(r.onAt.getTime(), from.getTime());
    const end = Math.min(r.offAt ? r.offAt.getTime() : to.getTime(), to.getTime());
    return n + Math.max(0, end - start);
  }, 0);
  return ms / 60000;
}
