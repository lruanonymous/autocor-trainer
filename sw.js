// Network first, so updates show at once; the saved copy is used when there is no connection.
const CACHE = 'autocor-d87e201aa9f0', FILES = ["./","app.js","content/cards.txt","content/labs.txt","content/lessons-0.txt","content/lessons-1.txt","content/lessons-2.txt","content/lessons-3.txt","content/lessons-4.txt","content/pylabs.txt","content/q-1.txt","content/q-2.txt","content/q-3.txt","content/q-4.txt","content/q-5.txt","content/sources.txt","content/typed.txt","engine.js","git.js","icons/icon-917c612f-180.png","icons/icon-917c612f-192.png","icons/icon-917c612f-512.png","manifest.json","parse.js","site.js","store.js","style.css","variants.js"];
const CDN = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('autocor-') && k !== CACHE && k !== 'autocor-cdn').map(k => caches.delete(k)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (CDN.includes(u.host)) e.respondWith(caches.open('autocor-cdn').then(async c => (await c.match(e.request)) || fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; })));
  else if (u.origin === location.origin) e.respondWith(fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});
