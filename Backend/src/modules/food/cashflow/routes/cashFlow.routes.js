import express from 'express';
import { authMiddleware } from '../../../../core/auth/auth.middleware.js';
import { requireRoles } from '../../../../core/roles/role.middleware.js';
import * as c from '../controllers/cashFlow.controller.js';

// Cash flow (modules/food/cashflow, client decision 2026-12-26). One router per panel, each mounted in routes/index.js.

/** /v1/food/delivery/cash-flow : the rider's wallet, dues, cash orders and payments. */
export const riderCashFlowRouter = express.Router();
riderCashFlowRouter.get('/', authMiddleware, requireRoles('DELIVERY_PARTNER'), c.riderCashFlow);

/** /v1/food/store/cash-flow : the store manager's own store. Read only, so no clock-in needed. */
export const storeCashFlowRouter = express.Router();
storeCashFlowRouter.get('/', authMiddleware, requireRoles('STORE_MANAGER'), c.storeCashFlow);

/** /v1/food/franchise/cash-flow : the franchise admin's stores. */
export const franchiseCashFlowRouter = express.Router();
franchiseCashFlowRouter.use(authMiddleware, requireRoles('FRANCHISE_ADMIN'));
franchiseCashFlowRouter.get('/', c.franchiseCashFlow);
// Pay to company: what the franchise owes after its stores kept counter cash (Razorpay on the super admin's keys)
franchiseCashFlowRouter.post('/pay', c.startFranchisePayment);
franchiseCashFlowRouter.post('/pay/verify', c.verifyFranchisePayment);

/** /v1/food/admin/cash-flow : super admin; records money riders and franchises pay at the office. */
export const platformCashFlowRouter = express.Router();
platformCashFlowRouter.use(authMiddleware, requireRoles('SUPERADMIN'));
platformCashFlowRouter.get('/', c.platformCashFlow);
platformCashFlowRouter.post('/riders/:riderId/receipts', c.recordOfficeReceipt);
platformCashFlowRouter.post('/franchises/:franchiseId/receipts', c.recordFranchiseReceipt);
