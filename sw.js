const CACHE = 'marginal-workshop-ios-v5';
const ASSETS = [
  './',
  './index.html',
  './workshop_core.js',
  './manifest.json',
  './assets/bg_mobile.jpg',
  './assets/apple-touch-icon.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/sprite_furnace.png',
  './assets/sprite_gen.png',
  './assets/sprite_add.png',
  './assets/sprite_mul.png',
  './assets/sprite_fuse.png',
  './assets/sprite_turbo.png',
  './assets/sprite_amp.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request))
  );
});
