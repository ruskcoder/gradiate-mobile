// Offline shell for the installed web app (PWA). Only same-origin GETs are
// handled; API calls go to another origin and always use the network.
//
// Bump CACHE whenever the caching rules change: activate deletes every other cache.
const CACHE = 'gradiate-mobile-v1';
// Not '/index.html': Cloudflare redirects that to '/', and a browser refuses to
// open the app from a redirected response.
const SHELL = '/';
const BUNDLE_PATH = '/_expo/';

const isHtml = (response) => (response.headers.get('content-type') || '').includes('text/html');

/** The hashed JS/CSS files a build's index.html loads. Deduplicated: the CSS is
 *  listed twice (preload + stylesheet), and addAll rejects duplicates. */
const bundleUrls = (html) => [
  ...new Set([...html.matchAll(/(?:src|href)="(\/_expo\/[^"]+)"/g)].map((match) => match[1])),
];

// Cache the app itself up front. The page that registers this worker has already
// loaded its bundle, so it would otherwise only work offline from the second visit.
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const response = await fetch(SHELL, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`index.html responded ${response.status}`);
      await cache.addAll(bundleUrls(await response.clone().text()));
      await cache.put(SHELL, response);
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      // Only this app's caches, in case another app ever shares the origin.
      const stale = keys.filter((key) => key.startsWith('gradiate-mobile-') && key !== CACHE);
      await Promise.all(stale.map((key) => caches.delete(key)));
      await self.clients.claim();
    })()
  );
});

/** Keep the newest index.html and drop bundles from older builds (5 MB each). */
async function updateShell(response) {
  const cache = await caches.open(CACHE);
  const current = bundleUrls(await response.clone().text());
  await cache.addAll(await missingFrom(cache, current));
  await cache.put(SHELL, response);
  for (const request of await cache.keys()) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith(BUNDLE_PATH) && !current.includes(pathname)) await cache.delete(request);
  }
}

async function missingFrom(cache, urls) {
  const hits = await Promise.all(urls.map((url) => cache.match(url)));
  return urls.filter((_, i) => !hits[i]);
}

/** Never caches HTML: a host may answer a missing file with index.html and a 200. */
async function fetchAndCache(request) {
  const response = await fetch(request);
  if (response.ok && !isHtml(response)) {
    const copy = response.clone();
    const cache = await caches.open(CACHE);
    await cache.put(request, copy);
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Opening the app: newest version first, the saved one when offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && isHtml(response)) {
            event.waitUntil(updateShell(response.clone()).catch(() => {}));
          }
          return response;
        })
        .catch(async () => (await caches.match(SHELL)) ?? Response.error())
    );
    return;
  }

  // Hashed build files never change, so the saved copy is always right.
  if (url.pathname.startsWith(BUNDLE_PATH) || url.pathname.startsWith('/assets/')) {
    event.respondWith(caches.match(request).then((hit) => hit ?? fetchAndCache(request)));
    return;
  }

  // Icons, manifest: newest first, saved copy when offline.
  event.respondWith(
    fetchAndCache(request).catch(async () => (await caches.match(request)) ?? Response.error())
  );
});
