import { userClient } from "./axios.js";
import * as authService from "./auth.js";


/** A public GET through the user client (no auth needed). The `noCache` option is accepted and ignored: nothing is cached. */
export const publicGetOnce = (url, config = {}) => {
  const safeUrl = typeof url === "string" ? url.trim() : "";
  const { noCache: _noCache, params, ...axiosConfig } = config || {};
  if (!safeUrl) return Promise.reject(new Error("url is required"));
  return userClient.get(safeUrl, { params, ...axiosConfig });
};

export const userAPI = {
  /** Get current user profile (Bearer USER). */
  getProfile: () =>
    authService.getMe("user").then((res) => {
      const user =
        res?.data?.data?.user ??
        res?.data?.user ??
        res?.data?.data ??
        res?.data;
      return { ...res, data: { ...res.data, data: { user } } };
    }),
  /** PATCH /food/user/profile (Bearer USER) */
  updateProfile: (body) =>
    userClient.patch("/food/user/profile", body ?? {}),
  /** GET /food/user/profile (Bearer USER) — uncached; data.account = { name, email, phone, ... } */
  getMyProfile: () =>
    userClient.get("/food/user/profile"),
  /** Upload and set user profile image (multipart). Field name: file */
  uploadProfileImage: (file) => {
    if (!file) return Promise.reject(new Error("File is required"));
    const formData = new FormData();
    formData.append("file", file);
    return userClient.post("/food/user/profile/profile-image", formData);
  },
  /** GET /food/user/wallet (Bearer USER). Deduped + short-cached. */
  getWallet: (() => {
    let inFlight = null;
    let cached = null;
    let cacheTime = 0;
    const CACHE_MS = 3000;
    return () => {
      const now = Date.now();
      if (cached && now - cacheTime < CACHE_MS) return Promise.resolve(cached);
      if (!inFlight) {
        inFlight = userClient
          .get("/food/user/wallet")
          .then((res) => {
            cached = res;
            cacheTime = Date.now();
            return res;
          })
          .finally(() => {
            inFlight = null;
          });
      }
      return inFlight;
    };
  })(),
  /** POST /food/user/wallet/enroll (Bearer USER) */
  enrollInRewards: () =>
    userClient.post("/food/user/wallet/enroll"),
  /** POST /food/user/wallet/quit (Bearer USER) */
  quitRewards: () =>
    userClient.post("/food/user/wallet/quit"),
  /** GET /food/user/rewards/me (Bearer USER) — enrolment + points balance/progress (not cached) */
  getRewards: () =>
    userClient.get("/food/user/rewards/me"),
  /** POST /food/user/rewards/redeem (Bearer USER). Body: { productId } - takes the points and returns a 6-digit code to show at a store */
  redeemReward: (productId) =>
    userClient.post("/food/user/rewards/redeem", { productId }),
  /** GET /food/user/rewards/redemptions (Bearer USER) - the customer's reward codes */
  getMyRedemptions: () =>
    userClient.get("/food/user/rewards/redemptions"),
  /** POST /food/user/rewards/redemptions/:id/cancel (Bearer USER) - an unused code; the points come back */
  cancelRedemption: (id) =>
    userClient.post(`/food/user/rewards/redemptions/${id}/cancel`, {}),
  /** GET /food/user/rewards/transactions (Bearer USER). Params: { page, limit } */
  getRewardTransactions: (params) =>
    userClient.get("/food/user/rewards/transactions", { params }),
  /** GET /food/user/wallet/me (Bearer USER) — refund wallet balance + status */
  getWalletMe: () =>
    userClient.get("/food/user/wallet/me"),
  /** GET /food/user/wallet/transactions (Bearer USER). Params: { page, limit, type, from, to } */
  getWalletTransactions: (params) =>
    userClient.get("/food/user/wallet/transactions", { params }),
  /** GET /food/user/wallet/transactions/:id (Bearer USER) */
  getWalletTransaction: (id) =>
    userClient.get(`/food/user/wallet/transactions/${id}`),
  /** POST /food/user/refunds (Bearer USER). Body: { orderId, reason, destination: 'wallet' | 'source', amount? } */
  requestRefund: (body) =>
    userClient.post("/food/user/refunds", body ?? {}),
  /** GET /food/user/refunds/:id (Bearer USER) */
  getRefund: (id) =>
    userClient.get(`/food/user/refunds/${id}`),
  /** GET /food/user/refunds (Bearer USER). Params: { page, limit, status: 'open' | 'closed' } */
  listRefunds: (params) =>
    userClient.get("/food/user/refunds", { params }),
  /** GET /food/user/refunds/order/:orderId (Bearer USER): can a refund be asked for now, why not, the most, past requests */
  getOrderRefund: (orderId) =>
    userClient.get(`/food/user/refunds/order/${encodeURIComponent(String(orderId))}`),
  /** GET /food/user/referrals/stats (Bearer USER) */
  getReferralStats: () =>
    userClient.get("/food/user/referrals/stats"),
  /** GET /food/user/referrals/details (Bearer USER) */
  getReferralDetails: () =>
    userClient.get("/food/user/referrals/details"),
  /** POST /food/user/wallet/topup/order (Bearer USER). Body: { amount } */
  createWalletTopupOrder: (amount) =>
    userClient.post(
      "/food/user/wallet/topup/order",
      { amount: Number(amount) }
    ),
  /** POST /food/user/wallet/topup/verify (Bearer USER) */
  verifyWalletTopupPayment: (body) =>
    userClient.post("/food/user/wallet/topup/verify", body ?? {}),
  /** GET /food/user/addresses (Bearer USER). Deduped + short-cached. */
  getAddresses: (() => {
    let inFlight = null;
    let cached = null;
    let cacheTime = 0;
    const CACHE_MS = 3000;
    return () => {
      const now = Date.now();
      if (cached && now - cacheTime < CACHE_MS) return Promise.resolve(cached);
      if (!inFlight) {
        inFlight = userClient
          .get("/food/user/addresses")
          .then((res) => {
            cached = res;
            cacheTime = Date.now();
            return res;
          })
          .finally(() => {
            inFlight = null;
          });
      }
      return inFlight;
    };
  })(),
  /** POST /food/user/addresses (Bearer USER) */
  addAddress: (body) =>
    userClient.post("/food/user/addresses", body ?? {}),
  /** PATCH /food/user/addresses/:id (Bearer USER) */
  updateAddress: (id, body) =>
    userClient.patch(`/food/user/addresses/${String(id)}`, body ?? {}),
  /** DELETE /food/user/addresses/:id (Bearer USER) */
  deleteAddress: (id) =>
    userClient.delete(`/food/user/addresses/${String(id)}`),
  /** PATCH /food/user/addresses/:id/default (Bearer USER) */
  setDefaultAddress: (id) =>
    userClient.patch(
      `/food/user/addresses/${String(id)}/default`,
      {}
    ),
  /** POST /food/user/safety-emergency-reports (Bearer USER) */
  createSafetyEmergencyReport: (message) =>
    userClient.post(
      "/food/user/safety-emergency-reports",
      { message: String(message || "") }
    ),
  /** GET /food/user/safety-emergency-reports (Bearer USER) */
  getMySafetyEmergencyReports: (params) =>
    userClient.get("/food/user/safety-emergency-reports", {
      params: params ?? {}
    }),
  /**
   * Legacy UI compatibility: update "current user location".
   * We already persist the user's selected location in localStorage in the UI.
   * Keep this as a no-op success so existing flows don't break.
   */
  updateLocation: (_payload) =>
    Promise.resolve({
      data: { success: true, message: "Location saved (client)", data: null },
    }),
  /** The signed-in customer's coupon history: { expired, redeemed } (coupons for their store, from Marketing > Coupons). */
  getCouponHistory: (params = {}) => userClient.get("/food/user/coupons/history", { params }),
  saveFcmToken: (token, options = {}) => {
    if (!token) return Promise.reject(new Error("FCM token is required"));
    const platform = options?.platform === "mobile" ? "mobile" : "web";
    const path =
      platform === "mobile" ? "/fcm-tokens/mobile/save" : "/fcm-tokens/save";
    return userClient.post(
      path,
      { token: String(token), platform }
    );
  },
  removeFcmToken: (token, options = {}) => {
    if (!token) return Promise.reject(new Error("FCM token is required"));
    const platform = options?.platform === "mobile" ? "mobile" : "web";
    return userClient.delete(
      `/fcm-tokens/remove/${encodeURIComponent(String(token))}`,
      {
        data: { token: String(token), platform }
      }
    );
  },
  testFcmNotification: (options = {}) => {
    const platform = options?.platform === "mobile" ? "mobile" : "web";
    return userClient.post("/fcm-tokens/test", { platform });
  },
  /** DELETE /food/user/account - permanently delete user account */
  deleteAccount: () =>
    userClient.delete("/food/user/account"),
};


export const publicAPI = {
  getPrivacy: (key = "privacy") => userClient.get(`/food/pages/${key}`),
  getTerms: (key = "terms") => userClient.get(`/food/pages/${key}`),
  getSupport: () => userClient.get(`/food/pages/support`),
  getPage: (key) => userClient.get(`/food/pages/${key}`),
};
