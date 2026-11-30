const CACHE = "cbt-smpn11-v1";
const ASSETS = [
  "./index.html",
  "./app.html",
  "./ujian.html",
  "./guru-soal.html",
  "./guru-ujian.html",
  "./guru-hasil.html",
  "./guru-siswa.html",
  "./admin-guru.html",
  "./admin-monitor.html",
  "./js/config.js",
  "./js/auth.js",
  "./js/app.js",
  "./js/ujian.js",
  "./js/soal.js",
  "./js/ujian-guru.js",
  "./js/guru-hasil.js",
  "./js/guru-siswa.js",
  "./js/admin-guru.js",
  "./js/admin-monitor.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(request).catch(() => caches.match(request)));
});
