import express from 'express';
import { authMiddleware } from '../../../../core/auth/auth.middleware.js';
import { requireRoles } from '../../../../core/roles/role.middleware.js';
import * as c from '../controllers/gig.controller.js';

// Gig booking (docs/gig-booking.md), mounted in routes/index.js.

/** /v1/food/delivery/gigs : the delivery partner's own gigs. */
export const riderGigsRouter = express.Router();
riderGigsRouter.use(authMiddleware, requireRoles('DELIVERY_PARTNER'));
riderGigsRouter.get('/', c.listGigs);
riderGigsRouter.get('/mine', c.myGigs);
riderGigsRouter.post('/', c.bookGig);
riderGigsRouter.patch('/:id/cancel', c.cancelGig);

/** /v1/food/admin/gigs : super admin only (slots, rules, bookings, penalties). */
export const adminGigsRouter = express.Router();
adminGigsRouter.use(authMiddleware, requireRoles('SUPERADMIN'));
adminGigsRouter.get('/settings', c.getSettings);
adminGigsRouter.put('/settings', c.updateSettings);
adminGigsRouter.get('/slots', c.listSlots);
adminGigsRouter.post('/slots', c.createSlot);
adminGigsRouter.patch('/slots/:id', c.updateSlot);
adminGigsRouter.delete('/slots/:id', c.deleteSlot);
adminGigsRouter.get('/bookings', c.listBookings);
adminGigsRouter.patch('/bookings/:id/waive', c.waivePenalty);
adminGigsRouter.patch('/bookings/:id/release', c.releaseBooking);
