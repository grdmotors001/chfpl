// Capital Hind Finance — service worker
// Caches the public marketing shell for fast repeat loads / installability.
// Portal pages (dealer, fe, admin, customer) are session-based and always
// fetched fresh from the network — they are intentionally NOT cached.

const CACHE_NAME = 'chf-shell-v1';
const SHELL_ASSETS = [
  '/index.html',
  '/about.html',
  '/contact.html',
  '/emi-calculator.html',
  '/css/style.css',
  '/js/main.js',
  '/images/logo.png',
  '/manifest.json',
  '/images/icons/icon-192.png',
  '/images/icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).catch(() => {})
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

  // Never intercept API calls, PHP portal pages, or non-GET requests —
  // these carry live session/loan data and must always hit the network.
  if (
    event.request.method !== 'GET' ||
    url.pathname.startsWith('/api/') ||
    url.pathname.endsWith('.php')
  ) {
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const fetchPromise = fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
