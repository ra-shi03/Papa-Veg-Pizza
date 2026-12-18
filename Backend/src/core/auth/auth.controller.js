import {
  requestUserOtp,
  verifyUserOtpAndLogin,
  adminLogin,
  refreshAccessToken,
  requestDeliveryOtp,
  verifyDeliveryOtpAndLogin,
  logout,
  getProfile,
  updateAdminProfile,
  changeAdminPassword,
  requestAdminForgotPasswordOtp,
  resetAdminPasswordWithOtp,
  updatePersonalProfile,
} from "./auth.service.js";
import { validateUserOtpRequestDto } from "../../dtos/auth/userOtpRequest.dto.js";
import { validateUserOtpVerifyDto } from "../../dtos/auth/userOtpVerify.dto.js";
import { validateAdminLoginDto } from "../../dtos/auth/adminLogin.dto.js";
import { validateDeliveryOtpRequestDto } from "../../dtos/auth/deliveryOtpRequest.dto.js";
import { validateDeliveryOtpVerifyDto } from "../../dtos/auth/deliveryOtpVerify.dto.js";
import { validateLogoutDto } from "../../dtos/auth/logout.dto.js";
import { validateRefreshTokenDto } from "../../dtos/auth/refreshToken.dto.js";
import { validateAdminProfileUpdateDto } from "../../dtos/auth/adminProfileUpdate.dto.js";
import { validateAdminChangePasswordDto } from "../../dtos/auth/adminChangePassword.dto.js";
import { validateAdminForgotPasswordRequestDto } from "../../dtos/auth/adminForgotPasswordRequest.dto.js";
import { validateAdminForgotPasswordResetDto } from "../../dtos/auth/adminForgotPasswordReset.dto.js";
import { sendResponse } from "../../utils/response.js";
import { logger } from "../../utils/logger.js";
import { collectTruecallerLogin, handleTruecallerCallback, startTruecallerLogin } from "./truecaller.service.js";

export const requestUserOtpController = async (req, res, next) => {
  try {
    const { phone } = validateUserOtpRequestDto(req.body);
    const result = await requestUserOtp(phone);
    return sendResponse(res, 200, "OTP sent successfully", { phone, ...result });
  } catch (error) {
    next(error);
  }
};

export const verifyUserOtpController = async (req, res, next) => {
  try {
    const { phone, otp, ref, fcmToken, platform, name } = validateUserOtpVerifyDto(req.body);
    const result = await verifyUserOtpAndLogin(phone, otp, ref, fcmToken, platform, name);
    return sendResponse(res, 200, "Login successful", result);
  } catch (error) {
    next(error);
  }
};

export const adminLoginController = async (req, res, next) => {
  try {
    const payload = validateAdminLoginDto(req.body);
    const result = await adminLogin(payload);
    return sendResponse(res, 200, "Login successful", result);
  } catch (error) {
    next(error);
  }
};

export const superAdminLoginController = async (req, res, next) => {
  try {
    const payload = validateAdminLoginDto(req.body);
    const result = await adminLogin(payload, ["superadmin"]);
    return sendResponse(res, 200, "Super Admin Login successful", result);
  } catch (error) {
    next(error);
  }
};

export const franchiseAdminLoginController = async (req, res, next) => {
  try {
    const payload = validateAdminLoginDto(req.body);
    const result = await adminLogin(payload, ["franchise-admin"]);
    return sendResponse(res, 200, "Franchise Admin Login successful", result);
  } catch (error) {
    next(error);
  }
};

export const storeLoginController = async (req, res, next) => {
  try {
    const payload = validateAdminLoginDto(req.body);
    // kitchen staff no longer sign in (adminLogin tells them why)
    const result = await adminLogin(payload, ["store-manager"]);
    return sendResponse(res, 200, "Store Login successful", result);
  } catch (error) {
    next(error);
  }
};

export const refreshTokenController = async (req, res, next) => {
  try {
    const { refreshToken } = validateRefreshTokenDto(req.body);
    const result = await refreshAccessToken(refreshToken);
    return sendResponse(res, 200, "Access token refreshed", result);
  } catch (error) {
    next(error);
  }
};

export const requestDeliveryOtpController = async (req, res, next) => {
  try {
    const { phone } = validateDeliveryOtpRequestDto(req.body);
    const result = await requestDeliveryOtp(phone);
    return sendResponse(res, 200, "OTP sent successfully", { phone, ...result });
  } catch (error) {
    next(error);
  }
};

export const verifyDeliveryOtpController = async (req, res, next) => {
  try {
    const { phone, otp, fcmToken, platform } = validateDeliveryOtpVerifyDto(req.body);
    const result = await verifyDeliveryOtpAndLogin(phone, otp, fcmToken, platform);
    return sendResponse(res, 200, "Login successful", result);
  } catch (error) {
    next(error);
  }
};

export const logoutController = async (req, res, next) => {
  try {
    const { refreshToken, fcmToken, platform } = validateLogoutDto(req.body);
    const result = await logout(refreshToken, fcmToken, platform);
    return sendResponse(
      res,
      200,
      result.invalidated ? "Logged out successfully" : "Token already invalid",
      result,
    );
  } catch (error) {
    next(error);
  }
};

// Pass storeId from JWT so getProfile can resolve storeName without a StoreManager lookup failure
export const getMeController = async (req, res, next) => {
  try {
    const { userId, role, storeId } = req.user;
    const result = await getProfile(userId, role, storeId || null);
    return sendResponse(res, 200, "Profile retrieved successfully", result);
  } catch (error) {
    next(error);
  }
};

export const updateAdminProfileController = async (req, res, next) => {
  try {
    const { userId } = req.user;
    const body = validateAdminProfileUpdateDto(req.body);
    const result = await updateAdminProfile(userId, body);
    return sendResponse(res, 200, "Profile updated successfully", result);
  } catch (error) {
    next(error);
  }
};

export const changeAdminPasswordController = async (req, res, next) => {
  try {
    const { userId } = req.user;
    const { currentPassword, newPassword } = validateAdminChangePasswordDto(req.body);
    await changeAdminPassword(userId, currentPassword, newPassword);
    return sendResponse(res, 200, "Password changed successfully", { success: true });
  } catch (error) {
    next(error);
  }
};

export const requestAdminForgotPasswordOtpController = async (req, res, next) => {
  try {
    const { email } = validateAdminForgotPasswordRequestDto(req.body);
    const result = await requestAdminForgotPasswordOtp(email);
    return sendResponse(res, 200, result.message || "OTP sent successfully", result);
  } catch (error) {
    next(error);
  }
};

export const resetAdminPasswordWithOtpController = async (req, res, next) => {
  try {
    const { email, otp, newPassword } = validateAdminForgotPasswordResetDto(req.body);
    await resetAdminPasswordWithOtp(email, otp, newPassword);
    return sendResponse(res, 200, "Password reset successfully", { success: true });
  } catch (error) {
    next(error);
  }
};

export const updatePersonalProfileController = async (req, res, next) => {
  try {
    const { userId } = req.user;
    const result = await updatePersonalProfile(userId, req.body);
    return sendResponse(res, 200, "Profile updated successfully", result.data);
  } catch (error) {
    next(error);
  }
};

// The old "send us the phone number Truecaller gave the app" shortcut trusted the caller, so anyone could sign in as any
// customer. It stays refused (501); the real flow below only believes Truecaller's own server.
export const verifyTruecallerController = async (req, res, next) => {
  try {
    return sendResponse(res, 501, "Truecaller login is not available this way. Use /user/truecaller/start.", null);
  } catch (error) {
    next(error);
  }
};

// POST /user/truecaller/start: the link that opens the Truecaller app, and the nonce to poll with
export const startTruecallerController = async (req, res, next) => {
  try {
    return sendResponse(res, 200, "Truecaller login started", await startTruecallerLogin(req));
  } catch (error) {
    next(error);
  }
};

// GET /user/truecaller/status/:nonce: { status: 'pending' } until the customer continues, then the login (once)
export const truecallerStatusController = async (req, res, next) => {
  try {
    const { fcmToken, platform, wait } = req.query || {};
    let closed = false;
    req.on('close', () => { closed = true; });
    // ?wait=20 holds the request up to 20 s for the customer's answer (capped at 25 s)
    const result = await collectTruecallerLogin(req.params.nonce, { fcmToken, platform, waitMs: (Number(wait) || 0) * 1000, isAborted: () => closed });
    return sendResponse(res, 200, result.status === 'pending' ? "Waiting for Truecaller" : "Login successful", result);
  } catch (error) {
    next(error);
  }
};

// POST /auth/truecaller/callback: called by Truecaller's server, which wants a 2xx within 3 seconds. So it is answered
// first (200 whatever the body), and the work (asking Truecaller's profile server) happens after. Nothing in the body is
// believed without asking Truecaller back.
export const truecallerCallbackController = (req, res) => {
  res.status(200).json({ success: true });
  handleTruecallerCallback(req.body || {}).catch((error) => {
    logger.warn(`Truecaller callback error: ${error.message}`);
  });
};
