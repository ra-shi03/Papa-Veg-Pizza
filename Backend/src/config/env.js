import dotenv from 'dotenv';

dotenv.config();

/** Builds the config from process.env (again after Developer > Env Managements changes a value). */
function buildConfig() {
const nodeEnv = process.env.NODE_ENV || 'development';

// FRONTEND_URL may hold several comma-separated origins (admin panel, user app, ...).
const corsOrigins = String(process.env.FRONTEND_URL || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

return {
    // Basic server config
    port: process.env.PORT || 5000,
    host: process.env.HOST || '0.0.0.0',
    nodeEnv,

    // CORS allow-list (browser origins). Requests without an Origin header (mobile apps,
    // server-to-server, webhooks) are not subject to CORS.
    corsOrigins,

    // Database
    mongodbUri: process.env.MONGO_URI || process.env.MONGODB_URI,

    // JWT
    jwtAccessSecret: process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET,
    jwtRefreshSecret: process.env.JWT_REFRESH_SECRET,
    jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES || '15m',
    jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES || '30d',
    // Signs limited-time-offer tokens. Kept apart from the access-token secret (see cartConfig.controller.js).
    offerTokenSecret: process.env.OFFER_TOKEN_SECRET,

    // OTP
    otpExpiry: process.env.OTP_EXPIRY || '5m',
    otpMaxAttempts: Number(process.env.OTP_MAX_ATTEMPTS || 5),
    otpExpiryMinutes: Number(process.env.OTP_EXPIRY_MINUTES || 10),
    otpExpirySeconds: Number(process.env.OTP_EXPIRY_SECONDS || 300),
    otpRateLimit: Number(process.env.OTP_RATE_LIMIT || 3),
    otpRateWindow: Number(process.env.OTP_RATE_WINDOW || 600),
    // The fixed test OTP is dev-only: useDefaultOtp is never true in production, whatever USE_DEFAULT_OTP says.
    useDefaultOtpRequested: process.env.USE_DEFAULT_OTP === 'true',
    useDefaultOtp: process.env.USE_DEFAULT_OTP === 'true' && nodeEnv !== 'production',
    // TEMPORARY production demo switch (remove before real launch): with USE_DEFAULT_OTP=true AND this exactly "true",
    // customer and delivery-partner phone logins accept 123456 in production. Admin password-reset OTPs are not affected.
    allowDefaultOtpInProduction: process.env.ALLOW_DEFAULT_OTP_IN_PRODUCTION === 'true',
    // Optional: only these numbers (last 10 digits) get the default OTP; every other number is refused. Empty = all numbers.
    testOtpPhones: String(process.env.TEST_OTP_PHONES || '')
        .split(',')
        .map((p) => p.replace(/\D/g, '').slice(-10))
        .filter(Boolean),

    // Truecaller login (customers): the app key from the Truecaller partner dashboard, and the name shown on their sheet
    truecallerAppKey: process.env.TRUECALLER_APP_KEY,
    truecallerAppName: process.env.TRUECALLER_APP_NAME,

    // SMS India Hub
    smsIndiaHubUsername: process.env.SMS_INDIA_HUB_USERNAME,
    smsApiKey: process.env.SMS_INDIA_HUB_API_KEY,
    smsSenderId: process.env.SMS_INDIA_HUB_SENDER_ID,
    smsDltTemplateId: process.env.SMS_INDIA_HUB_DLT_TEMPLATE_ID,

    // Rate limiting
    rateLimitWindowMinutes: Number(process.env.RATE_LIMIT_WINDOW || 15),
    // Per signed-in person (or per IP when anonymous) per window; the IP ceiling is higher because a store or carrier shares one IP.
    rateLimitMaxRequests: Number(process.env.RATE_LIMIT_MAX || 3500),
    rateLimitIpMaxRequests: Number(process.env.API_RATE_LIMIT_IP_MAX || 10000),
    authRateLimitWindowMinutes: Number(process.env.AUTH_RATE_LIMIT_WINDOW || 15),
    authRateLimitMax: Number(process.env.AUTH_RATE_LIMIT_MAX || 30),
    // Per-account limits (failed attempts per AUTH_RATE_LIMIT_WINDOW minutes, from any IP)
    loginFailMax: Number(process.env.LOGIN_FAIL_MAX || 10),
    otpVerifyFailMax: Number(process.env.OTP_VERIFY_FAIL_MAX || 10),
    forgotOtpMax: Number(process.env.FORGOT_OTP_MAX || 5),

    // Security
    bcryptSaltRounds: Number(process.env.BCRYPT_SALT_ROUNDS || 10),

    // Uploads
    // Where images saved on this server go. Live servers use /var/www/uploads, outside the code folder so a deploy
    // does not wipe it; only an absolute UPLOAD_PATH overrides that. On a developer machine it is ./uploads.
    uploadPath: process.env.NODE_ENV === 'production'
        ? (String(process.env.UPLOAD_PATH || '').startsWith('/') ? process.env.UPLOAD_PATH : '/var/www/uploads')
        : (process.env.UPLOAD_PATH || 'uploads/'),

    // Redis
    redisEnabled: process.env.REDIS_ENABLED === 'true',
    redisUrl: process.env.REDIS_URL,

    // BullMQ
    bullmqEnabled: process.env.BULLMQ_ENABLED === 'true',

    // Pet Pooja POS (API: petpooja-api-docs.pdf). Everything is set per store on the store manager's Pet Pooja page and
    // saved in the database: restaurant ID, keys, staging / production server, public URL, and the store's own links.
    // Optional server-wide fallbacks only (none needed): PETPOOJA_API_BASE_URL / PETPOOJA_*_URL / PETPOOJA_ENV for a store
    // that has not chosen a server, PETPOOJA_WEBHOOK_SECRET for one app-wide set of menu / stock / store links, and
    // PUBLIC_API_URL for a store that has not saved its public URL (else the request's host).
    petpoojaApiBaseUrl: process.env.PETPOOJA_API_BASE_URL || '',
    publicApiUrl: process.env.PUBLIC_API_URL || '',

    // Cloudinary
    cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME,
    cloudinaryApiKey: process.env.CLOUDINARY_API_KEY,
    cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET,

    // Firebase / FCM
    firebaseProjectId: process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID,
    firebaseDatabaseUrl: process.env.FIREBASE_DATABASE_URL || process.env.VITE_FIREBASE_DATABASE_URL,
    firebaseServiceAccountPath: process.env.FIREBASE_SERVICE_ACCOUNT_PATH,
    firebaseServiceAccount: process.env.FIREBASE_SERVICE_ACCOUNT,
    firebaseWebApiKey: process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY,
    firebaseWebAuthDomain: process.env.FIREBASE_AUTH_DOMAIN || process.env.VITE_FIREBASE_AUTH_DOMAIN,
    firebaseWebStorageBucket: process.env.FIREBASE_STORAGE_BUCKET || process.env.VITE_FIREBASE_STORAGE_BUCKET,
    firebaseWebMessagingSenderId:
        process.env.FIREBASE_MESSAGING_SENDER_ID || process.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    firebaseWebAppId: process.env.FIREBASE_APP_ID || process.env.VITE_FIREBASE_APP_ID,
    firebaseWebMeasurementId: process.env.FIREBASE_MEASUREMENT_ID || process.env.VITE_FIREBASE_MEASUREMENT_ID,
    firebaseWebVapidKey: process.env.FIREBASE_VAPID_KEY || process.env.VITE_FIREBASE_VAPID_KEY,

    // Socket.io
    // Never '*'. Production needs FRONTEND_URL (validateConfig refuses to start without it); outside
    // production, local and private-network origins are allowed when nothing is configured.
    socketCorsOrigin: process.env.SOCKET_CORS_ORIGIN
        ? process.env.SOCKET_CORS_ORIGIN.split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean)
        : corsOrigins.length
            ? corsOrigins
            : nodeEnv === 'production'
                ? []
                : [/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/],

    // Razorpay (payments)
    razorpayKeyId: process.env.RAZORPAY_KEY_ID,
    razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET,
    razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET, // ✅ NEW

    // Email (SMTP) – for admin forgot password OTP etc.
    emailHost: process.env.EMAIL_HOST,
    emailPort: Number(process.env.EMAIL_PORT) || 587,
    emailUser: process.env.EMAIL_USER,
    emailPass: process.env.EMAIL_PASS ? String(process.env.EMAIL_PASS).replace(/\s/g, '') : '',
    emailFrom: process.env.EMAIL_FROM || process.env.EMAIL_USER || 'noreply@example.com'
};
}

export const config = buildConfig();

/**
 * Re-reads process.env into the same config object (every module that imported `config` sees the new values).
 * Used after Developer > Env Managements loads or saves database overrides.
 */
export function refreshConfig() {
    Object.assign(config, buildConfig());
    return config;
}
