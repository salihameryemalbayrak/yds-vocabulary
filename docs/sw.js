// Offline support. App files: cache first. Word list: network first (falls back to cache offline).
const CACHE = "yds-v24";
const SHELL = ["./", "index.html", "style.css", "js/app.js", "js/days.js", "js/store.js", "manifest.json",
  "icons/icon-v2.svg", "icons/icon-v2-192.png", "icons/icon-v2-512.png", "icons/apple-touch-icon-v2.png", "data/words.json"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const networkFirst = url.pathname.includes("/data/") || url.pathname.endsWith(".js") || url.pathname.endsWith(".css") || url.pathname.endsWith("/") || url.pathname.endsWith(".html");
  if (networkFirst) {
    e.respondWith(fetch(e.request, { cache: "no-cache" }).then((r) => {
      const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true })));
  } else {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request)));
  }
});
