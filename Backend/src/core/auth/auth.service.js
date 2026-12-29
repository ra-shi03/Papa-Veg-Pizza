import crypto from "crypto";
import ms from "ms";
import { User } from "../users/models/user.model.js";
import { Profile } from "../users/models/profile.model.js";
import { Role } from "../roles/models/role.model.js";
import { UserRole } from "../roles/models/userRole.model.js";
import { FoodAdmin } from "../admin/admin.model.js";
import { AdminResetOtp } from "../admin/adminResetOtp.model.js";

import { FoodDeliveryPartner } from "../../modules/food/delivery/models/deliveryPartner.model.js";
import { FoodFranchise } from "../../modules/food/franchise/models/franchise.model.js";
import { FoodStore } from "../../modules/food/store/models/store.model.js";
import { managerLockedOut, FRANCHISE_OFF_MESSAGE } from "../../modules/food/franchise/services/franchisePause.service.js";
import { isPlausibleFcmToken } from "../../utils/fcmToken.js";
import { StoreManager } from "../../modules/food/franchise/models/storeManager.model.js";
import { FoodReferralSettings } from "../../modules/food/admin/models/referralSettings.model.js";
import { FoodReferralLog } from "../../modules/food/admin/models/referralLog.model.js";
import { createOrUpdateOtp, verifyOtp } from "../otp/otp.service.js";
import { signAccessToken, signRefreshToken } from "./token.util.js";
import { RefreshToken } from "./models/refreshToken.model.js";
import { ValidationError, AuthError } from "./errors.js";
import { assertRegistrationOpen } from "../../modules/food/admin/services/businessSettings.service.js";
import { config } from "../../config/env.js";
import { logger } from "../../utils/logger.js";
import { sendAdminResetOtpEmail } from "../../utils/email.js";
import { assertPasswordStrength } from "../../utils/password.js";
import mongoose from "mongoose";
import { creditReferralReward } from "../../modules/food/user/services/userWallet.service.js";

const ROLES = {
  USER: "USER",

  DELIVERY_PARTNER: "DELIVERY_PARTNER",
  ADMIN: "ADMIN",
};

const normalizeAdminRole = (role) => {
  return String(role || '').trim().replace(/_/g, '-').toLowerCase();
};

// The kitchen supervisor role was removed from the order flow: those accounts are deactivated (never deleted, see
// scripts/deactivate-supervisors.js) and cannot sign in or refresh a token. Kitchen staff lost their logins too
// (2026-11-26, docs/kitchen-staff-removal.md): the store manager runs them from the store panel, their old accounts are
// switched off by scripts/convert-kitchen-staff.js, and they are told why when they try to sign in.
const ADMIN_PANEL_ROLES = new Set([
  'superadmin',
  'franchise-admin',
  'store-manager'
]);
const RETIRED_ROLE = 'kitchen-supervisor';
const RETIRED_STAFF_ROLE = 'kitchen-staff';
export const SUPERVISOR_RETIRED_MESSAGE =
  'The kitchen supervisor role is no longer used, so this account has been deactivated. Ask your store manager to add you as kitchen staff.';
export const KITCHEN_STAFF_RETIRED_MESSAGE =
  'Kitchen staff no longer sign in. Your store manager runs the kitchen, your attendance and your salary from the store panel.';
const retiredMessageOf = (role) => (role === RETIRED_ROLE ? SUPERVISOR_RETIRED_MESSAGE : role === RETIRED_STAFF_ROLE ? KITCHEN_STAFF_RETIRED_MESSAGE : null);

const toSafeImageUrl = (value) => {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (typeof value === "object") return value.url || value.secure_url || "";
  return "";
};

const sanitizeUserForAuthResponse = (userDoc = {}) => {
  const id = userDoc?._id?.toString?.() || userDoc?.id?.toString?.() || userDoc?._id || userDoc?.id || null;
  return {
    id,
    _id: id,
    name: userDoc?.name || "",
    phone: userDoc?.phone || "",
    email: userDoc?.email || "",
    role: userDoc?.role || ROLES.USER,
    isVerified: Boolean(userDoc?.isVerified),
    isActive: userDoc?.isActive !== false,
    profileImage: toSafeImageUrl(userDoc?.profileImage),
    gender: userDoc?.gender || null,
    referralCode: userDoc?.referralCode || "",
    refCode: userDoc?.referralCode || "",
    referralCount: Number(userDoc?.referralCount || 0),
    walletAmount: Number(userDoc?.walletAmount || 0),
  };
};


const sanitizeDeliveryForAuthResponse = (deliveryDoc = {}) => {
  const id =
    deliveryDoc?._id?.toString?.() ||
    deliveryDoc?.id?.toString?.() ||
    deliveryDoc?._id ||
    deliveryDoc?.id ||
    null;

  return {
    id,
    _id: id,
    name: deliveryDoc?.name || "",
    phone: deliveryDoc?.phone || "",
    email: deliveryDoc?.email || "",
    status: deliveryDoc?.status || "",
    profileImage: toSafeImageUrl(deliveryDoc?.profilePhoto),
    walletAmount: Number(deliveryDoc?.walletAmount || 0),
    refCode: deliveryDoc?.referralCode || "",
  };
};

const sanitizeAdminForAuthResponse = (adminDoc = {}) => {
  const id = adminDoc?._id?.toString?.() || adminDoc?.id?.toString?.() || adminDoc?._id || adminDoc?.id || null;
  return {
    id,
    _id: id,
    name: adminDoc?.name || "",
    email: adminDoc?.email || "",
    role: adminDoc?.role || "superadmin",
    storeId: adminDoc?.storeId || null,
    franchiseId: adminDoc?.franchiseId || null,
    permissions: adminDoc?.permissions || []
  };
};

export const requestUserOtp = async (phone) => {
  if (!phone) {
    throw new ValidationError("Phone is required");
  }

  const otp = await createOrUpdateOtp(phone);
  // Never in the response in production, even with the temporary default-OTP switch on.
  const shouldExposeOtp = config.nodeEnv !== "production";
  return shouldExposeOtp ? { otp } : {};
};

export const isCustomerProfileComplete = (profile) => {
  return Boolean(profile && profile.firstName && profile.lastName && profile.email);
};

export const verifyUserOtpAndLogin = async (
  phone,
  otp,
  ref,
  fcmToken,
  platform,
  name,
) => {
  const normalizedMobile = String(phone).replace(/\D/g, "");
  
  const result = await verifyOtp(normalizedMobile, otp);

  if (!result.valid) {
    throw new AuthError(result.reason || "OTP verification failed");
  }

  return signInCustomerByMobile(normalizedMobile, { fcmToken, platform });
};

/**
 * Signs in (or signs up) the customer who owns a phone number the server has ALREADY verified: by OTP, or by Truecaller.
 * Never call it with a number that was only claimed by the caller.
 * `profileSeed` (first / last name from Truecaller) only fills a profile that has no name yet.
 */
export const signInCustomerByMobile = async (normalizedMobile, { fcmToken, platform, profileSeed } = {}) => {
  let userDoc = await User.findOne({ mobile: normalizedMobile });
  let isNewUser = false;

  if (!userDoc) {
    // Toggle Management: the super admin can pause new customer sign-ups (existing customers still sign in)
    await assertRegistrationOpen('customer');
    isNewUser = true;
    let customerRole = await Role.findOne({ code: 'CUSTOMER' });
    if (!customerRole) {
      customerRole = await Role.create({ code: 'CUSTOMER', name: 'Customer', description: 'Regular customer', isSystemRole: true });
    }

    userDoc = await User.create({
      mobile: normalizedMobile,
      loginType: "OTP",
      primaryRole: customerRole._id,
      mobileVerified: true,
      isActive: true,
    });
    
    await UserRole.create({
      userId: userDoc._id,
      roleId: customerRole._id,
      status: 'ACTIVE'
    });
  } else {
    if (!userDoc.mobileVerified) {
      userDoc.mobileVerified = true;
    }
  }

  if (userDoc.isActive === false) {
    throw new AuthError("Your account has been deactivated. Please contact support.");
  }

  userDoc.lastLoginAt = new Date();

  if (isPlausibleFcmToken(fcmToken)) {
    if (platform === "mobile") {
      if (!userDoc.fcmTokenMobile) userDoc.fcmTokenMobile = [];
      if (!userDoc.fcmTokenMobile.includes(fcmToken)) {
        userDoc.fcmTokenMobile.push(fcmToken);
      }
    } else {
      if (!userDoc.fcmTokens) userDoc.fcmTokens = [];
      if (!userDoc.fcmTokens.includes(fcmToken)) {
        userDoc.fcmTokens.push(fcmToken);
      }
    }
  }

  await userDoc.save();

  let profileDoc = await Profile.findOne({ userId: userDoc._id });
  if (!profileDoc) {
    profileDoc = await Profile.create({
      userId: userDoc._id,
      profileCompleted: false
    });
  }

  if (profileSeed && !profileDoc.firstName && profileSeed.firstName) {
    profileDoc.firstName = String(profileSeed.firstName).trim().slice(0, 60);
    if (!profileDoc.lastName && profileSeed.lastName) profileDoc.lastName = String(profileSeed.lastName).trim().slice(0, 60);
    await profileDoc.save();
  }

  const complete = isCustomerProfileComplete(profileDoc);
  if (profileDoc.profileCompleted !== complete) {
    profileDoc.profileCompleted = complete;
    if (complete && !profileDoc.profileCompletedAt) {
      profileDoc.profileCompletedAt = new Date();
    }
    await profileDoc.save();
  }

  const nextStep = complete ? "HOME" : "PROFILE";

  const user = userDoc.toObject();
  const payload = { userId: user._id.toString(), role: "CUSTOMER" };

  const accessToken = signAccessToken(payload);
  const rawRefreshToken = signRefreshToken(payload);
  const tokenHash = RefreshToken.hashToken(rawRefreshToken);

  const ttlMs = ms(config.jwtRefreshExpiresIn || "7d");
  const expiresAt = new Date(Date.now() + ttlMs);

  await RefreshToken.create({
    userId: user._id,
    tokenHash,
    expiresAt,
  });

  await RefreshToken.trimSessions(user._id, 3);

  return {
    accessToken,
    refreshToken: rawRefreshToken,
    user: {
      id: user._id.toString(),
      mobile: user.mobile,
      primaryRole: "CUSTOMER",
      profileCompleted: profileDoc.profileCompleted,
      name: profileDoc.firstName || ""
    },
    profile: {
      id: profileDoc._id.toString(),
      firstName: profileDoc.firstName || "",
      lastName: profileDoc.lastName || "",
      email: profileDoc.email || "",
      profileCompleted: profileDoc.profileCompleted
    },
    nextStep,
    isNewUser,
  };
};
/** Normalized admin-panel role of a user (primaryRole populated), or null if not an admin-panel role. */
const adminRoleOf = (user) => {
  let role = normalizeAdminRole(user?.primaryRole?.code);
  // Normalize SUPER_ADMIN -> superadmin
  if (role === 'super-admin' || role === 'super_admin') role = 'superadmin';
  return ADMIN_PANEL_ROLES.has(role) ? role : null;
};

/**
 * Franchise/store scope of an admin-panel account, read fresh from the DB (userRoles, then the
 * staff record). Used at login and again on every token refresh, so a role or scope change takes
 * effect on the next refresh instead of lasting until the old token expires.
 */
const resolveAdminScope = async (user, role) => {
  const activeUserRole = await UserRole.findOne({
    userId: user._id,
    roleId: user.primaryRole._id,
    status: 'ACTIVE'
  }).lean();

  let storeId = activeUserRole?.storeId?.toString() || null;
  let franchiseId = activeUserRole?.franchiseId?.toString() || null;
  let storeName = null;

  // Normalize role to UPPER_SNAKE_CASE (handles kitchen-staff, KITCHEN_STAFF, kitchen_staff etc.)
  const normalizedLoginRole = role ? role.toUpperCase().replace(/-/g, '_') : '';
  const normalizedPrimaryCode = user.primaryRole?.code ? user.primaryRole.code.toUpperCase().replace(/-/g, '_') : '';

  if (['STORE_MANAGER', 'KITCHEN_STAFF'].includes(normalizedLoginRole) ||
      ['STORE_MANAGER', 'KITCHEN_STAFF'].includes(normalizedPrimaryCode)) {
    // Try userId first, then email. Never query by a missing email: `{ email: undefined }`
    // is dropped by Mongoose and the filter would match an arbitrary staff record.
    const identity = [{ userId: user._id }];
    if (user.email) identity.push({ email: user.email });
    const staffRecord = await StoreManager.findOne({ $or: identity }).lean();
    if (staffRecord) {
      if (staffRecord.storeId && !storeId) storeId = staffRecord.storeId.toString();
      if (staffRecord.franchiseId && !franchiseId) franchiseId = staffRecord.franchiseId.toString();
      if (staffRecord.storeName) storeName = staffRecord.storeName;
    }
  }

  return { storeId, franchiseId, storeName };
};

export const adminLogin = async ({ email, mobile, password } = {}, allowedRoles = null) => {
  if ((!email && !mobile) || !password) {
    throw new ValidationError("Email/mobile and password are required");
  }

  const normalizedEmail  = typeof email  === "string" ? email.trim().toLowerCase()    : "";
  const normalizedMobile = typeof mobile === "string" ? mobile.replace(/\D/g, "") : "";
  const filters = [];
  if (normalizedEmail)  filters.push({ email: normalizedEmail });
  if (normalizedMobile) filters.push({ mobile: normalizedMobile });

  const user = await User.findOne(
    filters.length > 1 ? { $or: filters } : filters[0],
    null,
    { lean: false }
  ).populate('primaryRole');

  if (!user) throw new AuthError("Invalid credentials");

  // Account state checks. A former kitchen supervisor (deactivated by the migration) is told why, but only once the
  // password is right, so the message does not reveal which emails belong to such accounts.
  const retiredMessage = retiredMessageOf(normalizeAdminRole(user.primaryRole?.code));
  if (user.isDeleted === true)                      throw new AuthError("Account not found");
  if (!retiredMessage && (user.isActive === false || user.isBlocked === true)) throw new AuthError("Your account is inactive. Please contact support.");
  if (user.isLocked && user.isLocked())             throw new AuthError("Too many failed attempts. Account locked for 30 minutes.");

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    // Increment failed attempts (with auto-lockout after 5 fails)
    await user.incrementFailedLogin();
    throw new AuthError("Invalid credentials");
  }

  // Reset failed attempts on successful login
  await user.resetFailedLogin();

  if (retiredMessage) throw new AuthError(retiredMessage);

  if (!user.primaryRole) {
    throw new AuthError("This account has no roles assigned. Contact Super Admin.");
  }

  const role = adminRoleOf(user);
  if (!role) {
    throw new AuthError("This account is not allowed to access admin panels");
  }

  if (allowedRoles && !allowedRoles.includes(role)) {
    throw new AuthError("Access denied: Insufficient permissions for this portal");
  }

  // Franchise + store scope for the JWT (context-aware payload), read from the DB
  const scope = await resolveAdminScope(user, role);
  let storeId = scope.storeId;
  let franchiseId = scope.franchiseId;
  let storeName = scope.storeName;
  if (role === 'store-manager' && await managerLockedOut(storeId)) throw new AuthError(FRANCHISE_OFF_MESSAGE);
  let storeCode = null;

  // If storeId is available (from UserRole or StoreManager), always fetch fresh store name
  if (storeId && !storeName) {
    try {
      const storeDoc = await FoodStore.findById(storeId).lean();
      if (storeDoc) {
        storeName = storeDoc.storeName || storeDoc.name || null;
        if (!storeCode) storeCode = storeDoc.code || null;
      }
    } catch (e) {
      // ignore
    }
  }

  let franchiseName = null;
  if (franchiseId) {
    try {
      const franchiseDoc = await FoodFranchise.findById(franchiseId).lean();
      if (franchiseDoc) {
        franchiseName = franchiseDoc.name || franchiseDoc.companyName || null;
      }
    } catch (e) {
      // ignore
    }
  }

  const jwtPayload = {
    userId:      user._id.toString(),
    role,
    franchiseId,
    storeId,
  };

  const accessToken     = signAccessToken(jwtPayload);
  const rawRefreshToken = signRefreshToken(jwtPayload);
  const tokenHash       = RefreshToken.hashToken(rawRefreshToken);

  const ttlMs     = ms(config.jwtRefreshExpiresIn || "7d");
  const expiresAt = new Date(Date.now() + ttlMs);

  await RefreshToken.create({
    userId: user._id,
    tokenHash,
    expiresAt,
  });

  // Limit active sessions (max 3 per user)
  await RefreshToken.trimSessions(user._id, 3);

  user.lastLoginAt = new Date();
  await user.save();

  const profile = await Profile.findOne({ userId: user._id }).lean();

  const userResponse = {
    id:          user._id,
    _id:         user._id,
    name:        profile ? `${profile.firstName || ''} ${profile.lastName || ''}`.trim() : user.name || "",
    email:       user.email,
    mobile:      user.mobile,
    role,
    franchiseId: jwtPayload.franchiseId,
    franchiseName,
    storeId:     jwtPayload.storeId,
    storeName,
    storeCode,
  };

  return { accessToken, refreshToken: rawRefreshToken, user: userResponse };
};


export const requestDeliveryOtp = async (phone) => {
  if (!phone) {
    throw new ValidationError("Phone is required");
  }
  const otp = await createOrUpdateOtp(phone);
  // Never in the response in production, even with the temporary default-OTP switch on.
  const shouldExposeOtp = config.nodeEnv !== "production";
  return shouldExposeOtp ? { otp } : {};
};

const normalizePhoneForDelivery = (phone) => {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits.slice(-10) || null;
};

export const verifyDeliveryOtpAndLogin = async (phone, otp, fcmToken, platform) => {
  const result = await verifyOtp(phone, otp);
  if (!result.valid) {
    throw new AuthError(result.reason || "OTP verification failed");
  }

  const normalized = normalizePhoneForDelivery(phone);
  if (!normalized) {
    return { needsRegistration: true, phone };
  }

  const deliveryPartner = await FoodDeliveryPartner.findOne({
    $or: [
      { phone: normalized },
      { phone: { $regex: new RegExp(normalized + "$") } },
    ],
  });

  if (!deliveryPartner) {
    return { needsRegistration: true, phone };
  }

  // Update FCM token if provided - CRITICAL: do this BEFORE returning pendingApproval
  // so we can notify them when approved.
  if (isPlausibleFcmToken(fcmToken)) {
    let isModified = false;
    if (platform === "mobile") {
      if (!deliveryPartner.fcmTokenMobile) deliveryPartner.fcmTokenMobile = [];
      if (!deliveryPartner.fcmTokenMobile.includes(fcmToken)) {
        deliveryPartner.fcmTokenMobile.push(fcmToken);
        isModified = true;
      }
    } else {
      if (!deliveryPartner.fcmTokens) deliveryPartner.fcmTokens = [];
      if (!deliveryPartner.fcmTokens.includes(fcmToken)) {
        deliveryPartner.fcmTokens.push(fcmToken);
        isModified = true;
      }
    }
    if (isModified) {
      await deliveryPartner.save();
    }
  }

  if (deliveryPartner.status && deliveryPartner.status !== "approved") {
    const isRejected = deliveryPartner.status === "rejected";
    // applied again after a rejection: say so, with the reason they were given last time
    const lastRejection = deliveryPartner.status === "pending"
      ? (deliveryPartner.approvalHistory || []).filter((h) => h.action === "rejected").at(-1)
      : null;
    return {
      pendingApproval: true,
      isRejected,
      rejectionReason: isRejected ? deliveryPartner.rejectionReason : null,
      message:
        isRejected
          ? (deliveryPartner.rejectionReason 
              ? `Your account was rejected: ${deliveryPartner.rejectionReason}`
              : "Your delivery account was not approved. Please contact support.")
          : lastRejection
            ? `Your new application is pending admin verification. You will be notified once approved.${lastRejection.reason ? ` Your last application was rejected: ${lastRejection.reason}` : ""}`
            : "Your account is pending admin verification. You will be notified once approved.",
    };
  }

  const payload = {
    userId: deliveryPartner._id.toString(),
    role: ROLES.DELIVERY_PARTNER,
  };
  const accessToken = signAccessToken(payload);
  const rawRefreshToken = signRefreshToken(payload);
  const tokenHash = RefreshToken.hashToken(rawRefreshToken);
  const ttlMs = ms(config.jwtRefreshExpiresIn || "7d");
  const expiresAt = new Date(Date.now() + ttlMs);
  await RefreshToken.create({
    userId: deliveryPartner._id,
    tokenHash: tokenHash,
    expiresAt,
  });

  // Limit active sessions (max 3 per user)
  await RefreshToken.trimSessions(deliveryPartner._id, 3);

  return {
    token: accessToken,
    accessToken,
    refreshToken: rawRefreshToken,
    user: sanitizeDeliveryForAuthResponse(
      deliveryPartner?.toObject?.() || deliveryPartner,
    ),
    needsRegistration: false,
  };
};

export const logout = async (refreshToken, fcmToken, platform) => {
  if (!refreshToken) {
    throw new ValidationError("Refresh token is required");
  }

  // 1. Remove specific FCM token from ALL collections if provided
  if (fcmToken) {
    console.log(`[FCM-Logout] Starting logout-driven token removal: platform=${platform}, tokenPreview=${fcmToken?.slice(0, 10)}...`);
    
    // We try to remove the token from all 4 possible models regardless of the user ID, 
    // ensuring no stale connections are left across any role or app the user was logged into.
    const field = platform === "mobile" ? "fcmTokenMobile" : "fcmTokens";
    const models = [User, FoodDeliveryPartner, FoodAdmin];
    
    try {
      await Promise.all(
        models.map((model) =>
          model.updateMany(
            { [field]: fcmToken },
            { $pull: { [field]: fcmToken } },
          ),
        ),
      );
      console.log("[FCM-Logout] Token removed from all collections successfully");
    } catch (err) {
      logger.warn({ err }, "Failed to remove FCM token from all collections during logout");
    }
  }

  // 2. Invalidate the refresh token (standard logout procedure)
  // Delete by hash — we never store raw tokens
  const tokenHash = RefreshToken.hashToken(refreshToken);
  const deleted = await RefreshToken.deleteOne({ tokenHash });
  return { invalidated: deleted.deletedCount > 0 };
};

export const getProfile = async (userId, role, jwtStoreId = null) => {
  if (!userId || !role) {
    throw new AuthError("Invalid token payload");
  }
  let profile = null;
  const id = userId;

  if (ADMIN_PANEL_ROLES.has(role) || role === ROLES.ADMIN) {
    const user = await User.findById(id).populate('primaryRole').lean();
    if (user) {
      const userProfile = await Profile.findOne({ userId: id }).lean();
      
      // Query UserRole without roleId restriction (primaryRole may be null for kitchen staff)
      const activeUserRole = await UserRole.findOne({
        userId: user._id,
        status: 'ACTIVE'
      }).lean();

      let storeManagerData = null;
      let storeName = null;
      let storeCode = null;
      let franchiseName = null;
      let reportingManagerName = null;
      let fId = null;
      let resolvedStoreId = null;
      let resolvedFranchiseId = null;
      let storeAddress = null;

      const normalizedRole = role ? role.toUpperCase().replace(/-/g, '_') : '';
      const normalizedPrimaryRole = user.primaryRole?.code ? user.primaryRole.code.toUpperCase().replace(/-/g, '_') : '';
      const STORE_ROLES = ['STORE_MANAGER', 'KITCHEN_STAFF'];

      if (STORE_ROLES.includes(normalizedRole) || STORE_ROLES.includes(normalizedPrimaryRole)) {
          // Try by userId or email
          storeManagerData = await StoreManager.findOne({
            $or: [{ userId: user._id }, { email: user.email }],
            status: { $ne: 'DELETED' }
          }).lean();

          // Resolve IDs (prioritize DB over JWT to prevent stale tokens)
          resolvedStoreId = storeManagerData?.storeId?.toString() || activeUserRole?.storeId?.toString() || jwtStoreId || null;
          resolvedFranchiseId = storeManagerData?.franchiseId?.toString() || activeUserRole?.franchiseId?.toString() || null;
          
          reportingManagerName = storeManagerData?.reportingManager || null;
          let storeDoc = null;

          if (resolvedStoreId) {
             storeDoc = await FoodStore.findById(resolvedStoreId).lean();
             if (storeDoc) {
                 storeName = storeDoc.storeName || storeDoc.name || null;
                 storeCode = storeDoc.code || null;
                 storeAddress = storeDoc.address || null;
             }

             // Get Store Manager as reporting manager and fallback for storeName if needed
             if (!reportingManagerName || !storeName) {
                 const manager = await StoreManager.findOne({
                     storeId: resolvedStoreId,
                     $or: [
                        { role: { $in: ['STORE_MANAGER', 'store-manager', 'Store Manager'] } },
                        { role: { $exists: false } },
                        { role: null }
                     ]
                 }).lean();
                 if (manager) {
                     if (!reportingManagerName) reportingManagerName = manager.name;
                     if (!storeName) storeName = manager.storeName || manager.storeName;
                     // Also grab franchiseName if manager has it (just in case)
                     if (!franchiseName && manager.franchiseName) franchiseName = manager.franchiseName;
                 }
             }
          }

          fId = storeDoc?.franchiseId || resolvedFranchiseId;
          if (fId) {
             const franchiseDoc = await FoodFranchise.findById(fId).lean();
             if (franchiseDoc) {
                 franchiseName = franchiseDoc.name || franchiseDoc.companyName || franchiseName;
             }
          }
      }

      profile = {
        id: user._id,
        name: userProfile && userProfile.firstName ? `${userProfile.firstName} ${userProfile.lastName || ''}`.trim() : user.name || "",
        email: user.email,
        mobile: user.mobile,
        role: role,
        franchiseId: fId?.toString() || resolvedFranchiseId || null,
        storeId: resolvedStoreId || null,
        storeCode: storeCode,
        storeName: storeName || storeManagerData?.storeName || null,
        storeAddress: storeAddress || storeManagerData?.storeAddress || null,
        franchiseName: franchiseName,
        employeeCode: storeManagerData?.employeeCode || null,
        joinedDate: storeManagerData?.joinedDate || null,
        reportingManager: reportingManagerName,
        lastLoginAt: storeManagerData?.lastLoginAt || user.lastLoginAt || null,
        status: storeManagerData?.status || "Active",
        personalDetails: storeManagerData?.personalDetails || userProfile?.personalDetails || null,
        preferences: userProfile?.preferences || null,
        createdAt: userProfile?.createdAt || user.createdAt || null,
        updatedAt: userProfile?.updatedAt || user.updatedAt || null,
        profileImage: storeManagerData?.profileImage || userProfile?.profileImage || user.profileImage || null,
      };
    }
  } else {
    switch (role) {
      case ROLES.USER:
      case "CUSTOMER": {
        const userDoc = await User.findById(id).lean();
        if (userDoc) {
           const profileDoc = await Profile.findOne({ userId: id }).lean();
           profile = {
             ...userDoc,
             name: [profileDoc?.firstName, profileDoc?.lastName].filter(Boolean).join(' ').trim(),
             phone: userDoc.mobile || null,
             firstName: profileDoc?.firstName || null,
             lastName: profileDoc?.lastName || null,
             email: profileDoc?.email || userDoc.email || null,
             profileCompleted: profileDoc?.profileCompleted || false,
             profileCompletedAt: profileDoc?.profileCompletedAt || null,
             profilePhoto: profileDoc?.profilePhoto || null,
             gender: profileDoc?.gender || null,
             dob: profileDoc?.dob || null
           };
        }
        break;
      }

    case ROLES.DELIVERY_PARTNER: {
      const partner = await FoodDeliveryPartner.findById(id).lean();
      if (!partner) break;
      const deliveryId = partner._id
        ? `DP-${partner._id.toString().slice(-8).toUpperCase()}`
        : null;
      profile = {
        ...partner,
        email: partner.email || null,
        deliveryId,
        status: partner.status === "rejected" ? "blocked" : partner.status,
        profileImage: partner.profilePhoto
          ? { url: partner.profilePhoto }
          : null,
        documents: {
          aadhar:
            partner.aadharPhoto || partner.aadharNumber
              ? {
                  number: partner.aadharNumber || null,
                  document: partner.aadharPhoto || null,
                }
              : null,
          pan:
            partner.panPhoto || partner.panNumber
              ? {
                  number: partner.panNumber || null,
                  document: partner.panPhoto || null,
                }
              : null,
          drivingLicense: partner.drivingLicensePhoto || partner.drivingLicenseNumber
            ? {
                number: partner.drivingLicenseNumber || null,
                document: partner.drivingLicensePhoto || null,
              }
            : null,
          bankDetails:
            partner.bankAccountHolderName ||
            partner.bankAccountNumber ||
            partner.bankIfscCode ||
            partner.bankName ||
            partner.upiId ||
            partner.upiQrCode
              ? {
                  accountHolderName: partner.bankAccountHolderName || null,
                  accountNumber: partner.bankAccountNumber || null,
                  ifscCode: partner.bankIfscCode || null,
                  bankName: partner.bankName || null,
                  upiId: partner.upiId || null,
                  upiQrCode: partner.upiQrCode || null,
                }
              : null,
        },
        location:
          partner.address || partner.city || partner.state
            ? {
                addressLine1: partner.address,
                city: partner.city,
                state: partner.state,
              }
            : null,
        vehicle:
          partner.vehicleType || partner.vehicleName || partner.vehicleNumber
            ? {
                type: partner.vehicleType,
                brand: partner.vehicleName,
                model: partner.vehicleName,
                number: partner.vehicleNumber,
              }
            : null,
      };
      break;
    }
    default:
      throw new AuthError("Unknown role");
  }
  } // End of else block

  if (!profile) {
    throw new AuthError("Profile not found");
  }
  return { user: profile };
};

const ADMIN_SERVICES_ALLOWED = ["food", "quickCommerce", "taxi"];

/** Update admin profile (name, email, phone, profileImage). Only for ADMIN role. */
export const updateAdminProfile = async (userId, body) => {
  if (!userId) {
    throw new AuthError("Invalid token payload");
  }
  const admin = await User.findById(userId);
  if (!admin) {
    throw new AuthError("Profile not found");
  }
  if (body.name !== undefined) admin.name = String(body.name || "").trim();
  if (body.email !== undefined) {
    const normalizedEmail = String(body.email || "")
      .trim()
      .toLowerCase();
    if (!normalizedEmail) {
      throw new ValidationError("Email is required");
    }
    if (normalizedEmail !== admin.email) {
      const duplicateAdmin = await User.findOne({
        _id: { $ne: admin._id },
        email: normalizedEmail,
      })
        .select("_id")
        .lean();
      if (duplicateAdmin) {
        throw new ValidationError("Email is already in use");
      }
    }
    admin.email = normalizedEmail;
  }
  if (body.phone !== undefined) admin.phone = String(body.phone || "").trim();
  if (body.profileImage !== undefined)
    admin.profileImage = String(body.profileImage || "").trim();
  // Normalize servicesAccess so legacy values (e.g. 'zomato') don't fail schema validation on save
  if (Array.isArray(admin.servicesAccess)) {
    const valid = admin.servicesAccess.filter((s) =>
      ADMIN_SERVICES_ALLOWED.includes(s),
    );
    admin.servicesAccess = valid.length ? valid : ["food"];
  } else {
    admin.servicesAccess = ["food"];
  }

  // Upsert Profile fields
  const profileUpdates = {};
  const profileKeys = ['alternatePhone', 'addressLine1', 'addressLine2', 'city', 'state', 'country', 'pincode', 'language', 'timezone', 'preferences'];
  for (const key of profileKeys) {
      if (body[key] !== undefined) {
          profileUpdates[key] = body[key];
      }
  }
  if (body.gender !== undefined) {
    const gender = String(body.gender || '').trim().toUpperCase();
    if (gender && !['MALE', 'FEMALE', 'OTHER'].includes(gender)) throw new ValidationError('Gender must be Male, Female or Other');
    profileUpdates.gender = gender || null;   // left empty: not given
  }
  if (body.dateOfBirth !== undefined) {
    const d = new Date(`${String(body.dateOfBirth)}T00:00:00.000Z`);
    profileUpdates.dob = Number.isNaN(d.getTime()) ? null : d;
  }
  if (body.name !== undefined) {
      const parts = String(body.name || '').trim().split(' ');
      profileUpdates.firstName = parts[0] || '';
      profileUpdates.lastName = parts.slice(1).join(' ') || '';
  }

  let userProfile = await Profile.findOne({ userId });
  if (!userProfile) {
      userProfile = new Profile({ userId, ...profileUpdates });
  } else {
      Object.assign(userProfile, profileUpdates);
  }
  await userProfile.save();

  // If the user has a franchise, update its address fields so superadmin sees it
  const franchiseUpdates = {};
  if (body.addressLine1 !== undefined) franchiseUpdates.address = body.addressLine1;
  if (body.city !== undefined) franchiseUpdates.city = body.city;
  if (body.state !== undefined) franchiseUpdates.state = body.state;
  if (body.pincode !== undefined) franchiseUpdates.pincode = body.pincode;
  if (body.alternatePhone !== undefined) franchiseUpdates.alternatePhone = body.alternatePhone;
  if (body.gender !== undefined) franchiseUpdates.gender = body.gender;
  if (body.dateOfBirth !== undefined) {
    const d = new Date(`${String(body.dateOfBirth)}T00:00:00.000Z`);
    franchiseUpdates.dob = Number.isNaN(d.getTime()) ? null : d;
  }
  
  if (Object.keys(franchiseUpdates).length > 0) {
      await FoodFranchise.updateOne({ ownerUserId: userId }, { $set: franchiseUpdates });
  }

  await admin.save();
  const profile = admin.toObject();
  delete profile.password;
  return { user: { ...profile, ...userProfile.toObject() } };
};

/** Change admin password. Only for ADMIN role. */
export const changeAdminPassword = async (
  userId,
  currentPassword,
  newPassword,
) => {
  if (!userId) {
    throw new AuthError("Invalid token payload");
  }
  const admin = await User.findById(userId);
  if (!admin) {
    throw new AuthError("Profile not found");
  }
  const isMatch = await admin.comparePassword(currentPassword);
  if (!isMatch) {
    throw new AuthError("Current password is incorrect");
  }
  assertPasswordStrength(newPassword, "New password");

  // The User pre-save hook hashes it.
  admin.password = newPassword;
  await admin.save();

  try {
    const { notifyAdminsSafely } = await import("../../core/notifications/firebase.service.js");
    void notifyAdminsSafely({
      title: "Security Alert: Password Changed 🔐",
      body: `The password for admin account ${admin.email} has been changed. If this was not you, please contact support immediately.`,
      data: {
        type: "security_alert",
        subType: "password_change",
        email: admin.email
      }
    });
  } catch (e) {
    console.error("Failed to notify admins of password change:", e);
  }

  return { success: true };
};

/** Admin-panel account (User with an admin-panel primary role) for an email, or null. */
const findAdminUserByEmail = async (normalizedEmail) => {
  const user = await User.findOne({ email: normalizedEmail, isDeleted: { $ne: true } }).populate("primaryRole");
  return user && adminRoleOf(user) ? user : null;
};

/** Admin forgot password: request OTP. Only accepts email that is registered as admin. */
export const requestAdminForgotPasswordOtp = async (email) => {
  const normalizedEmail = String(email || "")
    .trim()
    .toLowerCase();
  if (!normalizedEmail) {
    throw new ValidationError("Email is required");
  }

  const admin = await findAdminUserByEmail(normalizedEmail);
  if (!admin || admin.isActive === false || admin.isBlocked === true) {
    throw new AuthError("This email is not registered as an admin account.");
  }

  const otp = config.useDefaultOtp
    ? "123456"
    : String(crypto.randomInt(100000, 999999));
  const ttlMs = (config.otpExpiryMinutes || 10) * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs);

  await AdminResetOtp.findOneAndUpdate(
    { email: normalizedEmail },
    { otp, expiresAt, attempts: 0 },
    { upsert: true, new: true },
  );

  if (config.useDefaultOtp) {
    logger.info(`Admin reset OTP for ${normalizedEmail}: ${otp}`);
  }

  const sent = await sendAdminResetOtpEmail(normalizedEmail, otp);
  if (!sent && !config.useDefaultOtp) {
    logger.warn(
      `Admin OTP not sent by email to ${normalizedEmail}; check SMTP config.`,
    );
  }

  return {
    success: true,
    message: "If this email is registered, you will receive an OTP shortly.",
  };
};

/** Admin forgot password: verify OTP and set new password in one call. */
export const resetAdminPasswordWithOtp = async (email, otp, newPassword) => {
  const normalizedEmail = String(email || "")
    .trim()
    .toLowerCase();
  const otpStr = String(otp || "").replace(/\D/g, "");
  if (!normalizedEmail || !otpStr) {
    throw new ValidationError("Email and OTP are required");
  }
  assertPasswordStrength(newPassword, "New password");

  const record = await AdminResetOtp.findOne({ email: normalizedEmail });
  if (!record) {
    throw new AuthError("OTP not found or expired. Please request a new code.");
  }
  if (record.expiresAt < new Date()) {
    await record.deleteOne();
    throw new AuthError("OTP has expired. Please request a new code.");
  }
  if (record.attempts >= (config.otpMaxAttempts || 5)) {
    throw new AuthError("Too many attempts. Please request a new code.");
  }
  record.attempts += 1;
  if (record.otp !== otpStr) {
    await record.save();
    throw new AuthError("Invalid OTP.");
  }

  const admin = await findAdminUserByEmail(normalizedEmail);
  if (!admin || admin.isActive === false || admin.isBlocked === true) {
    await record.deleteOne();
    throw new AuthError("Account not found.");
  }

  // The User pre-save hook hashes it. A reset also clears any lockout and signs the account out
  // everywhere: existing refresh tokens are revoked.
  admin.password = newPassword;
  admin.failedLoginAttempts = 0;
  admin.lockUntil = null;
  await admin.save();
  await RefreshToken.deleteMany({ userId: admin._id });
  await record.deleteOne();

  try {
    const { notifyAdminsSafely } = await import("../../core/notifications/firebase.service.js");
    void notifyAdminsSafely({
      title: "Security Alert: Password Reset Successful 🔐",
      body: `The password for admin account ${admin.email} has been reset via OTP.`,
      data: {
        type: "security_alert",
        subType: "password_reset",
        email: admin.email
      }
    });
  } catch (e) {
    console.error("Failed to notify admins of password reset:", e);
  }

  return { success: true, message: "Password reset successfully." };
};

// After a refresh the previous refresh token stays valid for this long (parallel refreshes).
const REFRESH_REUSE_GRACE_MS = 30 * 1000;
// Live sessions (devices) per account; rotated tokens are kept separately for replay detection.
const MAX_REFRESH_SESSIONS_PER_USER = 3;

export const refreshAccessToken = async (token) => {
  if (!token) {
    throw new ValidationError("Refresh token is required");
  }

  // Look up by hash — DB never stores raw tokens
  const stored = await RefreshToken.findByRawToken(token);
  if (!stored || stored.expiresAt <= new Date()) {
    throw new AuthError("Invalid or expired refresh token");
  }

  // Reuse detection. A token that was already exchanged is only good for the short grace window (parallel
  // tabs). Presenting it later means someone kept a copy: end the whole session family, so the attacker's
  // newest token dies too and the real user has to log in again.
  const familyId = stored.familyId || String(stored._id);
  if (stored.rotatedAt && Date.now() - stored.rotatedAt.getTime() > REFRESH_REUSE_GRACE_MS) {
    await RefreshToken.deleteMany({ userId: stored.userId, $or: [{ familyId }, { _id: stored._id }] });
    logger.warn(`Refresh token reuse detected for user ${stored.userId}; session family ${familyId} revoked`);
    throw new AuthError("Your session is no longer valid. Please log in again.");
  }

  const jwt = await import("jsonwebtoken");
  let payload;
  try {
    payload = jwt.default.verify(token, config.jwtRefreshSecret);
  } catch {
    // Token is invalid or expired — remove stale record
    await RefreshToken.deleteOne({ _id: stored._id });
    throw new AuthError("Refresh token has expired. Please log in again.");
  }

  // Re-read the account, its role and its franchise/store scope from the DB on every refresh.
  // The claims inside the old token are never copied into the new one, so a deactivated account,
  // a changed role or a re-assigned store takes effect at the next refresh.
  const revoke = async (message) => {
    await RefreshToken.deleteOne({ _id: stored._id });
    throw new AuthError(message);
  };
  const tokenKind = normalizeAdminRole(payload.role);
  let newPayload;

  if (payload.role === ROLES.DELIVERY_PARTNER) {
    const partner = await FoodDeliveryPartner.findById(payload.userId).select("status").lean();
    if (!partner || (partner.status && partner.status !== "approved")) {
      await revoke("Account is deactivated. Please contact support.");
    }
    newPayload = { userId: String(payload.userId), role: ROLES.DELIVERY_PARTNER };
  } else {
    const u = await User.findById(payload.userId).populate("primaryRole").lean();
    if (!u || u.isActive === false || u.isBlocked === true || u.isDeleted === true) {
      await revoke("Account is deactivated. Please contact support.");
    }
    const retired = retiredMessageOf(tokenKind) || retiredMessageOf(normalizeAdminRole(u?.primaryRole?.code));
    if (retired) {
      await revoke(retired);
    }
    if (ADMIN_PANEL_ROLES.has(tokenKind)) {
      const adminRole = adminRoleOf(u);
      if (!adminRole) await revoke("Access has been revoked. Please log in again.");
      const scope = await resolveAdminScope(u, adminRole);
      if (adminRole === 'store-manager' && await managerLockedOut(scope.storeId)) await revoke(FRANCHISE_OFF_MESSAGE);
      newPayload = {
        userId: String(u._id),
        role: adminRole,
        franchiseId: scope.franchiseId,
        storeId: scope.storeId,
      };
    } else if (["customer", "user"].includes(tokenKind)) {
      newPayload = { userId: String(u._id), role: "CUSTOMER" };
    } else {
      await revoke("Invalid refresh token. Please log in again.");
    }
  }

  // Rotate: issue a new refresh token and let the old one expire shortly. The short overlap
  // keeps parallel requests / tabs that refresh at the same moment from logging the user out.
  const newRefreshToken = signRefreshToken(newPayload);
  const ttlMs = ms(config.jwtRefreshExpiresIn || "7d");
  await RefreshToken.create({
    userId: stored.userId,
    tokenHash: RefreshToken.hashToken(newRefreshToken),
    deviceId: stored.deviceId,
    familyId,
    expiresAt: new Date(Date.now() + ttlMs),
  });
  // Mark the old token as exchanged (the first time only, so the grace window is measured from then). It is kept,
  // not shortened, so a later replay can be told apart from an unknown token.
  await RefreshToken.updateOne(
    { _id: stored._id, rotatedAt: null },
    { $set: { rotatedAt: new Date(), familyId } },
  );

  await RefreshToken.trimSessions(stored.userId, MAX_REFRESH_SESSIONS_PER_USER);

  return { accessToken: signAccessToken(newPayload), refreshToken: newRefreshToken };
};

export const updatePersonalProfile = async (userId, updateData) => {
  const user = await User.findById(userId).populate("primaryRole");
  if (!user) throw new AuthError("User not found");

  if (user.primaryRole && user.primaryRole.code === 'CUSTOMER') {
    let profile = await Profile.findOne({ userId });
    if (!profile) {
      profile = new Profile({ userId });
    }
    
    if (updateData.firstName !== undefined) profile.firstName = updateData.firstName;
    if (updateData.lastName !== undefined) profile.lastName = updateData.lastName;
    if (updateData.email !== undefined) profile.email = updateData.email;
    if (updateData.gender !== undefined) {
      if (updateData.gender === "prefer-not-to-say") {
         profile.gender = null; // or handle it
      } else {
         profile.gender = updateData.gender.toUpperCase();
      }
    }
    if (updateData.dateOfBirth !== undefined) profile.dob = updateData.dateOfBirth;
    if (updateData.profileImage !== undefined) profile.profilePhoto = updateData.profileImage;
    if (updateData.alternateMobile !== undefined) profile.alternatePhone = updateData.alternateMobile;

    const complete = isCustomerProfileComplete(profile);
    if (profile.profileCompleted !== complete) {
      profile.profileCompleted = complete;
      if (complete && !profile.profileCompletedAt) {
        profile.profileCompletedAt = new Date();
      }
    }
    await profile.save();

    await user.save();

    return { success: true, message: "Profile updated successfully", data: { profile, nextStep: complete ? "HOME" : "PROFILE" } };
  }

  // Fallback for non-customers

  if (updateData.phone) { user.mobile = updateData.phone; user.phone = updateData.phone; }
  await user.save();

  const storeManager = await StoreManager.findOne({ userId });
    if (storeManager) {
      if (!storeManager.personalDetails) storeManager.personalDetails = {};
      if (updateData.gender) storeManager.personalDetails.gender = updateData.gender;
      if (updateData.dateOfBirth) storeManager.personalDetails.dateOfBirth = updateData.dateOfBirth;
      if (updateData.address) storeManager.personalDetails.address = updateData.address;
      if (updateData.emergencyContact) {
         storeManager.personalDetails.emergencyContactName = updateData.emergencyContact.name;
         storeManager.personalDetails.emergencyContact = updateData.emergencyContact.phone;
         storeManager.personalDetails.emergencyContactRelation = updateData.emergencyContact.relation;
      }
      storeManager.markModified('personalDetails');
      await storeManager.save();
  }
  return { success: true, message: "Profile updated successfully", data: updateData };
};

