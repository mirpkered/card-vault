import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const workerTemplate = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');

class MockResponse {
  constructor(body = '', { ok = true, type = 'basic' } = {}) { this.body = body; this.ok = ok; this.type = type; this.bodyUsed = false; }
  clone() {
    if (this.bodyUsed) throw new TypeError('Response body is already used.');
    return new MockResponse(this.body, { ok: this.ok, type: this.type });
  }
  async text() { this.bodyUsed = true; return this.body; }
  static error() { return new MockResponse('', { ok: false }); }
}

class MockCache {
  constructor() { this.records = new Map(); }
  key(request) { return typeof request === 'string' ? request : request.url ?? String(request); }
  async addAll() { throw new Error('Shell assets must be cached using their fetched responses directly.'); }
  async put(request, response) {
    const key = this.key(request);
    const storedRequest = typeof request === 'string' || !request.url ? { url: key, destination: '' } : request;
    this.records.set(key, { request: storedRequest, response });
  }
  async match(request) { return this.records.get(this.key(request))?.response; }
  async keys() { return [...this.records.values()].map(({ request }) => request); }
}

class MockCacheStorage {
  constructor(initial = {}) { this.stores = new Map(Object.entries(initial)); }
  async open(name) {
    if (!this.stores.has(name)) this.stores.set(name, new MockCache());
    return this.stores.get(name);
  }
  async keys() { return [...this.stores.keys()]; }
  async delete(name) { return this.stores.delete(name); }
}

function setupWorker({ buildId, cacheStorage, activeScriptURL = null, fetcher } = {}) {
  const events = new Map();
  const calls = { skipWaiting: 0, claim: 0 };
  const self = {
    location: { href: 'https://vault.example/card-vault/sw.js', origin: 'https://vault.example' },
    registration: { active: activeScriptURL ? { scriptURL: activeScriptURL } : null },
    addEventListener(type, listener) { events.set(type, listener); },
    skipWaiting: async () => { calls.skipWaiting += 1; },
    clients: { claim: async () => { calls.claim += 1; } },
  };
  const caches = cacheStorage ?? new MockCacheStorage();
  const fetch = fetcher ?? (async (request) => {
    const url = typeof request === 'string' ? request : request.url ?? request.href;
    if (url.endsWith('/index.html')) return new MockResponse('<link rel="stylesheet" href="/card-vault/assets/app.css"><script src="/card-vault/assets/app.js"></script>');
    return new MockResponse();
  });
  const workerSource = workerTemplate.replace("const BUILD_ID = '__APP_BUILD_ID__';", `const BUILD_ID = ${JSON.stringify(buildId)};`);
  vm.runInNewContext(workerSource, { self, caches, fetch, URL, Response: MockResponse, Promise, setTimeout, clearTimeout });
  return {
    self, caches, calls,
    async dispatch(type, detail = {}, ignoreBackground = false) {
      const waits = [];
      let responsePromise;
      const event = { ...detail, waitUntil(promise) { waits.push(promise); }, respondWith(promise) { responsePromise = Promise.resolve(promise); } };
      events.get(type)(event);
      if (!ignoreBackground) await Promise.all(waits);
      return responsePromise ? responsePromise : undefined;
    },
  };
}

test('migrates the legacy v9 app cache, preserves remote card images, and leaves unrelated caches intact', async () => {
  const legacy = new MockCache();
  const imageRequest = { url: 'https://images.example/card-001.jpg', method: 'GET', destination: 'image' };
  const imageResponse = new MockResponse('old card artwork', { type: 'opaque' });
  await legacy.put(imageRequest, imageResponse);
  const cacheStorage = new MockCacheStorage({
    'collect-everything-v9': legacy,
    'some-other-app-cache': new MockCache(),
  });
  const worker = setupWorker({
    buildId: 'build-1234567890',
    activeScriptURL: 'https://vault.example/card-vault/sw.js',
    cacheStorage,
  });

  await worker.dispatch('install');
  assert.equal(worker.calls.skipWaiting, 1, 'the old v9 app has no update prompt, so its first migration activates safely');
  assert.ok((await cacheStorage.keys()).includes('collect-everything-app-build-1234567890'));

  await worker.dispatch('activate');
  const keys = await cacheStorage.keys();
  assert.ok(!keys.includes('collect-everything-v9'));
  assert.ok(keys.includes('some-other-app-cache'));
  const current = await cacheStorage.open('collect-everything-app-build-1234567890');
  assert.equal((await current.match('https://vault.example/card-vault/index.html')).body.includes('/assets/app.js'), true);
  assert.ok((await current.match('https://vault.example/card-vault/assets/app.js')));
  assert.equal((await current.match(imageRequest)).body, 'old card artwork');
  assert.equal(worker.calls.claim, 1);
});

test('fresh installs do not skip waiting and later updates wait for the user command', async () => {
  const freshInstall = setupWorker({ buildId: 'fresh-install' });
  await freshInstall.dispatch('install');
  assert.equal(freshInstall.calls.skipWaiting, 0, 'a first installation uses the browser’s normal install lifecycle');
  const freshCache = await freshInstall.caches.open('collect-everything-app-fresh-install');
  assert.ok(await freshCache.match('https://vault.example/card-vault/invincible-catalog.json'), 'the Invincible checklist must be available offline after installation');
  assert.ok(await freshCache.match('https://vault.example/card-vault/mtg-final-fantasy-catalog.json'), 'the MTG catalog must be available offline after installation');

  const worker = setupWorker({
    buildId: 'build-abcdef123456',
    activeScriptURL: 'https://vault.example/card-vault/sw.js',
    cacheStorage: new MockCacheStorage({ 'collect-everything-app-build-older': new MockCache() }),
  });
  await worker.dispatch('install');
  assert.equal(worker.calls.skipWaiting, 0, 'subsequent app versions stay waiting until Update now is chosen');

  await worker.dispatch('message', { data: { type: 'SKIP_WAITING' } });
  assert.equal(worker.calls.skipWaiting, 1);

  let versionReply;
  await worker.dispatch('message', { data: { type: 'GET_BUILD_ID' }, ports: [{ postMessage(value) { versionReply = value; } }] });
  assert.deepEqual(JSON.parse(JSON.stringify(versionReply)), { buildId: 'build-abcdef123456' });
});

test('a changed build stamp versions the stable worker URL and its application cache', async () => {
  const firstBuild = setupWorker({ buildId: 'commit-first123' });
  const secondBuild = setupWorker({ buildId: 'commit-second456' });
  await firstBuild.dispatch('install');
  await secondBuild.dispatch('install');
  assert.equal(firstBuild.self.location.href, secondBuild.self.location.href, 'registrations keep one stable URL');
  assert.ok((await firstBuild.caches.keys()).includes('collect-everything-app-commit-first123'));
  assert.ok((await secondBuild.caches.keys()).includes('collect-everything-app-commit-second456'));
  assert.equal(firstBuild.calls.skipWaiting, 0);
  assert.equal(secondBuild.calls.skipWaiting, 0);
});

test('the cached index is available for offline navigation after activation', async () => {
  let offline = false;
  const worker = setupWorker({
    buildId: 'offline-check',
    fetcher: async (request) => {
      const url = typeof request === 'string' ? request : request.url ?? request.href;
      if (url.endsWith('/index.html')) return new MockResponse('<script src="/assets/app.js"></script>');
      if (offline) throw new Error('offline');
      return new MockResponse();
    },
  });
  await worker.dispatch('install');
  await worker.dispatch('activate');
  offline = true;
  const fallback = await worker.dispatch('fetch', {
    request: { method: 'GET', mode: 'navigate', url: 'https://vault.example/card-vault/', destination: 'document' },
  });
  assert.equal(fallback.body.includes('/assets/app.js'), true);
});

test('private sync API responses bypass service worker caching', async () => {
  let upstreamCalls = 0;
  const worker = setupWorker({
    buildId: 'sync-api-no-cache',
    fetcher: async () => { upstreamCalls++; return new MockResponse('{"ok":true}', { ok: true }); },
  });
  await worker.dispatch('install');
  await worker.dispatch('activate');
  // App shell pre-caching legitimately uses the network; only count requests
  // after activation when checking that private API calls bypass the worker.
  upstreamCalls = 0;
  const event = await worker.dispatch('fetch', {
    request: { method: 'GET', mode: 'cors', url: 'https://vault.example/api/data', destination: '' },
  });
  assert.equal(event, undefined, 'the service worker does not intercept the private API');
  assert.equal(upstreamCalls, 0, 'the page network stack handles private API requests directly');
  const cache = await worker.caches.open('collect-everything-app-sync-api-no-cache');
  assert.equal((await cache.keys()).some((request) => request.url.includes('/api/')), false);
});

test('a hanging image cache write must not delay the network image', async () => {
  const mainCache = new MockCache();
  await mainCache.put('https://vault.example/card-vault/index.html', new MockResponse('<script src="/card-vault/assets/app.js"></script>'));
  await mainCache.put('https://vault.example/card-vault/assets/app.js', new MockResponse('shell'));
  mainCache.put = () => new Promise(() => {});
  const cacheStorage = new MockCacheStorage({
    'collect-everything-app-photo-fixture': mainCache,
  });
  const worker = setupWorker({ buildId: 'photo-fixture', cacheStorage, fetcher: async () => new MockResponse('visible thumbnail', { type: 'opaque' }) });
  const eventHandler = worker.dispatch('fetch', {request:{method:'GET',url:'https://skylanderscharacterlist.com/wp-content/uploads/2015/07/Astroblast.png',destination:'image'}}, true);
  const result = await Promise.race([eventHandler, new Promise(resolve => setTimeout(() => resolve(null), 100))]);
  assert.equal(result?.body, 'visible thumbnail');
});

test('a stuck Skylanders cache read falls back to the network', async () => {
  const active = new MockCache();
  active.match = () => new Promise(() => {});
  const worker = setupWorker({
    buildId: 'photo-fixture',
    cacheStorage: new MockCacheStorage({ 'collect-everything-app-photo-fixture': active }),
    fetcher: async () => new MockResponse('network figure', { type: 'opaque' }),
  });
  const request = { method: 'GET', url: 'https://skylanderscharacterlist.com/wp-content/uploads/2015/07/Astroblast.png', destination: 'image' };
  const result = await Promise.race([
    worker.dispatch('fetch', { request }, true),
    new Promise(resolve => setTimeout(() => resolve(null), 500)),
  ]);
  assert.equal(result?.body, 'network figure');
});

test('a cached Skylanders photo remains available offline', async () => {
  const active = new MockCache();
  const request = { method: 'GET', url: 'https://www.nintendo.com/eu/media/images/05_packshots/amiibo_1/CI16_SkylandersSuperChargers_Bowser.jpg', destination: 'image' };
  await active.put(request, new MockResponse('cached figure', { type: 'opaque' }));
  const worker = setupWorker({
    buildId: 'photo-fixture',
    cacheStorage: new MockCacheStorage({ 'collect-everything-app-photo-fixture': active }),
    fetcher: async () => { throw new Error('Offline'); },
  });
  assert.equal((await worker.dispatch('fetch', { request })).body, 'cached figure');
});
