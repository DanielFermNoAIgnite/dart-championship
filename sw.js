/* NoA Ignite Darts: service worker.
   Pages are fetched from the network first, so a new upload to GitHub shows up on the next visit.
   The cache is only a fallback when there is no connection (and holds the fonts and the Supabase library).
   Calls to Supabase itself are never cached. */
var VER = 'noa-darts-v1';
var CORE = ['./play/', './config.js', './favicon.ico', './icon-192.png', './apple-touch-icon.png'];
var LIBS = ['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js'];

function put(cache, url, opts) {
  return fetch(new Request(url, opts || {})).then(function (r) { if (r && (r.ok || r.type === 'opaque')) { return cache.put(url, r); } }).catch(function () { });
}
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VER).then(function (c) {
    return Promise.all(CORE.map(function (u) { return put(c, u); }).concat(LIBS.map(function (u) { return put(c, u, { mode: 'no-cors' }); })));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== VER; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
function networkFirst(req, timeoutMs) {
  return caches.open(VER).then(function (cache) {
    var net = fetch(req).then(function (r) { if (r && r.ok) { cache.put(req, r.clone()); } return r; });
    var guarded = timeoutMs ? Promise.race([net, new Promise(function (_, rej) { setTimeout(function () { rej(new Error('slow')); }, timeoutMs); })]) : net;
    return guarded.catch(function () {
      return cache.match(req, { ignoreSearch: true }).then(function (m) {
        if (m) { return m; }
        if (req.mode === 'navigate') { return cache.match('./play/').then(function (p) { return p || net; }); }
        return net;
      });
    });
  });
}
function staleWhileRevalidate(req) {
  return caches.open(VER).then(function (cache) {
    return cache.match(req).then(function (m) {
      var net = fetch(req).then(function (r) { if (r && (r.ok || r.type === 'opaque')) { cache.put(req, r.clone()); } return r; }).catch(function () { return m; });
      return m || net;
    });
  });
}
self.addEventListener('fetch', function (e) {
  var req = e.request; if (req.method !== 'GET') { return; }
  var url = new URL(req.url), same = url.origin === self.location.origin;
  var lib = url.hostname === 'cdn.jsdelivr.net', font = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!same && !lib && !font) { return; }
  if (same && (req.mode === 'navigate' || /\.(html|js|webmanifest|json)$/.test(url.pathname) || /\/$/.test(url.pathname))) { e.respondWith(networkFirst(req, req.mode === 'navigate' ? 4000 : 0)); return; }
  e.respondWith(staleWhileRevalidate(req));
});
