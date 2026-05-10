const CACHE_NAME = "goldene-schere-v5";
const ASSETS = [
  "/",
  "/admin",
  "/print",
  "/impressum",
  "/datenschutz",
  "/styles.css",
  "/appointment-model.js",
  "/app.js",
  "/manifest.webmanifest",
  "/icons/app-192.svg",
  "/icons/app-512.svg"
];

function isApiRequest(request) {
  const url = new URL(request.url);
  return url.pathname.startsWith("/api/");
}

function isRuntimeManagedAsset(request) {
  const url = new URL(request.url);
  return url.pathname.startsWith("/qr/") || url.pathname === "/manifest.webmanifest";
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (isApiRequest(event.request)) {
    return;
  }

  if (isRuntimeManagedAsset(event.request)) {
    event.respondWith(fetch(event.request));
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) {
        return cached;
      }

      return fetch(event.request).catch(() => caches.match("/"));
    })
  );
});
