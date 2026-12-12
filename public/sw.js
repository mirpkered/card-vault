const BUILD_ID = '__APP_BUILD_ID__';
const CACHE = `collect-everything-app-${BUILD_ID}`;
const LEGACY_CACHE = /^collect-everything-v\d+$/;
const APP_CACHE = /^(?:collect-everything-v\d+|collect-everything-app-)/;
const SHELL_ASSETS = [
  './manifest.webmanifest',
  './favicon.png',
  './apple-touch-icon.png',
  './collect-icon-192.png',
  './collect-icon-512.png',
  './collect-icon.svg',
  './collect-wordmark.svg',
  './collect-wordmark.png',
  './vault.svg',
  './naruto-catalog.json',
  './fftcg-catalog.json',
  './union-arena-catalog.json',
  './mario-sports-superstars-catalog.json',
  './invincible-catalog.json',
  './mtg-final-fantasy-catalog.json',
  './pokemon-catalog.json',
];

async function cacheCurrentShell(cache) {
  const indexUrl = new URL('./index.html', self.location.href);
  const response = await fetch(indexUrl, { cache: 'reload' });
  if (!response.ok) throw new Error(`Could not cache the application shell (${response.status}).`);
  const html = await response.text();
  // Build a fresh response after reading the network response. This avoids
  // relying on a clone of a body that another browser cache layer may have
  // consumed while the service worker is being installed.
  await cache.put(indexUrl, new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));

  const bundleUrls = [...html.matchAll(/(?:src|href)=["']([^"']+\.(?:js|css)(?:\?[^"']*)?)["']/g)]
    .map((match) => new URL(match[1], indexUrl).href);
  // The app shell is required to run the new build. Pre-cached icons and
  // catalogs are optional: a transient failure on one must not abort the
  // whole service-worker install and leave Home Screen apps stuck on an old build.
  await Promise.all(bundleUrls.map(async (assetUrl) => {
    const assetResponse = await fetch(assetUrl, { cache: 'reload' });
    if (!assetResponse.ok && assetResponse.type !== 'opaque') throw new Error(`Could not cache application asset (${assetResponse.status}): ${assetUrl}`);
    await cache.put(assetUrl, assetResponse);
  }));
  await Promise.allSettled(SHELL_ASSETS.map(async (path) => {
    const assetUrl = new URL(path, self.location.href).href;
    const assetResponse = await fetch(assetUrl, { cache: 'reload' });
    if (!assetResponse.ok && assetResponse.type !== 'opaque') return;
    await cache.put(assetUrl, assetResponse);
  }));
}

function updateHasLegacyOwner(keys) {
  return keys.some((key) => LEGACY_CACHE.test(key))
    || keys.includes('collect-everything-app-unversioned');
}

function remoteImageRetryPair(sourceUrl, retryUrl) {
  try {
    const source = new URL(sourceUrl, self.location.href);
    const retry = new URL(retryUrl, self.location.href);
    if (source.origin === self.location.origin || source.origin !== retry.origin
      || !retry.searchParams.has('__ce_image_retry')) return null;
    retry.searchParams.delete('__ce_image_retry');
    return retry.href === source.href ? { source, retry: new URL(retryUrl, self.location.href) } : null;
  } catch { return null; }
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cacheCurrentShell(cache);

    // The v9 app has no update UI. Activate this first migration after it has
    // cached the new shell so the next Home Screen launch can use the new app.
    // Subsequent builds wait for the user to choose Update now.
    if (updateHasLegacyOwner(await caches.keys())) await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const current = await caches.open(CACHE);

    // The old v9 cache also held viewed card artwork. Carry its cross-origin
    // image responses forward before removing only app-owned cache versions.
    for (const key of keys.filter((name) => name !== CACHE && APP_CACHE.test(name))) {
      const oldCache = await caches.open(key);
      for (const request of await oldCache.keys()) {
        if (new URL(request.url).origin === self.location.origin) continue;
        const response = await oldCache.match(request);
        if (response && !(await current.match(request))) await current.put(request, response);
      }
    }

    await Promise.all(keys.filter((key) => key !== CACHE && APP_CACHE.test(key)).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting();
  if (event.data?.type === 'GET_BUILD_ID') event.ports?.[0]?.postMessage({ buildId: BUILD_ID });
  if (event.data?.type === 'REMOTE_IMAGE_LOADED') {
    event.waitUntil((async () => {
      const pair = remoteImageRetryPair(event.data.sourceUrl, event.data.retryUrl);
      if (!pair) return;
      const cache = await caches.open(CACHE);
      const response = await cache.match(pair.retry.href);
      if (response) {
        await cache.put(pair.source.href, response.clone());
        await cache.delete(pair.retry.href);
      }
    })());
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) return;
  if (url.origin !== self.location.origin && !request.destination.includes('image')) return;

  // An image load failure can mean an older cache entry is an opaque error
  // response. A one-time cache-busted retry must bypass that entry and reload
  // from the origin. Once the browser confirms the image loaded, the message
  // handler promotes this response to the stable source URL for offline use.
  if (url.origin !== self.location.origin && request.destination === 'image' && url.searchParams.has('__ce_image_retry')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(request);
      if (hit) return hit;
      const response = await fetch(request, { cache: 'reload' });
      if (response.ok || response.type === 'opaque') {
        const keys = await cache.keys();
        const remoteImages = keys.filter((key) => key.destination === 'image' && new URL(key.url).origin !== self.location.origin);
        if (remoteImages.length >= 60) await cache.delete(remoteImages[0]);
        await cache.put(request, response.clone());
      }
      return response;
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (request.mode === 'navigate') {
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      } catch {
        return await cache.match(request)
          || await cache.match(new URL('./index.html', self.location.href))
          || Response.error();
      }
    }

    const hit = await cache.match(request);
    if (hit) return hit;

    const response = await fetch(request);
    if (response.ok || response.type === 'opaque') {
      if (request.destination === 'image' && url.origin !== self.location.origin) {
        const keys = await cache.keys();
        const remoteImages = keys.filter((key) => key.destination === 'image' && new URL(key.url).origin !== self.location.origin);
        if (remoteImages.length >= 60) await cache.delete(remoteImages[0]);
      }
      await cache.put(request, response.clone());
    }
    return response;
  })());
});
