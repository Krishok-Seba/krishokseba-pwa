const CACHE_NAME = 'krishok-seba-v8';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './posts.json',
  './layout.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        CORE_ASSETS.map(async (asset) => {
          const req = new Request(asset, { cache: 'reload' });
          const res = await fetch(req);
          if (res && res.ok) {
            await cache.put(asset, res);
          }
        })
      );
      await self.skipWaiting();
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );

      // পুরোনো/বর্তমান ক্যাশ থেকে assetlinks.json মুছে ফেলুন
      const cache = await caches.open(CACHE_NAME);
      await cache.delete('./.well-known/assetlinks.json').catch(() => {});
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Digital Asset Links ফাইল কখনোই SW ক্যাশ বা index.html ফলব্যাকে যাবে না
  if (url.pathname.endsWith('/.well-known/assetlinks.json')) {
    event.respondWith(fetch(request, { cache: 'no-store' }));
    return;
  }

  const isDataOrHtml =
    request.mode === 'navigate' ||
    url.pathname.endsWith('.json') ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('/');

  if (isDataOrHtml) {
    event.respondWith(
      (async () => {
        try {
          const networkResponse = await fetch(request, { cache: 'no-store' });
          if (networkResponse && networkResponse.ok) {
            const cache = await caches.open(CACHE_NAME);
            const cacheKey = request.mode === 'navigate' ? './index.html' : request;
            event.waitUntil(cache.put(cacheKey, networkResponse.clone()).catch(() => {}));
            return networkResponse;
          }
          const cached =
            (await caches.match(request, { ignoreSearch: true })) ||
            (await caches.match('./index.html'));
          return cached || networkResponse;
        } catch (_) {
          const cached =
            (await caches.match(request, { ignoreSearch: true })) ||
            (await caches.match('./index.html')) ||
            (await caches.match('./'));
          return (
            cached ||
            new Response('অফলাইন: তথ্য পাওয়া যায়নি', {
              status: 503,
              statusText: 'Service Unavailable',
              headers: { 'Content-Type': 'text/plain; charset=utf-8' }
            })
          );
        }
      })()
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await caches.match(request, { ignoreSearch: true });

      const networkPromise = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            event.waitUntil(cache.put(request, response.clone()).catch(() => {}));
          }
          return response;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(networkPromise);
        return cached;
      }

      const fresh = await networkPromise;
      return (
        fresh ||
        new Response('অফলাইন রিসোর্স পাওয়া যায়নি', {
          status: 503,
          statusText: 'Service Unavailable',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        })
      );
    })()
  );
});
