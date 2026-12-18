// Settings the apps get from the server instead of their own .env (the Firebase web app settings). The super admin saves
// them in Developer > Env Managements; they are public by design (every Firebase web app carries them).
// getPublicEnv() answers at once: the server's value from this page load, else the one saved in this browser on the last
// visit, else the value the app was built with (a build that still has them in its .env keeps working).

const CACHE_KEY = "pvp_public_env_v1";

const apiBase = () => {
  const fromBuild = typeof import.meta !== "undefined" && import.meta.env?.VITE_API_BASE_URL;
  return fromBuild ? String(fromBuild).replace(/\/$/, "") : "/api/v1";
};

function readCache() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

let values = readCache();
let inflight = null;

const clean = (value) => String(value ?? "").trim().replace(/^['"]|['"]$/g, "");

/** e.g. getPublicEnv("FIREBASE_API_KEY"). */
export function getPublicEnv(name) {
  return clean(values[name]) || clean(import.meta.env?.[`VITE_${name}`]);
}

/** Loads the settings from the server once per page load; never throws (a failure keeps what is already known). */
export function loadPublicEnv() {
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const response = await fetch(`${apiBase()}/food/public/env`, { cache: "no-store" });
      if (!response.ok) return values;
      const json = await response.json();
      const data = json?.data;
      if (data && typeof data === "object" && !Array.isArray(data)) {
        values = { ...data };
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify(values));
        } catch {
          // storage full or blocked: the values still work for this page load
        }
      }
    } catch {
      // offline or the server is down: keep what we have
    }
    return values;
  })();
  return inflight;
}
