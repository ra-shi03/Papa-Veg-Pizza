import { FoodAppConfig } from '../models/appConfig.model.js';

// Read on many requests (version gate, push, ratings), so kept briefly; a save clears it at once on this instance.
const TTL_MS = 15 * 1000;
let cached = null;
export const clearAppConfigCache = () => { cached = null; };

/** The switches and version rules, as saved (defaults when nothing is saved yet). */
export async function getAppFlags() {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.flags;
  const doc = (await FoodAppConfig.findOne().lean()) || {};
  const flags = {
    reviewsEnabled: doc.reviewsEnabled !== false,
    pushNotificationsEnabled: doc.pushNotificationsEnabled !== false,
    forceUpdate: doc.forceUpdate === true,
    androidVersion: doc.androidVersion || '1.0.0',
    iosVersion: doc.iosVersion || '1.0.0',
    updateMessage: doc.updateMessage || '',
  };
  cached = { at: Date.now(), flags };
  return flags;
}

/** -1 / 0 / 1 for "2.4.1" vs "2.10": missing parts count as 0; null when either is not a version. */
export function compareVersions(a, b) {
  const parse = (v) => (/^\d+(\.\d+)*$/.test(String(v || '').trim()) ? String(v).trim().split('.').map(Number) : null);
  const x = parse(a); const y = parse(b);
  if (!x || !y) return null;
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}
