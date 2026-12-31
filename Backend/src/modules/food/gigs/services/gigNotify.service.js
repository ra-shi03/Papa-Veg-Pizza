import { notifyOwnersSafely } from '../../../../core/notifications/firebase.service.js';
import { createInboxNotifications } from '../../../../core/notifications/notification.service.js';
import { logger } from '../../../../utils/logger.js';

const LINK = '/food/delivery/gigs';
const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const time = (d) => new Date(d).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true });
const day = (d) => new Date(d).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' });
const label = (b) => `${b.slotName} (${day(b.startsAt)}, ${time(b.startsAt)} to ${time(b.endsAt)})`;

const TEXT = {
  reminder: (b) => ({ title: 'Your gig starts soon', body: `${label(b)}. Go online on time${b.terms.noShowPenalty > 0 ? ` to avoid a ${rupees(b.terms.noShowPenalty)} penalty` : ''}.` }),
  no_show: (b) => ({ title: 'You missed your gig', body: `${label(b)}: you were online ${Math.round(b.onlineMinutes || 0)} minutes.${b.penalty.status === 'charged' ? ` A penalty of ${rupees(b.penalty.amount)} was added to what you owe the company.` : ''}` }),
  late_cancel: (b) => ({ title: 'Late cancellation penalty', body: `${label(b)}: ${rupees(b.penalty.amount)} was added to what you owe the company.` }),
  waived: (b) => ({ title: 'Penalty removed', body: `${rupees(b.penalty.amount)} for ${label(b)} was waived.` }),
  released: (b) => ({ title: 'Gig cancelled, no penalty', body: `${label(b)}${b.cancelReason ? `: ${b.cancelReason}` : ''}` }),
};

/** Push and in-app notice to the rider. Never throws. */
export async function notifyGig(booking, event) {
  try {
    const { title, body } = TEXT[event](booking);
    const target = { ownerType: 'DELIVERY_PARTNER', ownerId: String(booking.riderId) };
    await notifyOwnersSafely([target], { title, body, data: { type: 'gig_update', event, bookingId: String(booking._id), link: LINK, targetUrl: LINK } });
    await createInboxNotifications({ notifications: [{ ...target, title, message: body, link: LINK, category: 'gig', metadata: { bookingId: String(booking._id), event } }] });
  } catch (err) {
    logger.warn(`Gig notification failed: ${err.message}`);
  }
}
