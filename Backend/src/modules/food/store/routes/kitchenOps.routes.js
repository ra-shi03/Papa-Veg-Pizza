import express from 'express';
import { authMiddleware } from '../../../../core/auth/auth.middleware.js';
import { requireOnDuty } from '../../../../middleware/requireOnDuty.js';
import { requireRoles } from '../../../../core/roles/role.middleware.js';
import * as c from '../controllers/kitchenOps.controller.js';

// Kitchen Operations screens (queue, delayed orders) and the Kitchen Tasks ingredient request + quality check.
// Mounted at /v1/food/store/kitchen. Every handler scopes by the token's storeId. There are no stations: staff are put on
// the order itself (PATCH /v1/food/store/orders/:id/assign-staff).
const router = express.Router();

router.use(authMiddleware);
router.use(requireRoles('STORE_MANAGER'));   // kitchen staff have no login: the store manager runs the kitchen
router.use(requireOnDuty);   // kitchen roles: attendance first, then work (reads stay open)

// Kitchen queue
router.get('/queue', c.queue);
router.post('/orders/item-reject', c.rejectItems);
router.put('/orders/:orderId/accept', c.queueOrder);                 // confirmed -> queued

// Delayed orders
router.get('/delayed-orders', c.delayedOrders);
router.post('/orders/:orderId/escalate', c.escalateOrder);
router.put('/orders/:orderId/reassign', c.reassignOrder);
router.post('/orders/:orderId/notify-customer', c.notifyCustomer);
router.put('/orders/:orderId/resolve-delay', c.resolveDelay);

// My Tasks modals
router.post('/inventory-requests', c.requestIngredient);
router.get('/inventory-requests', c.listIngredientRequests);
router.post('/quality-checks', c.submitQualityCheck);
router.get('/quality-checks', c.listQualityChecks);

export default router;
