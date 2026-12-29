import { sendResponse } from '../../../../utils/response.js';
import * as ops from '../services/kitchenOps.service.js';

const wrap = (message, fn, status = 200) => async (req, res, next) => {
  try {
    return sendResponse(res, status, message, await fn(req));
  } catch (err) {
    next(err);
  }
};

// Kitchen queue
export const queue = wrap('Kitchen queue fetched', (req) => ops.kitchenQueue(req.user, req.query));
export const queueOrder = wrap('Order queued', (req) => ops.queueOrder(req.user, req.params.orderId));
export const rejectItems = wrap('Items rejected', (req) => ops.rejectItems(req.user, req.body));

// Delayed orders
export const delayedOrders = wrap('Delayed orders fetched', (req) => ops.delayedOrders(req.user, req.query));
export const escalateOrder = wrap('Escalation created', (req) => ops.escalateOrder(req.user, req.params.orderId, req.body), 201);
export const reassignOrder = wrap('Staff reassigned', (req) => ops.reassignOrderStaff(req.user, req.params.orderId, req.body));
export const notifyCustomer = wrap('Customer notified', (req) => ops.notifyCustomer(req.user, req.params.orderId, req.body));
export const resolveDelay = wrap('Delay resolved', (req) => ops.resolveDelay(req.user, req.params.orderId, req.body));

// My Tasks
export const requestIngredient = wrap('Ingredient request submitted.', (req) => ops.requestIngredient(req.user, req.body), 201);
export const listIngredientRequests = wrap('Ingredient requests fetched', (req) => ops.listIngredientRequests(req.user));
export const submitQualityCheck = wrap('Quality check approved and submitted.', (req) => ops.submitQualityCheck(req.user, req.body), 201);
export const listQualityChecks = wrap('Quality checks fetched', (req) => ops.listQualityChecks(req.user));
