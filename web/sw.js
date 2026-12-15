const CACHE_NAME = 'wled-studio-v110';
const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.json',
  '/css/tokens.css',
  '/css/style.css',
  '/css/themes.css',
  '/js/app.js',
  '/js/ui.js',
  '/js/i18n.js',
  '/js/appearance.js',
  '/js/pipeline.js',
  '/js/sources.js',
  '/js/devices.js',
  '/js/calibration.js',
  '/js/sequencer.js',
  '/js/studio3d.js',
  '/js/animator.js',
  '/js/templates.js',
  '/js/templates-small.js',
  '/js/storyboard-demo.js',
  '/js/games.js',
  '/js/playlist.js',
  '/js/gif-decoder.js',
  '/js/gif-encoder.js',
  '/js/qrcode.js',
  '/icons/icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // Never cache API or WebSocket requests (works on root, Ingress, and reverse-proxy subpaths)
  if (url.pathname.includes('/api/') || url.pathname.includes('/ws/')) {
    return;
  }
  event.respondWith(
    fetch(event.request)
      .then((resp) => {
        if (resp && resp.status === 200 && event.request.method === 'GET') {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return resp;
      })
      .catch(() => caches.match(event.request))
  );
});
