const prefix = 'goalmaxxing-shell-';
// Keep the HTML, stylesheet and both modules on the same release.
const release = '6';
const version = prefix + 'v' + release;
const scope = self.registration.scope;
const page = new URL('./index.html', scope).href;
const entry = page + '?v=' + release;
const files = [
  entry, './style.css?v=' + release, './app.js?v=' + release, './progress.js?v=' + release,
  './fraunces.woff', './manifest.webmanifest', './icon-192.png', './icon-512.png'
];
const urls = files.map(file => new URL(file, scope).href);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(version);
    await cache.addAll(urls.map(url => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== version) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = event.request.url;
  const path = url.split('?')[0];
  const key = path === scope || path === page ? entry : url;
  if (!urls.includes(key)) return;
  event.respondWith((async () => {
    const cache = await caches.open(version);
    return await cache.match(key) || fetch(event.request);
  })());
});
