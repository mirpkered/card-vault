import { describe, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { emptyVault, srgWorkbookDiscrepancyId } from '../../src/domain';
import worker, { assertExpectedRevision, githubResponseError, migrateRemoteSnapshot, serializeCanonicalSnapshot, type Env } from './index';

describe('sync availability errors', () => {
  it('reports missing or malformed configuration without exposing setting values', async () => {
    const env: Env = { ASSETS: { fetch: async () => new Response('not found', { status: 404 }) } };
    const health = await worker.fetch(new Request('https://collect.example/api/health'), env);
    expect(health.status).toBe(200);
    await expect(health.json()).resolves.toEqual({ ok: true, configured: false });
    const data = await worker.fetch(new Request('https://collect.example/api/data'), env);
    const body = await data.json() as { error: string; message: string };
    expect(data.status).toBe(503);
    expect(body.error).toBe('sync_not_configured');
    expect(body.message).not.toContain('SESSION_ENCRYPTION_KEY');

    const malformed: Env = {
      ...env,
      GITHUB_APP_CLIENT_ID: 'test-client-id',
      GITHUB_APP_CLIENT_SECRET: 'test-client-secret',
      GITHUB_ALLOWED_LOGIN: 'test-user',
      GITHUB_REPO_OWNER: 'invalid/owner',
      GITHUB_REPO_NAME: 'private-data',
      SESSION_ENCRYPTION_KEY: 'test-key-that-is-longer-than-thirty-two-bytes',
    };
    const invalidHealth = await worker.fetch(new Request('https://collect.example/api/health'), malformed);
    await expect(invalidHealth.json()).resolves.toEqual({ ok: true, configured: false });
  });

  it('maps GitHub rate limits to a retryable service response and preserves Retry-After', async () => {
    const cause = await githubResponseError(new Response(JSON.stringify({ message: 'API rate limit exceeded' }), { status: 403, headers: { 'X-RateLimit-Remaining': '0', 'Retry-After': '17' } }));
    expect(cause).toMatchObject({ status: 503, code: 'github_rate_limited', retryAfter: '17' });
  });

  it('keeps GitHub authentication and upstream service failures distinct', async () => {
    await expect(githubResponseError(new Response('{}', { status: 401 }))).resolves.toMatchObject({ status: 401, code: 'unauthorized' });
    await expect(githubResponseError(new Response('{}', { status: 500 }))).resolves.toMatchObject({ status: 502, code: 'github_request_failed' });
  });

  it('does not echo private upstream diagnostics to the browser', async () => {
    const result = await githubResponseError(new Response(JSON.stringify({ message: 'synthetic private repo identifier and response detail' }), { status: 500 }));
    expect(result.message).toBe('GitHub repository request failed (500).');
    expect(result.message).not.toContain('synthetic private repo identifier');
  });
});

describe('private sync access and response isolation', () => {
  const env: Env = {
    ASSETS: { fetch: async () => new Response('not found', { status: 404 }) },
    GITHUB_APP_CLIENT_ID: 'synthetic-client',
    GITHUB_APP_CLIENT_SECRET: 'synthetic-client-secret',
    GITHUB_ALLOWED_LOGIN: 'synthetic-user',
    GITHUB_REPO_OWNER: 'synthetic-owner',
    GITHUB_REPO_NAME: 'synthetic-private-data',
    GITHUB_REPO_BRANCH: 'main',
    SESSION_ENCRYPTION_KEY: 'synthetic-session-encryption-key-longer-than-thirty-two-bytes',
  };

  it('requires an authenticated session for private reads and does not cache or disclose request data', async () => {
    for (const path of ['/api/session', '/api/data', '/api/revision', '/api/personal-catalog-artwork']) {
      const response = await worker.fetch(new Request('https://collect.example' + path), env);
      const body = await response.text();
      expect(response.status).toBe(401);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
      expect(body).not.toContain('synthetic-private-data');
      expect(body).not.toContain('synthetic-client-secret');
      expect(response.headers.get('Set-Cookie')).toBeNull();
    }
  });

  it('reads only the dedicated artwork file for a valid owner session and serves it without caching', async () => {
    const keyHash = await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(env.SESSION_ENCRYPTION_KEY));
    const key = await webcrypto.subtle.importKey('raw', keyHash, 'AES-GCM', false, ['encrypt']);
    const cookieFor = async (login: string, accessExpiresAt: number) => {
      const iv = webcrypto.getRandomValues(new Uint8Array(12));
      const cipher = await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify({ login, accessToken: 'synthetic-session', refreshToken: 'synthetic-refresh', accessExpiresAt, refreshExpiresAt: Date.now() + 360_000 })));
      return `collect_everything_session=${Buffer.concat([iv, Buffer.from(cipher)]).toString('base64url')}`;
    };
    const photo = { format: 'ce-private-superchargers-photos-v1', images: [{ name: 'Only a fixture', url: 'https://skylanderscharacterlist.com/wp-content/uploads/2020/01/fixture.png' }] };
    const encoded = Buffer.from(JSON.stringify(photo), 'utf8');
    const fetchMock = vi.fn(async () => Response.json({ type: 'file', size: encoded.length, encoding: 'base64', content: encoded.toString('base64').replace(/.{60}/g, '$&\n'), download_url: 'https://private.example/not-returned' }));
    vi.stubGlobal('crypto', webcrypto);
    vi.stubGlobal('fetch', fetchMock);
    try {
      const request = async (login: string, accessExpiresAt: number) => new Request('https://collect.example/api/personal-catalog-artwork', { headers: { Cookie: await cookieFor(login, accessExpiresAt) } });
      expect((await worker.fetch(await request('other-user', Date.now() + 120_000), env)).status).toBe(401);
      expect((await worker.fetch(await request('synthetic-user', Date.now() - 120_000), env)).status).toBe(401);
      expect(fetchMock).not.toHaveBeenCalled();
      const response = await worker.fetch(await request('synthetic-user', Date.now() + 120_000), env);
      expect(response.status).toBe(200);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
      await expect(response.json()).resolves.toEqual(photo);
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith('https://api.github.com/repos/synthetic-owner/synthetic-private-data/contents/catalog-artwork/personal-photo-references.v1.json?ref=main', expect.objectContaining({ redirect: 'manual' }));
      fetchMock.mockResolvedValueOnce(Response.json({ unexpected: 'do not disclose' }));
      const invalid = await worker.fetch(await request('synthetic-user', Date.now() + 120_000), env);
      expect(invalid.status).toBe(502);
      expect(await invalid.text()).not.toContain('do not disclose');
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 302, headers: { Location: 'https://private.example/not-returned' } }));
      const redirected = await worker.fetch(await request('synthetic-user', Date.now() + 120_000), env);
      expect(redirected.status).toBe(502);
      expect(redirected.headers.get('Location')).toBeNull();
      await expect(redirected.json()).resolves.toMatchObject({ error: 'artwork_redirect' });
      expect(fetchMock).toHaveBeenCalledTimes(3);

    } finally { vi.unstubAllGlobals(); }
  });

  it('rejects a private write without a session before contacting GitHub', async () => {
    const originalFetch = globalThis.fetch;
    let upstreamCalls = 0;
    globalThis.fetch = async () => { upstreamCalls += 1; throw new Error('unexpected upstream request'); };
    try {
      const response = await worker.fetch(new Request('https://collect.example/api/data', {
        method: 'PUT',
        headers: { Origin: 'https://collect.example', 'X-Collect-Everything-Request': '1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ expectedRevision: null, data: { synthetic: 'never disclose' } }),
      }), env);
      const body = await response.text();
      expect(response.status).toBe(401);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(response.headers.get('Set-Cookie')).toBeNull();
      expect(body).not.toContain('never disclose');
      expect(upstreamCalls).toBe(0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('rejects cross-origin writes without contacting GitHub', async () => {
    const originalFetch = globalThis.fetch;
    let upstreamCalls = 0;
    globalThis.fetch = async () => { upstreamCalls += 1; throw new Error('unexpected upstream request'); };
    try {
      const response = await worker.fetch(new Request('https://collect.example/api/data', {
        method: 'PUT',
        headers: { Origin: 'https://attacker.example', 'X-Collect-Everything-Request': '1', 'Content-Type': 'application/json' },
        body: '{}',
      }), env);
      expect(response.status).toBe(403);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(upstreamCalls).toBe(0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe('canonical private snapshots', () => {
  it('serves schema 2 snapshots as migrated data without changing their source', () => {
    const old = emptyVault() as unknown as { schemaVersion: number; updatedAt: string; catalog: Record<string, any> };
    old.schemaVersion = 2;
    old.catalog.series = old.catalog.series
      .filter((series: { id: string }) => series.id !== 'series:media:snl-dvds')
      .map(({ category: _category, ...series }: { category?: string; id: string }) => series);
    Object.assign(old.catalog, { sets: old.catalog.sets.filter((set: { id: string }) => set.id !== 'set:media:snl-dvds:collection').map(({ tracked: _tracked, ...set }: { tracked?: boolean; id: string }) => set) });
    old.catalog.cards.push({ id: 'set:kayou-naruto-nrea02:R001', setId: 'set:kayou-naruto-nrea02', number: 'R001', name: 'Test card' });
    old.catalog.ownership.push({ cardId: 'set:kayou-naruto-nrea02:R001', personal: 2, duplicates: 1, incoming: 1, updatedAt: '2026-01-01T00:00:00.000Z' });
    const original = JSON.stringify(old);

    const migrated = migrateRemoteSnapshot(old);

    expect(migrated.schemaVersion).toBe(11);
    expect(migrated.catalog.cards).toContainEqual({ id: 'set:kayou-naruto-nrea02:R001', setId: 'set:kayou-naruto-nrea02', number: 'R001', name: 'Test card' });
    expect(migrated.catalog.ownership[0]).toMatchObject({ owned: true });
    expect(migrated.catalog.ownership[0]).not.toHaveProperty('personal');
    expect(migrated.ownershipMigrationBackups[0].ownershipRecords[0]).toMatchObject({ personal: 2, duplicates: 1, incoming: 1 });
    expect(migrated.catalog.series.find((series) => series.id === 'series:media:snl-dvds')).toMatchObject({ category: 'media' });
    expect(JSON.stringify(old)).toBe(original);
  });

  it('still rejects unsupported or invalid snapshots', () => {
    expect(() => migrateRemoteSnapshot({ schemaVersion: 99 })).toThrow('unsupported schema or invalid catalog records');
  });

  it('preserves workbook audit history in the synchronized canonical snapshot', () => {
    const vault = emptyVault();
    const setId = 'set:srg-switch:nintendo-switch:tc-001:example-release';
    vault.srgWorkbookReviewDecisions = [{
      id: srgWorkbookDiscrepancyId(setId, 'complete'), setId, releaseName: 'Example Release', sourceRow: 3,
      indicator: 'complete', status: 'noticed', updatedAt: '2026-12-04T12:00:00.000Z', reviewedCardIds: ['example:title'],
    }];
    const migrated = migrateRemoteSnapshot(vault);
    const saved = JSON.parse(serializeCanonicalSnapshot(migrated)) as typeof vault;
    expect(saved.srgWorkbookReviewDecisions).toEqual(vault.srgWorkbookReviewDecisions);
  });
});

describe('private snapshot revisions', () => {
  it('accepts the revision currently stored in the private repository', () => {
    expect(() => assertExpectedRevision('abc123', 'abc123')).not.toThrow();
  });

  it('rejects a write based on a stale revision', () => {
    expect(() => assertExpectedRevision('old-revision', 'new-revision')).toThrow('Revision conflict');
  });

  it('allows only an explicit first write when no snapshot exists', () => {
    expect(() => assertExpectedRevision(null, null)).not.toThrow();
    expect(() => assertExpectedRevision('unexpected', null)).toThrow('Revision conflict');
    expect(() => assertExpectedRevision(null, 'already-created')).toThrow('Revision conflict');
  });
});

describe('private snapshot storage', () => {
  it('writes a compact but complete snapshot to leave room under the size limit', () => {
    const vault = emptyVault();
    vault.catalog.cards.push({ id: 'set:kayou-naruto-nrea02:01', setId: 'set:kayou-naruto-nrea02', number: '01', name: 'Card one' });
    const compact = serializeCanonicalSnapshot(vault);
    expect(compact).toBe(JSON.stringify(vault));
    expect(compact).not.toContain('\n  ');
    expect(JSON.parse(compact)).toEqual(vault);
    expect(compact.length).toBeLessThan(JSON.stringify(vault, null, 2).length);
  });
});

describe('public Super Rare Games catalog discovery', () => {
  const request = () => new Request('https://collect.example/api/catalog/srg/releases');
  const env: Env = { ASSETS: { fetch: async () => new Response('not found', { status: 404 }) } };

  it('parses both platform release formats from the official product feed and excludes bundles', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(JSON.stringify({ products: [
      { id: 1, title: 'TC#152: Out of Sight - Trading Card Booster Pack', handle: 'tc-152-out-of-sight-trading-card-booster-pack', product_type: 'Trading Cards', body_html: '<p>Release Date: 12th March, 2026</p>' },
      { id: 2, title: 'SW2 TC#04: Little Rocket Lab - Trading Card Pack', handle: 'sw2-tc-04-little-rocket-lab-trading-card-pack', product_type: 'Trading Cards' },
      { id: 3, title: 'MTC#48: Bundle - Trading Card Bundle', handle: 'mtc-48-bundle', product_type: 'Trading Cards' },
    ] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    try {
      const response = await worker.fetch(request(), env);
      const body = await response.json() as { releases: Array<{ platformId: string; releaseNumber: string; gameTitle: string; releaseDate?: string; verificationStatus: string }> };
      expect(response.status).toBe(200);
      expect(body.releases).toHaveLength(2);
      expect(body.releases).toEqual(expect.arrayContaining([
        expect.objectContaining({ platformId: 'nintendo-switch', releaseNumber: '152', gameTitle: 'Out of Sight', releaseDate: '2026-03-12', verificationStatus: 'verified' }),
        expect.objectContaining({ platformId: 'nintendo-switch-2', releaseNumber: '004', gameTitle: 'Little Rocket Lab', verificationStatus: 'verified' }),
      ]));
    } finally { globalThis.fetch = originalFetch; }
  });

  it('paginates the public all-products feed when Shopify omits Link headers', async () => {
    const originalFetch = globalThis.fetch;
    const requested: URL[] = [];
    globalThis.fetch = async (input) => {
      const url = new URL(String(input));
      requested.push(url);
      if (url.pathname !== '/collections/all/products.json') {
        return new Response(JSON.stringify({ products: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.searchParams.get('page') === '2') {
        return new Response(JSON.stringify({ products: [{ id: 164, title: 'TC#164: KILL KNIGHT - Trading Card Booster Pack', handle: 'tc-164-kill-knight-trading-card-booster-pack', product_type: 'Trading Cards' }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      const products = Array.from({ length: 250 }, (_, index) => ({ id: index + 1000, title: `Unrelated product ${index}`, handle: `unrelated-product-${index}`, product_type: 'Merch' }));
      return new Response(JSON.stringify({ products }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    try {
      const response = await worker.fetch(request(), env);
      const body = await response.json() as { releases: Array<{ platformId: string; releaseNumber: string; gameTitle: string }> };
      expect(response.status).toBe(200);
      expect(body.releases).toEqual([expect.objectContaining({ platformId: 'nintendo-switch', releaseNumber: '164', gameTitle: 'KILL KNIGHT' })]);
      expect(requested.some((url) => url.pathname === '/collections/all/products.json' && url.searchParams.get('page') === '2')).toBe(true);
    } finally { globalThis.fetch = originalFetch; }
  });

  it('honors Retry-After for a rate-limited official feed and retries safely', async () => {
    const originalFetch = globalThis.fetch;
    let attempts = 0;
    globalThis.fetch = async () => {
      attempts++;
      if (attempts === 1) return new Response('rate limited', { status: 429, headers: { 'Retry-After': '0' } });
      return new Response(JSON.stringify({ products: [{ id: 164, title: 'TC#164: KILL KNIGHT - Trading Card Booster Pack', handle: 'tc-164-kill-knight-trading-card-booster-pack', product_type: 'Trading Cards' }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    try {
      const response = await worker.fetch(request(), env);
      const body = await response.json() as { releases: Array<{ releaseNumber: string }> };
      expect(response.status).toBe(200);
      expect(body.releases.map((release) => release.releaseNumber)).toEqual(['164']);
      expect(attempts).toBe(2);
    } finally { globalThis.fetch = originalFetch; }
  });

  it('reuses a successful discovery snapshot and deduplicates repeated product records', async () => {
    const originalFetch = globalThis.fetch;
    const originalCaches = Object.getOwnPropertyDescriptor(globalThis, 'caches');
    const entries = new Map<string, Response>();
    const cache = {
      match: async (request: Request) => entries.get(request.url)?.clone(),
      put: async (request: Request, response: Response) => { entries.set(request.url, response.clone()); },
    };
    Object.defineProperty(globalThis, 'caches', { configurable: true, value: { default: cache } });
    let upstreamCalls = 0;
    globalThis.fetch = async () => {
      upstreamCalls++;
      const product = { id: 152, title: 'TC#152: Out of Sight - Trading Card Booster Pack', handle: 'tc-152-out-of-sight-trading-card-booster-pack', product_type: 'Trading Cards' };
      return new Response(JSON.stringify({ products: [product, product] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    try {
      const first = await worker.fetch(request(), env);
      const firstBody = await first.json() as { releases: Array<{ platformId: string; releaseNumber: string; gameTitle: string }> };
      const second = await worker.fetch(request(), env);
      const secondBody = await second.json() as { releases: Array<{ platformId: string; releaseNumber: string; gameTitle: string }> };
      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
      expect(first.headers.get('Cache-Control')).toContain('max-age=900');
      expect(firstBody.releases).toHaveLength(1);
      expect(firstBody.releases[0]).toMatchObject({ platformId: 'nintendo-switch', releaseNumber: '152', gameTitle: 'Out of Sight' });
      expect(secondBody.releases).toEqual(firstBody.releases);
      expect(upstreamCalls).toBe(1);
    } finally {
      globalThis.fetch = originalFetch;
      if (originalCaches) Object.defineProperty(globalThis, 'caches', originalCaches);
      else Reflect.deleteProperty(globalThis, 'caches');
    }
  });

  it('returns a safe error if all official catalog sources fail', async () => {
    const originalFetch = globalThis.fetch;
    let attempts = 0;
    globalThis.fetch = async () => { attempts++; return new Response('unavailable', { status: 429, headers: { 'Retry-After': '0' } }); };
    try {
      const response = await worker.fetch(request(), env);
      const body = await response.json() as { error: string; message: string };
      expect(response.status).toBe(502);
      expect(body.error).toBe('catalog_unavailable');
      expect(body.message).toContain('existing collection was not changed');
      expect(attempts).toBe(3);
    } finally { globalThis.fetch = originalFetch; }
  });
});
