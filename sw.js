/* Keeps the whole app on the phone, so it opens with no internet. */
const NAME = 'jhingur-1', FILES = ['./', 'index.html', 'css/fonts.css', 'css/style.css', 'js/modem.js', 'js/mesh.js', 'js/air.js', 'js/field.js', 'js/talk.js', 'js/mic.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  ...['khand-latin-700', 'khand-devanagari-700', 'mukta-latin-400', 'mukta-devanagari-400', 'mukta-latin-600', 'mukta-devanagari-600'].map(f => `fonts/${f}-normal.woff2`)];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== NAME).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(NAME).then(x => x.put(e.request, c))); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});
