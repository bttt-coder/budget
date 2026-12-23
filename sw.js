// The app is kept on the device and opens at once, also without internet. A new version (new CACHE name) is downloaded
// whole in the background and only then replaces the old one, so files of two versions are never mixed.
const CACHE = 'tmoney-shell-v26';
const SHELL = ['./', 'index.html', 'app.js', 'import.js', 'icons.js', 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png', 'geo-400.woff', 'geo-700.woff', 'unb-num.woff'];
const LIBS = ['pdf.min.mjs', 'pdf.worker.min.mjs']; // big and never change: taken from the previous version when it is there
const lib = async (c, u) => { const have = await caches.match(u); return have ? c.put(u, have) : c.add(new Request(u, { cache: 'reload' })); };
// «Поделиться» in a bank's app sends the statement here. It is put aside, and the app reads it as soon as it opens.
const IN = 'tmoney-in';
async function shared(q) {
  let n = 0; try { const c = await caches.open(IN); for (const f of (await q.formData()).getAll('stmt')) if (f.size) await c.put('in/' + Date.now() + '-' + n++ + '?' + encodeURIComponent(f.name || ''), new Response(f)); } catch { }
  return Response.redirect('./?in=' + n, 303);
}
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => Promise.all([c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' }))), ...LIBS.map(u => lib(c, u))])).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil((async () => {
  const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true }), old = (await caches.keys()).filter(k => k !== CACHE && k !== IN);
  await Promise.all(old.map(k => caches.delete(k))); await self.clients.claim();
  if (old.length) reopen(pages.map(p => p.id)); // not awaited: pages can load only after this event is over
})()); });
// Pages of versions up to 17 could stay on the old code for days. Those that do not answer are reopened: at once when hidden, else after ten seconds.
const own = new Set();
self.addEventListener('message', e => { if (e.data === 'self' && e.source) own.add(e.source.id); });
async function reopen(ids) {
  for (let i = 0; i < 10; i++) {
    const left = (await self.clients.matchAll({ type: 'window' })).filter(p => ids.includes(p.id) && !own.has(p.id)); if (!left.length) return;
    for (const p of left) { if (i === 0) p.postMessage('new'); else if (i === 9 || p.visibilityState === 'hidden') p.navigate(p.url).catch(() => { }); }
    await new Promise(r => setTimeout(r, 1000));
  }
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method === 'POST' && u.origin === location.origin && u.pathname.endsWith('/share')) return e.respondWith(shared(e.request));
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request.mode === 'navigate' ? 'index.html' : e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
