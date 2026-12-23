// Change the version number every time you update any file.
const CACHE = 'kaneyvault-v1';
const FILES = ['./', 'index.html', 'style.css', 'db.js', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

// Only remove old KaneyVault caches, not those of your other GitHub Pages sites.
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('kaneyvault-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Cache first: opens instantly, with or without internet.
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.registration.scope)) return;
  event.respondWith(caches.open(CACHE)
    .then(c => c.match(event.request, { ignoreSearch: true }))
    .then(hit => hit || fetch(event.request)));
});
