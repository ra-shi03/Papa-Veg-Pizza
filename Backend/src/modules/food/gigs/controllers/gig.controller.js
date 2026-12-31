import { sendResponse } from '../../../../utils/response.js';
import { validateGig } from '../validators/gig.validator.js';
import * as service from '../services/gig.service.js';

const run = (message, fn, status = 200) => async (req, res, next) => {
  try {
    return sendResponse(res, status, message, await fn(req));
  } catch (err) {
    next(err);
  }
};
const query = (name, req) => validateGig(name, Object.fromEntries(Object.entries(req.query).filter(([, v]) => v !== '')));

// rider: always the signed-in one
export const listGigs = run('Gigs', (req) => service.listGigs(req.user, query('dayQuery', req)));
export const myGigs = run('My gigs', (req) => service.myGigs(req.user));
export const bookGig = run('Gig booked', (req) => service.bookGig(req.user, validateGig('book', req.body)), 201);
export const cancelGig = run('Gig cancelled', (req) => service.cancelGig(req.user, req.params.id, validateGig('cancel', req.body)));

// super admin
export const getSettings = run('Gig rules', () => service.getSettings());
export const updateSettings = run('Gig rules saved', (req) => service.updateSettings(validateGig('settings', req.body)));
export const listSlots = run('Gig slots', () => service.listSlots());
export const createSlot = run('Slot added', (req) => service.createSlot(validateGig('slotCreate', req.body)), 201);
export const updateSlot = run('Slot saved', (req) => service.updateSlot(req.params.id, validateGig('slotUpdate', req.body)));
export const deleteSlot = run('Slot removed', (req) => service.deleteSlot(req.params.id));
export const listBookings = run('Gig bookings', (req) => service.listBookings(query('bookingsQuery', req)));
export const waivePenalty = run('Penalty waived', (req) => service.waivePenalty(req.user, req.params.id, validateGig('reason', req.body).reason));
export const releaseBooking = run('Rider released', (req) => service.releaseBooking(req.params.id, validateGig('reason', req.body).reason));
