// The app is kept on the device and opens at once, also without internet. A new version (new CACHE name) is downloaded
// whole in the background and only then replaces the old one, so files of two versions are never mixed.
const CACHE = 'tmoney-shell-v17';
const SHELL = ['./', 'index.html', 'app.js', 'import.js', 'icons.js', 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png', 'geo-400.woff', 'geo-700.woff', 'unb-num.woff', 'pdf.min.mjs', 'pdf.worker.min.mjs'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request.mode === 'navigate' ? 'index.html' : e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
