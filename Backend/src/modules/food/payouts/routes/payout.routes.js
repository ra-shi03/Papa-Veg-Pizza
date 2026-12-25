import express from 'express';
import { requireOnDuty } from '../../../../middleware/requireOnDuty.js';
import { authMiddleware } from '../../../../core/auth/auth.middleware.js';
import { requireRoles } from '../../../../core/roles/role.middleware.js';
import * as c from '../controllers/payout.controller.js';

// Payouts (see models/payout.model.js). One router per panel, each mounted on its own path in routes/index.js;
// the role is checked here and the scope (own store / franchise / rider) in the service, from the token only.

/** /v1/food/delivery/payouts : the rider's balance per store, requests, "not received". */
export const riderPayoutsRouter = express.Router();
riderPayoutsRouter.use(authMiddleware, requireRoles('DELIVERY_PARTNER'));
riderPayoutsRouter.get('/', c.riderDesk);
riderPayoutsRouter.post('/', c.riderRequest);
riderPayoutsRouter.post('/:id/not-received', c.notReceived);

/**
 * /v1/food/store/payouts : store manager. Their own salary (My salary) and their kitchen staff's salaries, with
 * attendance; the franchise admin pays both (online payment flow, 2026-12-25). The manager pays nobody: the old store
 * payout, store account, recorded salary and pay / reject steps answer 410.
 */
export const storePayoutsRouter = express.Router();
storePayoutsRouter.use(authMiddleware, requireRoles('STORE_MANAGER'), requireOnDuty);
storePayoutsRouter.get('/', c.storeDesk);
storePayoutsRouter.get('/staff', c.storeStaff);
storePayoutsRouter.put('/my-account', c.myAccount);
storePayoutsRouter.post('/my-salary/request', c.mySalaryRequest);
storePayoutsRouter.post('/staff/:staffId/request', c.staffSalaryRequest);
storePayoutsRouter.put('/staff/:staffId/account', c.staffAccount);   // kitchen staff have no login: the manager keeps their bank / UPI details
storePayoutsRouter.post('/:id/not-received', c.notReceived);         // the manager's own salary
storePayoutsRouter.post('/request', c.storeRequest);                 // 410
storePayoutsRouter.put('/account', c.storeAccount);                  // 410
storePayoutsRouter.post('/salaries', c.recordSalary);                // 410
storePayoutsRouter.post('/:id/pay', c.pay);                          // 410
storePayoutsRouter.post('/:id/reject', c.reject);                    // 410

/**
 * /v1/food/store/my-salary : retired (410). Kitchen staff have no login since 2026-11-26 (docs/kitchen-staff-removal.md):
 * the store manager records their salary and keeps their payout details (/v1/food/store/payouts).
 */
export const mySalaryRouter = express.Router();
mySalaryRouter.use((req, res) => res.status(410).json({
  success: false,
  error: 'Kitchen staff no longer sign in. The store manager records salaries and payout details.',
  message: 'Kitchen staff no longer sign in. The store manager records salaries and payout details.',
}));

/**
 * /v1/food/franchise/payouts : franchise admin (the service refuses the super admin here). Asks the super admin for its
 * revenue after commission; pays its stores' riders, store managers and kitchen staff (salaries with attendance).
 */
export const franchisePayoutsRouter = express.Router();
franchisePayoutsRouter.use(authMiddleware, requireRoles('FRANCHISE_ADMIN'));
franchisePayoutsRouter.get('/', c.franchiseDesk);
franchisePayoutsRouter.get('/salaries', c.franchiseSalaries);
franchisePayoutsRouter.post('/salaries', c.franchiseRecordSalary);
franchisePayoutsRouter.post('/request', c.franchiseRequest);
franchisePayoutsRouter.put('/account', c.franchiseAccount);
franchisePayoutsRouter.post('/:id/pay', c.pay);
franchisePayoutsRouter.post('/:id/reject', c.reject);
franchisePayoutsRouter.post('/:id/not-received', c.notReceived);
franchisePayoutsRouter.post('/:id/resolve-dispute', c.resolveDispute);

/** /v1/food/admin/payouts : super admin. */
export const platformPayoutsRouter = express.Router();
platformPayoutsRouter.use(authMiddleware, requireRoles('SUPERADMIN'));
platformPayoutsRouter.get('/', c.platformDesk);
platformPayoutsRouter.post('/:id/pay', c.pay);
platformPayoutsRouter.post('/:id/reject', c.reject);
platformPayoutsRouter.post('/:id/resolve-dispute', c.resolveDispute);
