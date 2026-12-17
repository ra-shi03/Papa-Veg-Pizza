import mongoose from 'mongoose';
import { FoodAppConfig } from '../models/appConfig.model.js';
import { sendResponse } from '../../../../utils/response.js';
import { ValidationError } from '../../../../core/auth/errors.js';
import { config as serverConfig } from '../../../../config/env.js';
import { getRedisClient } from '../../../../config/redis.js';
import { validateAppConfigDto, FEATURE_KEYS, FEATURE_LABELS } from '../validators/appConfig.validator.js';
import { clearAppConfigCache } from '../services/appConfig.service.js';

// What the apps may read: the switches and the version rules. No admin names, no history.
const PUBLIC_KEYS = [...FEATURE_KEYS, 'forceUpdate', 'customerAppVersion', 'androidVersion', 'iosVersion', 'releaseNotes', 'updateMessage'];
const pick = (doc, keys) => Object.fromEntries(keys.map((key) => [key, doc[key]]));

// Older versions of this screen seeded a made-up history and a made-up editor name into the saved record
const SEEDED_NOTES = new Set([
  'Patch: Payment option & UPI auto-routing updates',
  'Minor: Referral program activation',
  'Feature: Multi-store regional routing',
  'Fix: Invoice sequence prefix alignment',
]);

/** The one saved record, created with the model's defaults the first time it is needed; made-up seed data is removed. */
async function loadConfig() {
  const doc = (await FoodAppConfig.findOne()) || new FoodAppConfig({});
  const seeded = (doc.versionHistory || []).some((h) => SEEDED_NOTES.has(h.notes));
  if (seeded) {
    doc.versionHistory = doc.versionHistory.filter((h) => !SEEDED_NOTES.has(h.notes));
    if (/Rohan Sharma/.test(doc.updatedBy || '')) doc.updatedBy = '';
  }
  if (doc.isNew || seeded) await doc.save();
  return doc;
}

const adminView = (doc) => ({
  _id: String(doc._id),
  ...pick(doc, PUBLIC_KEYS),
  updatedBy: doc.updatedBy || '',
  updatedAt: doc.updatedAt,
  versionHistory: (doc.versionHistory || []).map((h) => ({ version: h.version, notes: h.notes, user: h.user, date: h.date })),
});

/** Public: what the user app and the mobile apps read. */
export async function getAppConfigPublic(req, res, next) {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    const doc = (await FoodAppConfig.findOne().lean()) || new FoodAppConfig({}).toObject();
    return sendResponse(res, 200, 'Public app configuration retrieved successfully', pick(doc, PUBLIC_KEYS));
  } catch (err) {
    next(err);
  }
}

/** Super admin: the full record with its history. */
export async function getAppConfigAdmin(req, res, next) {
  try {
    return sendResponse(res, 200, 'App configuration retrieved successfully', adminView(await loadConfig()));
  } catch (err) {
    next(err);
  }
}

/** Super admin: save changed fields; each real change is added to the history. */
export async function updateAppConfigAdmin(req, res, next) {
  try {
    const changes = validateAppConfigDto(req.body);
    const adminUser = req.user?.name || req.user?.email || 'Super Admin';
    const doc = await loadConfig();

    // At least one way to pay has to stay on, or no order could ever be placed
    const next_ = { paymentOptionEnabled: doc.paymentOptionEnabled, codEnabled: doc.codEnabled, ...changes };
    if (next_.paymentOptionEnabled === false && next_.codEnabled === false) {
      throw new ValidationError('Online payments and cash on delivery cannot both be off: customers could not pay.');
    }

    const notes = [];
    for (const key of FEATURE_KEYS) {
      if (changes[key] !== undefined && changes[key] !== doc[key]) notes.push(`${FEATURE_LABELS[key]} turned ${changes[key] ? 'on' : 'off'}`);
    }
    if (changes.forceUpdate !== undefined && changes.forceUpdate !== doc.forceUpdate) notes.push(`Force update turned ${changes.forceUpdate ? 'on' : 'off'}`);
    for (const [key, label] of [['customerAppVersion', 'App version'], ['androidVersion', 'Android minimum'], ['iosVersion', 'iOS minimum']]) {
      if (changes[key] !== undefined && changes[key] !== doc[key]) notes.push(`${label}: ${doc[key]} to ${changes[key]}`);
    }
    const history = notes.map((note) => ({ version: changes.customerAppVersion || doc.customerAppVersion, notes: note, user: adminUser, date: new Date() }));

    doc.set(changes);
    doc.versionHistory = [...history.reverse(), ...(doc.versionHistory || [])].slice(0, 50);
    doc.updatedBy = adminUser;
    await doc.save();
    clearAppConfigCache();

    return sendResponse(res, 200, 'App configuration updated successfully', adminView(doc));
  } catch (err) {
    next(err);
  }
}

/** Super admin: facts about the running server (read only; no addresses, keys or passwords). */
export async function getSystemInfoAdmin(req, res, next) {
  try {
    const dbStates = ['disconnected', 'connected', 'connecting', 'disconnecting'];
    const doc = await FoodAppConfig.findOne().select('_id updatedAt updatedBy').lean();
    return sendResponse(res, 200, 'System information retrieved successfully', {
      environment: serverConfig.nodeEnv,
      nodeVersion: process.version,
      uptimeSeconds: Math.round(process.uptime()),
      serverTime: new Date().toISOString(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      database: { status: dbStates[mongoose.connection.readyState] || 'unknown', name: mongoose.connection.name || '' },
      redis: getRedisClient()?.isReady ? 'connected' : 'not in use',
      configId: doc ? String(doc._id) : '',
      lastSavedAt: doc?.updatedAt || null,
      lastSavedBy: doc?.updatedBy || '',
    });
  } catch (err) {
    next(err);
  }
}
