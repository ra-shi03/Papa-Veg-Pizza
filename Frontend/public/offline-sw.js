// Shows a friendly "No internet connection" page instead of the browser's own error page (which names the web address
// and an error code such as ERR_NAME_NOT_RESOLVED) when the app is opened without a connection.
// It does one thing only: when opening a PAGE fails because the network is down, it answers with /offline.html.
// Nothing else is cached or touched, so it can never serve a stale copy of the app.
// Needs the app to have been opened once with a connection (that is when this worker installs).

const CACHE = "pvp-offline-v1";
const OFFLINE_URL = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll([OFFLINE_URL, "/logo.png"]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE && name.startsWith("pvp-offline-")).map((name) => caches.delete(name))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.mode !== "navigate") return;
  event.respondWith(
    fetch(request).catch(async () => {
      const cached = await caches.match(OFFLINE_URL);
      return (
        cached ||
        new Response("No internet connection. Please check your connection and try again.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        })
      );
    })
  );
});
