/* Service worker: lets the installed app open offline with the last loaded agenda.
   Same-origin requests are network-first (always fresh when online, cached copy when offline);
   other hosts (map tiles, fonts, Leaflet) are left to the browser. */
const CACHE = "agenda-v2";                 // v2: map.js → pils.js (Dec 2026)
const SHELL = ["./", "index.html", "style.css", "app.js", "pils.js", "pils/config.js", "pils/places.json", "manifest.webmanifest",
  "icons/icon-192.png", "data/events.json", "data/status.json", "data/venues.json"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        // one cache entry per path (ignore ?view=… so the app shell works for every deep link)
        caches.open(CACHE).then((c) => c.put(url.pathname.endsWith("/") ? "./" : req, copy));
      }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true })
      .then((hit) => hit || caches.match(url.pathname.endsWith("/") || req.mode === "navigate" ? "./" : req)))
  );
});
