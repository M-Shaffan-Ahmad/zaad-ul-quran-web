const SHELL_CACHE = 'zuq-shell-v2';
const DATA_CACHE = 'zuq-data-v2';

const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/icons/favicon.svg',
  '/icons/favicon-16.png',
  '/icons/favicon-32.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
  '/fonts/DigitalKhattIndoPak.otf',
  '/fonts/DigitalKhattQuranicV1.otf',
  '/data/surahs.json?v15',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) =>
        Promise.allSettled(PRECACHE_URLS.map((url) => cache.add(url)))
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== SHELL_CACHE && key !== DATA_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  // Navigation requests: network-first, fallback to cached SPA shell
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && url.pathname === '/') {
            const copy = response.clone();
            void caches.open(SHELL_CACHE).then((cache) => cache.put('/index.html', copy));
          }
          return response;
        })
        .catch(async () => {
          const shell = await caches.open(SHELL_CACHE);
          return (
            (await shell.match('/index.html')) ||
            (await shell.match('/')) ||
            Response.error()
          );
        })
    );
    return;
  }

  // Quran fonts & JSON data: cache-first across DATA_CACHE and SHELL_CACHE
  if (url.pathname.startsWith('/fonts/') || url.pathname.startsWith('/data/')) {
    event.respondWith(
      (async () => {
        const dataCache = await caches.open(DATA_CACHE);
        const dataMatch = await dataCache.match(request);
        if (dataMatch) return dataMatch;

        const shellCache = await caches.open(SHELL_CACHE);
        const shellMatch = await shellCache.match(request);
        if (shellMatch) return shellMatch;

        const networkResponse = await fetch(request);
        if (networkResponse && networkResponse.ok) {
          void dataCache.put(request, networkResponse.clone());
        }
        return networkResponse;
      })()
    );
    return;
  }

  // Built static assets & app icons: stale-while-revalidate
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      (async () => {
        const shellCache = await caches.open(SHELL_CACHE);
        const cached = await shellCache.match(request);
        const fetchPromise = fetch(request)
          .then((response) => {
            if (response && response.ok) {
              void shellCache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => cached);

        return cached || (await fetchPromise) || Response.error();
      })()
    );
  }
});
