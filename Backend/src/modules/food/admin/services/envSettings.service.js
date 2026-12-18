import { EnvSetting } from '../models/envSetting.model.js';
import { config, refreshConfig } from '../../../../config/env.js';
import { canEncrypt, open, seal } from '../../../../utils/secretBox.js';
import { ValidationError } from '../../../../core/auth/errors.js';
import { logger } from '../../../../utils/logger.js';

// Developer > Env Managements.
// - Every service credential below (SMS, email, Cloudinary, Firebase) and the tuning values are changed from the admin.
//   They are stored encrypted in the database and override the .env, so the .env can drop them.
// - Secret values (API keys, passwords) are write-only: the page only learns whether one is set and its last 4
//   characters, and a blank field keeps the current value.
// - What the server needs BEFORE it can read the database stays in the server's .env (database URL, JWT secrets, the
//   allowed website addresses, Redis, the environment name). Razorpay lives in Settings > Payment Gateways.
//   The page shows only whether each of these is configured.

const num = (min, max) => ({ type: 'number', min, max });
const EDITABLE = [
  // SMS gateway (OTP texts)
  { key: 'SMS_INDIA_HUB_USERNAME', group: 'SMS gateway', label: 'SMS India Hub username', type: 'text' },
  { key: 'SMS_INDIA_HUB_API_KEY', group: 'SMS gateway', label: 'SMS India Hub API key', type: 'secret' },
  { key: 'SMS_INDIA_HUB_SENDER_ID', group: 'SMS gateway', label: 'Sender ID', type: 'text' },
  { key: 'SMS_INDIA_HUB_DLT_TEMPLATE_ID', group: 'SMS gateway', label: 'DLT template ID', type: 'text' },
  // Email (SMTP)
  { key: 'EMAIL_HOST', group: 'Email (SMTP)', label: 'SMTP host', type: 'text' },
  { key: 'EMAIL_PORT', group: 'Email (SMTP)', label: 'SMTP port', ...num(1, 65535) },
  { key: 'EMAIL_USER', group: 'Email (SMTP)', label: 'SMTP user', type: 'text' },
  { key: 'EMAIL_PASS', group: 'Email (SMTP)', label: 'SMTP password', type: 'secret' },
  { key: 'EMAIL_FROM', group: 'Email (SMTP)', label: 'From address', type: 'email' },
  // OTP
  { key: 'OTP_EXPIRY_MINUTES', group: 'OTP', label: 'OTP expiry (minutes)', ...num(1, 60) },
  { key: 'OTP_EXPIRY_SECONDS', group: 'OTP', label: 'OTP expiry (seconds)', ...num(30, 3600) },
  { key: 'OTP_MAX_ATTEMPTS', group: 'OTP', label: 'OTP max attempts', ...num(1, 20) },
  { key: 'OTP_RATE_LIMIT', group: 'OTP', label: 'OTPs per window', ...num(1, 50) },
  { key: 'OTP_RATE_WINDOW', group: 'OTP', label: 'OTP window (seconds)', ...num(60, 86400) },
  // Rate limits
  { key: 'RATE_LIMIT_WINDOW', group: 'Rate limits', label: 'API window (minutes)', ...num(1, 1440) },
  { key: 'RATE_LIMIT_MAX', group: 'Rate limits', label: 'API requests per window', ...num(10, 100000) },
  { key: 'AUTH_RATE_LIMIT_WINDOW', group: 'Rate limits', label: 'Login window (minutes)', ...num(1, 1440) },
  { key: 'AUTH_RATE_LIMIT_MAX', group: 'Rate limits', label: 'Login requests per window', ...num(1, 10000) },
  { key: 'LOGIN_FAIL_MAX', group: 'Rate limits', label: 'Failed logins before lock', ...num(1, 100) },
  { key: 'OTP_VERIFY_FAIL_MAX', group: 'Rate limits', label: 'Failed OTP checks before lock', ...num(1, 100) },
  { key: 'FORGOT_OTP_MAX', group: 'Rate limits', label: 'Password-reset OTPs', ...num(1, 100) },
  // Public URL (Pet Pooja callbacks, locally stored images)
  { key: 'PUBLIC_API_URL', group: 'Server', label: 'Public API URL', type: 'url' },
  // Truecaller login (customers). The callback URL is registered in the Truecaller dashboard: <site>/api/auth/truecaller/callback
  { key: 'TRUECALLER_APP_KEY', group: 'Truecaller login', label: 'App key (partner key)', type: 'text' },
  { key: 'TRUECALLER_APP_NAME', group: 'Truecaller login', label: 'App name shown in Truecaller', type: 'text' },
  // Image storage
  { key: 'CLOUDINARY_CLOUD_NAME', group: 'Image storage (Cloudinary)', label: 'Cloud name', type: 'text' },
  { key: 'CLOUDINARY_API_KEY', group: 'Image storage (Cloudinary)', label: 'API key', type: 'secret' },
  { key: 'CLOUDINARY_API_SECRET', group: 'Image storage (Cloudinary)', label: 'API secret', type: 'secret' },
  // Firebase: the service account and database URL are used by the server (push, live tracking). The web app settings
  // are public by design (every app already carries them): the apps read them from the server, not from their own .env.
  { key: 'FIREBASE_SERVICE_ACCOUNT', group: 'Firebase (push and live tracking)', label: 'Service account JSON', type: 'json' },
  { key: 'FIREBASE_DATABASE_URL', group: 'Firebase (push and live tracking)', label: 'Realtime database URL', type: 'url', aliases: ['VITE_FIREBASE_DATABASE_URL'] },
  { key: 'FIREBASE_API_KEY', group: 'Firebase web app (public)', label: 'Web API key', type: 'text', aliases: ['VITE_FIREBASE_API_KEY'] },
  { key: 'FIREBASE_AUTH_DOMAIN', group: 'Firebase web app (public)', label: 'Auth domain', type: 'text', aliases: ['VITE_FIREBASE_AUTH_DOMAIN'] },
  { key: 'FIREBASE_PROJECT_ID', group: 'Firebase web app (public)', label: 'Project ID', type: 'text', aliases: ['VITE_FIREBASE_PROJECT_ID'] },
  { key: 'FIREBASE_APP_ID', group: 'Firebase web app (public)', label: 'App ID', type: 'text', aliases: ['VITE_FIREBASE_APP_ID'] },
  { key: 'FIREBASE_MESSAGING_SENDER_ID', group: 'Firebase web app (public)', label: 'Messaging sender ID', type: 'text', aliases: ['VITE_FIREBASE_MESSAGING_SENDER_ID'] },
  { key: 'FIREBASE_STORAGE_BUCKET', group: 'Firebase web app (public)', label: 'Storage bucket', type: 'text', aliases: ['VITE_FIREBASE_STORAGE_BUCKET'] },
  { key: 'FIREBASE_MEASUREMENT_ID', group: 'Firebase web app (public)', label: 'Measurement ID', type: 'text', aliases: ['VITE_FIREBASE_MEASUREMENT_ID'] },
  { key: 'FIREBASE_VAPID_KEY', group: 'Firebase web app (public)', label: 'Web push (VAPID) key', type: 'text', aliases: ['VITE_FIREBASE_VAPID_KEY'] },
];
const EDITABLE_BY_KEY = new Map(EDITABLE.map((e) => [e.key, e]));

// The value a key has from the .env (its own name, else an older name for it)
const fromEnv = (entry) => {
  for (const name of [entry.key, ...(entry.aliases || [])]) {
    if (process.env[name] !== undefined && process.env[name] !== '') return process.env[name];
  }
  return undefined;
};

// The .env values as the server started (before any database override), so "Reset" can put them back at once
const ORIGINAL = new Map(EDITABLE.map((e) => [e.key, fromEnv(e)]));

/** Shown as "configured / not configured" only: changing these from a web page is too dangerous. */
const READ_ONLY = [
  ['NODE_ENV', 'Environment'],
  ['MONGODB_URI', 'Database URL', ['MONGO_URI', 'MONGODB_URI']],
  ['JWT_ACCESS_SECRET', 'JWT access secret', ['JWT_ACCESS_SECRET', 'JWT_SECRET']],
  ['JWT_REFRESH_SECRET', 'JWT refresh secret'],
  ['REDIS_URL', 'Redis URL'],
  ['FRONTEND_URL', 'Frontend URLs (CORS)'],
  ['USE_DEFAULT_OTP', 'Fixed test OTP'],
];

// Razorpay is saved in Settings > Payment Gateways (encrypted); these are the keys of the .env, used only until one is saved
const PAYMENT_GATEWAY_NOTE = 'Razorpay keys are managed in Settings > Payment Gateways';

const lastFour = (value) => {
  const v = String(value || '');
  return v.length > 4 ? `••••${v.slice(-4)}` : '••••';
};

function validate(entry, raw) {
  let value = String(raw).trim();
  // The request filter (xss-clean) turns < and > into &lt; and &gt;; a From address "Name <email>" needs them back
  if (entry.type === 'email') value = value.replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  if (entry.type === 'json') {
    // Pasted as the downloaded file, line breaks and all; stored as one line
    if (value.length > 12000) throw new ValidationError(`${entry.label} is too long`);
    let parsed;
    try {
      parsed = JSON.parse(value);
    } catch {
      throw new ValidationError(`${entry.label} must be the JSON file downloaded from Firebase`);
    }
    if (!parsed || typeof parsed !== 'object' || !parsed.client_email || !parsed.private_key || !parsed.project_id) {
      throw new ValidationError(`${entry.label} must contain project_id, client_email and private_key`);
    }
    return JSON.stringify(parsed);
  }
  if (value.length > 500) throw new ValidationError(`${entry.label} is too long`);
  if (/[\r\n]/.test(value)) throw new ValidationError(`${entry.label} cannot contain line breaks`);
  if (entry.type === 'number') {
    const n = Number(value);
    if (!Number.isInteger(n) || n < entry.min || n > entry.max) throw new ValidationError(`${entry.label} must be a whole number from ${entry.min} to ${entry.max}`);
  }
  // a plain address, or the form mail programs use: Papa Veg Pizza <orders@example.com>
  if (entry.type === 'email' && !/^([^<>@\r\n]+<[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+>|[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+)$/.test(value)) throw new ValidationError(`${entry.label} must be an email address, or Name <email address>`);
  if (entry.type === 'url' && !/^https?:\/\/[^\s]+$/i.test(value)) throw new ValidationError(`${entry.label} must start with http:// or https://`);
  return value;
}

/** Makes the pieces that were set up once at startup use the new values (no restart needed for these). */
async function applyRuntime(keys) {
  const touched = (prefix) => keys.some((k) => k.startsWith(prefix));
  try {
    if (touched('EMAIL_')) (await import('../../../../utils/email.js')).resetEmailTransporter();
    if (touched('CLOUDINARY_')) (await import('../../../../services/cloudinary.service.js')).configureCloudinary();
    // The server's Firebase connection is made once; this starts it when it had no service account at boot.
    // Replacing an account that is already connected needs a restart.
    if (touched('FIREBASE_SERVICE_ACCOUNT') || touched('FIREBASE_DATABASE_URL')) (await import('../../../../config/firebase.js')).initializeFirebaseRealtime();
  } catch (err) {
    logger.warn(`Env Managements: could not apply a setting without a restart: ${err.message}`);
  }
}

/** Puts the stored overrides into process.env and the config. Called at startup and after a save. */
export async function loadEnvOverrides() {
  if (!canEncrypt()) return 0;
  const rows = await EnvSetting.find({ key: { $in: EDITABLE.map((e) => e.key) } }).lean();
  let applied = 0;
  const appliedKeys = [];
  for (const row of rows) {
    const value = open(row.value);
    if (value === null) {
      logger.warn(`Env Managements: could not decrypt ${row.key} (the encryption key changed?); using the .env value`);
      continue;
    }
    process.env[row.key] = value;
    appliedKeys.push(row.key);
    applied += 1;
  }
  if (applied) {
    refreshConfig();
    await applyRuntime(appliedKeys);
  }
  return applied;
}

/** What the page shows: editable keys (secrets masked), and the read-only keys' status. Never a secret's value. */
export async function getEnvSettings() {
  const overridden = new Set((await EnvSetting.find({}).select('key').lean()).map((r) => r.key));
  return {
    canEncrypt: canEncrypt(),
    // Without its own key the saved values are locked with the JWT secret: changing that secret would make them unreadable
    dedicatedKey: Boolean(process.env.ENV_ENCRYPTION_KEY),
    editable: EDITABLE.map((e) => {
      const current = process.env[e.key] !== undefined && process.env[e.key] !== '' ? process.env[e.key] : fromEnv(e);
      const isSet = current !== undefined && current !== '';
      const hidden = e.type === 'secret' || e.type === 'json';
      return {
        key: e.key,
        group: e.group,
        label: e.label,
        type: e.type,
        ...(e.type === 'number' ? { min: e.min, max: e.max } : {}),
        // a secret's value never leaves the server
        value: hidden ? '' : (current || ''),
        isSet,
        preview: hidden && isSet ? lastFour(current) : '',
        isOverridden: overridden.has(e.key),
      };
    }),
    paymentGatewayNote: PAYMENT_GATEWAY_NOTE,
    razorpayConfigured: Boolean(config.razorpayKeyId && config.razorpayKeySecret),
    readOnly: READ_ONLY.map(([key, label, aliases]) => ({
      key,
      label: key === 'USE_DEFAULT_OTP' ? 'Fixed test OTP (on)' : label,
      // a switch is "configured" when it is on; everything else when it has a value
      configured: key === 'USE_DEFAULT_OTP'
        ? process.env.USE_DEFAULT_OTP === 'true'
        : (aliases || [key]).some((k) => process.env[k] !== undefined && process.env[k] !== ''),
    })),
  };
}

/**
 * Saves changes: { KEY: value } sets an override, { KEY: null } removes it (back to the .env value). An empty value
 * for a secret means "keep the current one". Unknown or read-only keys are refused.
 */
export async function updateEnvSettings(changes = {}, adminName = '') {
  if (!changes || typeof changes !== 'object') throw new ValidationError('Nothing to update');
  if (!canEncrypt()) throw new ValidationError('The server has no encryption key, so settings cannot be stored. Set ENV_ENCRYPTION_KEY in the .env.');
  const entries = Object.entries(changes);
  for (const [key] of entries) {
    if (!EDITABLE_BY_KEY.has(key)) throw new ValidationError(`${key} cannot be changed from the admin`);
  }
  const resetKeys = [];
  for (const [key, raw] of entries) {
    const entry = EDITABLE_BY_KEY.get(key);
    if (raw === null) {
      await EnvSetting.deleteOne({ key });
      if (ORIGINAL.get(key) === undefined) delete process.env[key];
      else process.env[key] = ORIGINAL.get(key);
      resetKeys.push(key);
      continue;
    }
    if ((entry.type === 'secret' || entry.type === 'json') && String(raw).trim() === '') continue; // keep the current secret
    const value = validate(entry, raw);
    if (value === '') throw new ValidationError(`${entry.label} cannot be empty (use "Reset" to go back to the .env value)`);
    await EnvSetting.findOneAndUpdate({ key }, { value: seal(value), updatedBy: adminName }, { upsert: true, new: true });
    process.env[key] = value;
  }
  refreshConfig();
  await applyRuntime(entries.map(([key]) => key));
  return { ...(await getEnvSettings()), resetKeys };
}

/**
 * One-time move from the .env: stores every value the server's .env has for the keys above (that is not already saved
 * here), encrypted. The .env lines can then be deleted. Values that fail the checks are skipped and reported.
 */
export async function importEnvSettings(adminName = '') {
  if (!canEncrypt()) throw new ValidationError('The server has no encryption key, so settings cannot be stored. Set ENV_ENCRYPTION_KEY in the .env.');
  const saved = new Set((await EnvSetting.find({}).select('key').lean()).map((r) => r.key));
  const imported = [];
  const skipped = [];
  for (const entry of EDITABLE) {
    if (saved.has(entry.key)) continue;
    const current = ORIGINAL.get(entry.key);
    if (current === undefined) continue;
    try {
      const value = validate(entry, current);
      if (value === '') continue;
      await EnvSetting.findOneAndUpdate({ key: entry.key }, { value: seal(value), updatedBy: adminName }, { upsert: true, new: true });
      process.env[entry.key] = value;
      imported.push(entry.key);
    } catch (err) {
      skipped.push({ key: entry.key, reason: err.message });
    }
  }
  if (imported.length) {
    refreshConfig();
    await applyRuntime(imported);
  }
  return { ...(await getEnvSettings()), imported, skipped };
}

/** What the apps read at start (Firebase web app settings). Public by design: every app bundle already carries them. */
export function getPublicEnv() {
  const out = {};
  for (const entry of EDITABLE) {
    if (entry.group !== 'Firebase web app (public)') continue;
    const value = process.env[entry.key] !== undefined && process.env[entry.key] !== '' ? process.env[entry.key] : fromEnv(entry);
    if (value) out[entry.key] = String(value);
  }
  if (process.env.FIREBASE_DATABASE_URL || process.env.VITE_FIREBASE_DATABASE_URL) {
    out.FIREBASE_DATABASE_URL = process.env.FIREBASE_DATABASE_URL || process.env.VITE_FIREBASE_DATABASE_URL;
  }
  return out;
}
