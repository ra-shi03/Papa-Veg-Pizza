import { sendResponse } from '../../../../utils/response.js';
import * as service from '../services/storeDelayAlert.service.js';

// System Settings > Store Delay Alerts: /food/admin/store-delay-alerts (super admin)

export async function getSettings(req, res, next) {
  try { return sendResponse(res, 200, 'Store delay alert settings fetched', await service.getStoreDelayAlertSettings()); }
  catch (error) { next(error); }
}

export async function updateSettings(req, res, next) {
  try {
    const delayMinutes = Number(req.body?.delayMinutes);
    if (typeof req.body?.enabled !== 'boolean') return res.status(400).json({ success: false, message: 'enabled must be a boolean' });
    if (!Number.isInteger(delayMinutes) || delayMinutes < 1 || delayMinutes > 60) return res.status(400).json({ success: false, message: 'Delay must be between 1 and 60 minutes' });
    const data = await service.updateStoreDelayAlertSettings({ ...req.body, delayMinutes });
    return sendResponse(res, 200, 'Store delay alert settings updated', data);
  } catch (error) { next(error); }
}

export async function registerDevice(req, res, next) {
  try { return sendResponse(res, 200, 'Device registered', await service.registerStoreDelayAlertDevice(req.user?.userId, req.body)); }
  catch (error) { next(error); }
}

export async function removeDevice(req, res, next) {
  try { return sendResponse(res, 200, 'Device removed', await service.removeStoreDelayAlertDevice(req.params.deviceId)); }
  catch (error) { next(error); }
}

export async function testDevice(req, res, next) {
  try { return sendResponse(res, 200, 'Test notification sent', await service.testStoreDelayAlertDevice(req.params.deviceId, req.body?.delaySeconds)); }
  catch (error) { next(error); }
}

export async function activity(req, res, next) {
  try { return sendResponse(res, 200, 'Store delay alert activity fetched', await service.getStoreDelayAlertActivity()); }
  catch (error) { next(error); }
}
