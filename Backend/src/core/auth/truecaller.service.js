import crypto from 'crypto';
import { TruecallerRequest } from './models/truecallerRequest.model.js';
import { signInCustomerByMobile } from './auth.service.js';
import { AuthError, ValidationError } from './errors.js';
import { WelcomeScreen } from '../../modules/food/settings/models/welcomeScreen.model.js';
import { getBusinessInfo } from '../../modules/food/admin/services/businessSettings.service.js';
import { config } from '../../config/env.js';
import { logger } from '../../utils/logger.js';

// "Continue with Truecaller" for customers (Truecaller's mobile-web flow).
//   1. start    : we make a one-time nonce and give the browser the truecallersdk:// link that opens the Truecaller app.
//   2. callback : TRUECALLER'S SERVER posts to /api/auth/truecaller/callback (Truecaller's "mobile websites" docs):
//                   { requestId, status: "flow_invoked" }  the moment the sheet opens (just a note that it did; NOT an answer)
//                   { requestId, accessToken, endpoint }   the customer tapped Continue
//                   { requestId, status: "user_rejected" } back button, "Use another mobile number" or "Skip"
//                 Truecaller wants a 2xx within 3 seconds, so the controller answers first and this runs after.
//                 The body is never trusted: the phone number comes only from Truecaller's profile server, asked with
//                 the access token (a made-up token gets a 401 there).
//   3. status   : the browser polls with its nonce; once verified it receives the same login as the OTP screen. Once only.
// Needs TRUECALLER_APP_KEY (Developer > Env Managements) and the callback URL registered in the Truecaller dashboard.

const REQUEST_TTL_MS = 5 * 60 * 1000;
const PROFILE_TIMEOUT_MS = 8000;
const NONCE_RE = /^[A-Za-z0-9-]{16,64}$/;
// Truecaller's profile server; the callback names the address to ask, so it must be one of theirs (never an internal one)
const isTruecallerProfileUrl = (value) => {
    try {
        const url = new URL(String(value));
        return url.protocol === 'https:' && /(^|\.)truecaller\.com$/i.test(url.hostname) && !url.username && !url.password;
    } catch {
        return false;
    }
};

/** The customer's phone from Truecaller's profile: an Indian mobile as 10 digits, else null. */
export const mobileFromProfile = (profile) => {
    const raw = Array.isArray(profile?.phoneNumbers) ? profile.phoneNumbers[0] : profile?.phoneNumber;
    const digits = String(raw ?? '').replace(/\D/g, '');
    const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits.length === 10 ? digits : '';
    return /^[6-9]\d{9}$/.test(ten) ? ten : null;
};

const originOf = (req) => {
    const allowed = config.corsOrigins || [];
    const given = String(req?.headers?.origin || '').replace(/\/+$/, '');
    return allowed.includes(given) ? given : (allowed[0] || given || '');
};

/** Step 1: a nonce and the link that opens Truecaller. */
export async function startTruecallerLogin(req) {
    if (!config.truecallerAppKey) throw new ValidationError('Truecaller login is not set up yet. Please continue with your mobile number.');
    const welcome = await WelcomeScreen.findOne().select('enableTruecaller').lean();
    if (welcome && welcome.enableTruecaller === false) throw new ValidationError('Truecaller login is turned off. Please continue with your mobile number.');

    const nonce = crypto.randomUUID();
    await TruecallerRequest.create({ nonce, expiresAt: new Date(Date.now() + REQUEST_TTL_MS) });

    const business = await getBusinessInfo().catch(() => ({}));
    const origin = originOf(req);
    const params = new URLSearchParams({
        type: 'btmsheet',
        requestNonce: nonce,
        partnerKey: config.truecallerAppKey,
        partnerName: config.truecallerAppName || business.companyName || 'Papa Veg Pizza',
        lang: 'en',
        ...(origin ? { privacyUrl: `${origin}/food/user/account/privacy`, termsUrl: `${origin}/food/user/account/terms` } : {}),
        loginPrefix: 'continue',
        loginSuffix: 'login',
        ctaPrefix: 'continuewith',
        ctaColor: '#f75d34',
        ctaTextColor: '#ffffff',
        btnShape: 'round',
        skipOption: 'useanothernum',
    });
    return { nonce, deepLink: `truecallersdk://truesdk/web_verify?${params.toString()}`, expiresInSeconds: REQUEST_TTL_MS / 1000 };
}

async function fetchProfile(endpoint, accessToken) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PROFILE_TIMEOUT_MS);
    try {
        const res = await fetch(endpoint, { headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' }, signal: controller.signal });
        if (!res.ok) return null;
        return await res.json();
    } finally {
        clearTimeout(timer);
    }
}

const fail = (nonce, reason) => TruecallerRequest.updateOne({ nonce, status: 'pending' }, { $set: { status: 'failed', failReason: reason } });

/** Step 2: Truecaller's server tells us the customer's answer. Always safe to call: it only ever settles a pending attempt. */
export async function handleTruecallerCallback(body = {}) {
    const nonce = String(body.requestId || body.requestNonce || body.nonce || '');
    const accessToken = body.accessToken || body.access_token || body.token || '';
    // What arrived, without any secret or phone number: which fields, what status, whether a token and a Truecaller address came
    let endpointHost = '';
    try { endpointHost = new URL(String(body.endpoint)).hostname; } catch { /* none */ }
    logger.info(`Truecaller callback: fields=[${Object.keys(body || {}).join(',')}] status=${String(body.status || body.reason || '')} token=${accessToken ? 'yes' : 'no'} endpointHost=${endpointHost || 'none'} requestId=${NONCE_RE.test(nonce) ? 'ok' : 'bad'}`);
    if (!NONCE_RE.test(nonce)) return { handled: false, reason: 'bad_request_id' };
    const pending = await TruecallerRequest.findOne({ nonce, status: 'pending', expiresAt: { $gt: new Date() } }).lean();
    if (!pending) return { handled: false, reason: 'unknown_or_expired' };

    if (!accessToken) {
        const said = String(body.status || body.reason || '').toLowerCase();
        // The sheet opened: only a note, the customer has not answered yet
        if (said === 'flow_invoked') {
            await TruecallerRequest.updateOne({ nonce, status: 'pending' }, { $set: { invokedAt: new Date() } });
            return { handled: true, status: 'invoked' };
        }
        // The customer said no: "user_rejected" (back button, "Use another mobile number", "Skip") or similar
        if (/reject|den(y|ied)|skip|dismiss|cancel|another|decline/.test(said)) {
            await fail(nonce, 'You did not continue with Truecaller. Please use your mobile number.');
            return { handled: true, status: 'failed' };
        }
        // Anything else without a token is not an answer: keep waiting (the page gives up by itself)
        return { handled: false, reason: 'no_token_not_a_rejection' };
    }
    if (!isTruecallerProfileUrl(body.endpoint)) {
        logger.warn('Truecaller callback refused: the profile address is not a truecaller.com address');
        await fail(nonce, 'Truecaller could not be verified. Please use your mobile number.');
        return { handled: true, status: 'failed' };
    }

    let profile = null;
    try {
        profile = await fetchProfile(String(body.endpoint), String(accessToken));
    } catch (err) {
        logger.warn(`Truecaller profile lookup failed: ${err.message}`);
    }
    const mobile = mobileFromProfile(profile);
    if (!profile) {
        await fail(nonce, 'Truecaller could not be verified. Please use your mobile number.');
        return { handled: true, status: 'failed' };
    }
    if (!mobile) {
        await fail(nonce, 'Truecaller login works with Indian mobile numbers. Please use your mobile number.');
        return { handled: true, status: 'failed' };
    }
    await TruecallerRequest.updateOne(
        { nonce, status: 'pending' },
        { $set: { status: 'verified', mobile, firstName: String(profile?.name?.first || '').slice(0, 60), lastName: String(profile?.name?.last || '').slice(0, 60) } }
    );
    return { handled: true, status: 'verified' };
}

const WAIT_STEP_MS = 700;
const MAX_WAIT_MS = 25 * 1000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Step 3: the browser asks. Pending -> { status: 'pending' }; verified -> the login (once); anything else -> an error.
 * With waitMs the server holds the request until the customer has answered (or the time is up), so the phone makes a few
 * calls instead of one every second (which used up the visitor's request limits).
 */
export async function collectTruecallerLogin(nonce, { fcmToken, platform, waitMs = 0, isAborted = () => false } = {}) {
    if (!NONCE_RE.test(String(nonce || ''))) throw new ValidationError('Invalid Truecaller request');
    const until = Date.now() + Math.min(Math.max(Number(waitMs) || 0, 0), MAX_WAIT_MS);
    let row = await TruecallerRequest.findOne({ nonce }).lean();
    while (row?.status === 'pending' && Date.now() < until && !isAborted()) {
        await sleep(WAIT_STEP_MS);
        row = await TruecallerRequest.findOne({ nonce }).lean();
    }
    if (!row || row.status === 'used' || row.expiresAt <= new Date()) throw new AuthError('This Truecaller request has expired. Please try again.');
    if (row.status === 'pending') return { status: 'pending' };
    if (row.status === 'failed') throw new AuthError(row.failReason || 'Truecaller login failed. Please use your mobile number.');

    // verified: only one caller can take it
    const taken = await TruecallerRequest.findOneAndUpdate({ nonce, status: 'verified' }, { $set: { status: 'used' } }, { new: false }).lean();
    if (!taken) throw new AuthError('This Truecaller request has expired. Please try again.');
    const login = await signInCustomerByMobile(taken.mobile, { fcmToken, platform, profileSeed: { firstName: taken.firstName, lastName: taken.lastName } });
    return { status: 'verified', ...login };
}
