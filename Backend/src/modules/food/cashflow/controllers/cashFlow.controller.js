import { sendResponse } from '../../../../utils/response.js';
import { validateCashFlow } from '../validators/cashFlow.validator.js';
import * as service from '../services/cashFlow.service.js';
import * as franchisePay from '../services/franchiseCashPayment.service.js';

// Cash flow pages: the role is checked on the route, the scope in the service from the token.
const view = (fn) => async (req, res, next) => {
  try {
    const q = validateCashFlow('query', req.query);
    return sendResponse(res, 200, 'Cash flow', await fn(req.user, q));
  } catch (err) {
    next(err);
  }
};

export const riderCashFlow = view((user) => service.riderCashFlow(user));
export const storeCashFlow = view(service.storeCashFlow);
export const franchiseCashFlow = view(service.franchiseCashFlow);
export const platformCashFlow = view(service.platformCashFlow);

const act = (schema, status, message, fn) => async (req, res, next) => {
  try {
    const body = validateCashFlow(schema, req.body);
    return sendResponse(res, status, message, await fn(req, body));
  } catch (err) {
    next(err);
  }
};

// a franchise paying the company (cash its stores took at the counter)
export const startFranchisePayment = act('franchisePay', 201, 'Payment started', (req, body) => franchisePay.startFranchisePayment(req.user, body));
export const verifyFranchisePayment = act('franchiseVerify', 200, 'Payment received', (req, body) => franchisePay.verifyFranchisePayment(req.user, body));
export const recordFranchiseReceipt = act('franchiseReceipt', 201, 'Payment recorded', (req, body) => franchisePay.recordFranchiseReceipt(req.user, req.params.franchiseId, body));

export const recordOfficeReceipt = async (req, res, next) => {
  try {
    const body = validateCashFlow('receipt', req.body);
    return sendResponse(res, 201, 'Payment recorded', await service.recordOfficeReceipt(req.user, req.params.riderId, body));
  } catch (err) {
    next(err);
  }
};
