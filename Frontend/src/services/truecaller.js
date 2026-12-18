import { toast } from "sonner";
import axiosInstance from "@/services/api/axios";

// "Continue with Truecaller" (Truecaller's mobile-web flow). The server makes a one-time request and gives us the link
// that opens the Truecaller app; the customer taps Continue there; Truecaller's server tells OUR server; we ask our
// server until it has the login. The phone number is never taken from the browser: the server only believes Truecaller.
// Truecaller's mobile-web flow works only in Android browsers that have the Truecaller app (their docs: not iPhone, not a
// computer). Anywhere else, or without the app, the customer is pointed to their mobile number.

// The server holds each check for up to this long, so the phone makes a handful of calls, not one every second
const HOLD_SECONDS = 10;
const RETRY_AFTER_NETWORK_ERROR_MS = 2000;
const GIVE_UP_AFTER_MS = 60 * 1000;
// Once the customer is back on this page, Truecaller's answer should follow within moments; if it does not, stop waiting
const GIVE_UP_AFTER_RETURN_MS = 10 * 1000;
const APP_OPEN_CHECK_MS = 1800;

const NEED_PHONE = "Truecaller login works on an Android phone with the Truecaller app. Please continue with your mobile number.";
const NOT_FOUND = "Truecaller app not found on this phone. Please continue with your mobile number.";
const TIMED_OUT = "Truecaller didn't confirm in time. Please try again or continue with your mobile number.";

const isAndroidBrowser = () => typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent || "");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const say = (message) => {
  try {
    toast.info(message);
  } catch (_) {
    // no toaster mounted: the login page still just stops loading
  }
};
const reasonOf = (err, fallback) => err?.response?.data?.error || err?.response?.data?.message || err?.message || fallback;
const fail = (message) => {
  say(message);
  return Promise.reject(new Error(message));
};

// Opening the Truecaller app takes the browser out of focus. A page that is still in front after a moment means no app.
function appOpened() {
  return new Promise((resolve) => {
    let finished = false;
    const done = (value) => {
      if (finished) return;
      finished = true;
      document.removeEventListener("visibilitychange", onChange);
      window.removeEventListener("blur", onLeave);
      window.removeEventListener("pagehide", onLeave);
      resolve(value);
    };
    const onChange = () => document.hidden && done(true);
    const onLeave = () => done(true);
    document.addEventListener("visibilitychange", onChange);
    window.addEventListener("blur", onLeave);
    window.addEventListener("pagehide", onLeave);
    // Truecaller's docs: after the link, a page that still has focus means the app is not installed
    setTimeout(() => done(!document.hasFocus()), APP_OPEN_CHECK_MS);
  });
}

export const truecaller = {
  // The button is always shown (the server can switch it off); pressing it explains when it cannot work here
  isInstalled: () => true,

  /** Resolves { successful: true, data } with the same login data as the OTP screen. Rejects (after telling the customer why) otherwise. */
  requestVerification: async () => {
    if (!isAndroidBrowser()) return fail(NEED_PHONE);

    let started;
    try {
      started = (await axiosInstance.post("/food/auth/user/truecaller/start", {}))?.data?.data;
    } catch (err) {
      return fail(reasonOf(err, "Truecaller login isn't available right now. Please continue with your mobile number."));
    }
    if (!started?.nonce || !started?.deepLink) return fail("Truecaller login isn't available right now. Please continue with your mobile number.");

    const opened = appOpened();
    window.location.href = started.deepLink;
    if (!(await opened)) return fail(NOT_FOUND);

    // Never spin for long: stop a minute after starting, or shortly after the customer is back on this page without an answer
    const controller = new AbortController();
    let gaveUp = false;
    const giveUp = () => {
      gaveUp = true;
      controller.abort();
    };
    const overall = setTimeout(giveUp, GIVE_UP_AFTER_MS);
    let afterReturn = null;
    const onBack = () => {
      if (document.hidden || afterReturn) return;
      afterReturn = setTimeout(giveUp, GIVE_UP_AFTER_RETURN_MS);
    };
    document.addEventListener("visibilitychange", onBack);
    window.addEventListener("focus", onBack);
    const cleanup = () => {
      clearTimeout(overall);
      clearTimeout(afterReturn);
      document.removeEventListener("visibilitychange", onBack);
      window.removeEventListener("focus", onBack);
    };

    try {
      while (!gaveUp) {
        try {
          const data = (
            await axiosInstance.get(`/food/auth/user/truecaller/status/${encodeURIComponent(started.nonce)}`, {
              params: { wait: HOLD_SECONDS },
              timeout: (HOLD_SECONDS + 15) * 1000,
              signal: controller.signal,
            })
          )?.data?.data;
          if (data?.status === "verified") return { successful: true, data };
        } catch (err) {
          if (gaveUp) break;
          // the server answered: the customer said no, or it could not be verified. No answer (offline): keep trying.
          if (err?.response) return fail(reasonOf(err, "Truecaller login failed. Please continue with your mobile number."));
          await wait(RETRY_AFTER_NETWORK_ERROR_MS);
        }
      }
      return fail(TIMED_OUT);
    } finally {
      cleanup();
    }
  },
};
