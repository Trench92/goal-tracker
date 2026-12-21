// Serves the app from cache so it works offline, and refreshes the cache in the background.
// A new version therefore appears the second time the app is opened after a deploy.
const CACHE = 'goal-tracker-v1';
const FILES = ['./', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'].map(f => new URL(f, self.registration.scope).href);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  // Other sites on the same github.io address share this cache list, so only remove our own old ones.
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('goal-tracker-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = event.request.url.split(/[?#]/)[0].replace(/index\.html$/, '');
  if (!FILES.includes(url)) return;
  const refresh = fetch(url, { cache: 'no-cache' }).then(async res => {
    if (res.ok) await (await caches.open(CACHE)).put(url, res.clone());
    return res;
  });
  event.waitUntil(refresh.catch(() => {}));
  event.respondWith(caches.open(CACHE).then(c => c.match(url)).then(hit => hit || refresh));
});
