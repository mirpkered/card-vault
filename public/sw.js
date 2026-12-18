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
  // Cache Storage is an offline enhancement. Keep the update installable if
  // iOS rejects a cache write; the online response remains available at runtime.
  try { await cache.put(indexUrl, new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })); } catch { /* Keep the prior shell as an offline fallback. */ }

  const bundleUrls = [...html.matchAll(/(?:src|href)=["']([^"']+\.(?:js|css)(?:\?[^"']*)?)["']/g)]
    .map((match) => new URL(match[1], indexUrl).href);
  await Promise.allSettled(bundleUrls.map(async (assetUrl) => {
    const assetResponse = await fetch(assetUrl, { cache: 'reload' });
    if (!assetResponse.ok && assetResponse.type !== 'opaque') return;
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

async function cacheHasCompleteShell(cache) {
  try {
    const indexUrl = new URL('./index.html', self.location.href);
    const index = await cache.match(indexUrl);
    if (!index) return false;
    const html = await index.text();
    const bundleUrls = [...html.matchAll(/(?:src|href)=["']([^"']+\.(?:js|css)(?:\?[^"']*)?)["']/g)]
      .map((match) => new URL(match[1], indexUrl).href);
    return bundleUrls.length > 0 && (await Promise.all(bundleUrls.map((url) => cache.match(url)))).every(Boolean);
  } catch { return false; }
}

async function findCompleteAppCache(currentCache) {
  if (await cacheHasCompleteShell(currentCache)) return currentCache;
  try {
    for (const key of await caches.keys()) {
      if (key === CACHE || !APP_CACHE.test(key)) continue;
      const candidate = await caches.open(key);
      if (await cacheHasCompleteShell(candidate)) return candidate;
    }
  } catch { /* Cache enumeration is an offline optimization. */ }
  return null;
}

async function matchAppRequest(cache, request) {
  const hit = await cache.match(request);
  if (hit) return hit;
  const fallback = await findCompleteAppCache(cache);
  return fallback ? await fallback.match(request) : null;
}

async function pruneOldAppCachesIfReady(cache) {
  if (!(await cacheHasCompleteShell(cache))) return;
  const keys = await caches.keys();
  await Promise.all(keys.filter((key) => key !== CACHE && APP_CACHE.test(key)).map((key) => caches.delete(key)));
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

    if (await cacheHasCompleteShell(current)) {
      await Promise.all(keys.filter((key) => key !== CACHE && APP_CACHE.test(key)).map((key) => caches.delete(key)));
    }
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
      await pendingSkylandersCacheWrites.get(pair.retry.href);
      const cache = await caches.open(CACHE);
      const response = await cache.match(pair.retry.href);
      if (response) {
        await cache.put(pair.source.href, response.clone());
        await cache.delete(pair.retry.href);
      }
    })());
  }
});

const pendingSkylandersCacheWrites = new Map();

function isSkylandersArtwork(url) {
  return url.protocol === 'https:' && !url.port && (
    (url.hostname === 'skylanderscharacterlist.com' && /^\/wp-content\/uploads\/\d{4}\/\d{2}\//.test(url.pathname)) ||
    (url.hostname === 'www.nintendo.com' && /^\/eu\/media\/images\/05_packshots\/amiibo_1\/CI(?:16)?_Skylanders/.test(url.pathname))
  );
}

function serveSkylandersArtwork(event, request, url) {
  const retry = url.searchParams.has('__ce_image_retry');
  const lookup = caches.open(CACHE).then(cache => matchAppRequest(cache, request)).catch(() => undefined);
  let cacheCopy;
  const picture = (async () => {
    let timer;
    const hit = await Promise.race([lookup, new Promise(resolve => { timer = setTimeout(resolve, 150); })]);
    clearTimeout(timer);
    if (hit) return hit;
    const response = retry ? await fetch(request, { cache: 'reload' }) : await fetch(request);
    if (response.ok || response.type === 'opaque') cacheCopy = response.clone();
    return response;
  })();
  event.respondWith(picture);
  const write = picture.then(async () => {
    if (!cacheCopy) return;
    const cache = await caches.open(CACHE);
    const keys = await cache.keys();
    const remoteImages = keys.filter(key => new URL(key.url).origin !== self.location.origin);
    if (remoteImages.length >= 60) await cache.delete(remoteImages[0]);
    await cache.put(request, cacheCopy);
  }).catch(() => { /* A cache failure never blocks a photo. */ });
  if (retry) {
    pendingSkylandersCacheWrites.set(url.href, write);
    void write.finally(() => {
      if (pendingSkylandersCacheWrites.get(url.href) === write) pendingSkylandersCacheWrites.delete(url.href);
    });
  }
  event.waitUntil(write);
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) return;
  if (url.origin !== self.location.origin && !request.destination.includes('image')) return;

  if (request.destination === 'image' && isSkylandersArtwork(url)) {
    serveSkylandersArtwork(event, request, url);
    return;
  }

  // An image load failure can mean an older cache entry is an opaque error
  // response. A one-time cache-busted retry must bypass that entry and reload
  // from the origin. Once the browser confirms the image loaded, the message
  // handler promotes this response to the stable source URL for offline use.
  if (url.origin !== self.location.origin && request.destination === 'image' && url.searchParams.has('__ce_image_retry')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await matchAppRequest(cache, request);
      if (hit) return hit;
      const response = await fetch(request, { cache: 'reload' });
      if (response.ok || response.type === 'opaque') {
        const keys = await cache.keys();
        const remoteImages = keys.filter((key) => key.destination === 'image' && new URL(key.url).origin !== self.location.origin);
        if (remoteImages.length >= 60) await cache.delete(remoteImages[0]);
        try { await cache.put(request, response.clone()); } catch { /* Return the network response even when caching fails. */ }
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
        if (response.ok) {
          try { await cache.put(request, response.clone()); } catch { /* The network response is still usable. */ }
          try { await cache.put(new URL('./index.html', self.location.href), response.clone()); } catch { /* Preserve online navigation if caching fails. */ }
          try { await pruneOldAppCachesIfReady(cache); } catch { /* Keep older caches if cleanup fails. */ }
        }
        return response;
      } catch {
        const fallback = await findCompleteAppCache(cache) || cache;
        return await fallback.match(request)
          || await fallback.match(new URL('./index.html', self.location.href))
          || Response.error();
      }
    }

    const hit = await matchAppRequest(cache, request);
    if (hit) return hit;

    const response = await fetch(request);
    if (response.ok || response.type === 'opaque') {
      if (request.destination === 'image' && url.origin !== self.location.origin) {
        const keys = await cache.keys();
        const remoteImages = keys.filter((key) => key.destination === 'image' && new URL(key.url).origin !== self.location.origin);
        if (remoteImages.length >= 60) await cache.delete(remoteImages[0]);
      }
      try { await cache.put(request, response.clone()); } catch { /* Return the network response even when caching fails. */ }
    }
    try { await pruneOldAppCachesIfReady(cache); } catch { /* Keep older caches if cleanup fails. */ }
    return response;
  })());
});
