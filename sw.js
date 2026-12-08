// Keeps the app shell on the phone so it opens fast and works without internet.
// Bump VERSION whenever you change any file, so phones pick up the update.
var VERSION = 'salud-abuelo-v2';
var SHELL = [
  './', 'index.html', 'app.js', 'rules.js', 'config.js', 'manifest.json',
  'icons/icon-192.png', 'icons/icon-512.png',
  'fonts/atkinson-hyperlegible-latin-400-normal.woff2', 'fonts/atkinson-hyperlegible-latin-700-normal.woff2',
  'fonts/lexend-latin-500-normal.woff2', 'fonts/lexend-latin-600-normal.woff2',
  'vendor/jspdf.umd.min.js', 'vendor/jspdf.plugin.autotable.min.js', 'vendor/xlsx.full.min.js'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// Same-origin GETs: answer from the cache right away, refresh the cache in the background.
// Calls to Google (the data) are never touched here.
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(caches.open(VERSION).then(function (cache) {
    return cache.match(req, { ignoreSearch: req.mode === 'navigate' }).then(function (hit) {
      var net = fetch(req).then(function (res) {
        if (res && res.ok) cache.put(req.mode === 'navigate' ? 'index.html' : req, res.clone());
        return res;
      }).catch(function () { return hit || cache.match('index.html'); });
      return hit || net;
    });
  }));
});
