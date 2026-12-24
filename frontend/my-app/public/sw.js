// Lightweight PWA Service Worker for RaaheMehfooz (enables native Add to Home Screen)
const CACHE_NAME = "raahemehfooz-shell-v1";
const SHELL_URLS = ["/", "/feed", "/report", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_URLS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  // Never cache API, Firestore, or non-GET requests
  if (req.method !== "GET" || req.url.includes("/api/") || req.url.includes("firestore.googleapis.com")) {
    return;
  }
  event.respondWith(
    fetch(req).catch(() => caches.match(req).then((cached) => cached || caches.match("/")))
  );
});
