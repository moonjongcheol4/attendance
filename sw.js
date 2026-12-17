/* 오프라인에서도 열리게 하는 서비스 워커. 앱 파일을 고쳐서 올릴 때는 아래 V 숫자를 올리세요. */
var V = 'att-v7';
var FILES = [
  './', 'index.html', 'roster.html', 'common.css', 'common.js', 'link.js', 'daily.js', 'app.js', 'roster.js',
  'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
  'vendor/qrcode.js', 'vendor/jsQR.js', 'vendor/xlsx.full.min.js', 'vendor/jua-sub.woff2'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(V).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== V; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var u = new URL(req.url);
  if (u.origin !== location.origin) return;
  e.respondWith(
    caches.open(V).then(function (cache) {
      return cache.match(req, { ignoreSearch: true }).then(function (hit) {
        var net = fetch(req).then(function (res) {
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        }).catch(function () { return hit || cache.match('index.html'); });
        return hit || net;
      });
    })
  );
});
