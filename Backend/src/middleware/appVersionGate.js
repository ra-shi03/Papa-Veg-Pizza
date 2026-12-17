import { getAppFlags, compareVersions } from '../modules/food/settings/services/appConfig.service.js';

/**
 * App Configuration > App Versions. The mobile apps send x-app-platform (android | ios) and x-app-version on every call.
 * While "Force update" is on, a build older than that platform's minimum version gets 426 with the update message.
 * Web browsers and any call without those headers are never affected, and the app-config endpoint stays open so an old
 * build can still read the message.
 */
export async function appVersionGate(req, res, next) {
  try {
    const platform = String(req.headers['x-app-platform'] || '').toLowerCase();
    const version = req.headers['x-app-version'];
    if (!version || (platform !== 'android' && platform !== 'ios') || /app-config/.test(req.path)) return next();
    const flags = await getAppFlags();
    if (!flags.forceUpdate) return next();
    const minimum = platform === 'android' ? flags.androidVersion : flags.iosVersion;
    if (compareVersions(version, minimum) === -1) {
      return res.status(426).json({
        success: false,
        message: flags.updateMessage || 'Please update the app to continue.',
        data: { forceUpdate: true, minimumVersion: minimum, platform },
      });
    }
    return next();
  } catch (err) {
    return next(err);
  }
}
