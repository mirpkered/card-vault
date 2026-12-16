import { parsePrivateArtwork, privateArtworkPath, privateArtworkRoute } from '../../src/personalCatalogArtwork';
import { photoPackMaxBytes } from '../../src/personalSkylandersPhotos';
import { migrateVault, type VaultData } from '../../src/domain';
import { parseSrgShopifyProducts, SRG_ALL_PRODUCTS_FEED_URL } from '../../src/srgCatalog';

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  GITHUB_APP_CLIENT_ID?: string;
  GITHUB_APP_CLIENT_SECRET?: string;
  SESSION_ENCRYPTION_KEY?: string;
  GITHUB_ALLOWED_LOGIN?: string;
  GITHUB_REPO_OWNER?: string;
  GITHUB_REPO_NAME?: string;
  GITHUB_REPO_BRANCH?: string;
}

const COOKIE = 'collect_everything_session';
const SNAPSHOT_PATH = 'current/collect-everything.v2.json';
// The vault may include thousands of catalog entries with image source URLs.
// Keep a hard bound while leaving room for the English Union Arena catalog.
const MAX_SNAPSHOT_BYTES = 16_000_000;
const API_VERSION = '2022-11-28';

type AuthSession = { login: string; accessToken: string; refreshToken: string; accessExpiresAt: number; refreshExpiresAt: number };
type RepositoryHead = { exists: boolean; revision: string | null; commitSha: string; treeSha: string };
type Canonical = RepositoryHead & { rawData: string | null; updatedAt: string | null };
type TokenResponse = { access_token: string; refresh_token: string; expires_in?: number; refresh_token_expires_in?: number };

class ServiceError extends Error {
  constructor(message: string, readonly status: number, readonly code: string, readonly retryAfter?: string) { super(message); this.name = 'ServiceError'; }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      if (url.pathname === '/api/health' && request.method === 'GET') return json({ ok: true, configured: isConfigured(env) });
      if (url.pathname === '/api/catalog/srg/releases' && request.method === 'GET') return await discoverSrgReleases(request);
      const protectedRoutes = ['/api/auth/device/start', '/api/auth/device/poll', '/api/auth/sign-out', '/api/session', '/api/data', '/api/revision', privateArtworkRoute];
      if (protectedRoutes.includes(url.pathname) && !isConfigured(env)) return json({ error: 'sync_not_configured', message: 'Private sync needs its GitHub App and encrypted session secrets configured on the Worker.' }, 503);
      if (url.pathname === '/api/auth/device/start' && request.method === 'POST') return await startDeviceFlow(request, env);
      if (url.pathname === '/api/auth/device/poll' && request.method === 'POST') return await pollDeviceFlow(request, env);
      if (url.pathname === '/api/auth/sign-out' && request.method === 'POST') { assertSameOrigin(request); return clearSession(); }
      if (url.pathname === '/api/session' && request.method === 'GET') {
        const { session, cookie } = await getSession(request, env);
        return json({ authenticated: true, login: session.login, expiresAt: session.accessExpiresAt }, 200, cookie);
      }
      if (url.pathname === privateArtworkRoute && request.method === 'GET') {
        // Optional artwork must not race the vault's normal token refresh.
        const { session } = await getSession(request, env, false);
        const { owner, repository, branch } = repositoryConfig(env);
        const response = await fetch(`https://api.github.com/repos/${owner}/${repository}/contents/${privateArtworkPath}?ref=${encodeURIComponent(branch)}`, {
          // This Worker's compatibility date does not support redirect:'error'.
          // Manual mode keeps the credential on api.github.com and permits us
          // to reject unexpected redirects without sending their locations.
          redirect: 'manual',
          headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${session.accessToken}`, 'User-Agent': 'CollectEverything/0.1', 'X-GitHub-Api-Version': API_VERSION },
        });
        if (response.status >= 300 && response.status < 400) throw new ServiceError('The personal artwork file redirected unexpectedly.', 502, 'artwork_redirect');
        if (response.status === 404) return json({ error: 'artwork_not_configured' }, 404);
        if (!response.ok) throw await githubResponseError(response);
        try {
          // The normal Contents response carries inline base64 for small files.
          // Do not follow download URLs or pass any GitHub metadata to the browser.
          const file = await readJsonLimited<{ type?: unknown; size?: unknown; encoding?: unknown; content?: unknown }>(response, photoPackMaxBytes * 2);
          if (file.type !== 'file' || file.encoding !== 'base64' || typeof file.size !== 'number'
            || !Number.isSafeInteger(file.size) || file.size < 1 || file.size > photoPackMaxBytes
            || typeof file.content !== 'string') throw new Error('Unexpected artwork file.');
          const bytes = Uint8Array.from(atob(file.content.replace(/\s/g, '')), value => value.charCodeAt(0));
          if (bytes.length !== file.size) throw new Error('Unexpected artwork file size.');
          const raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
          parsePrivateArtwork(raw);
          return new Response(raw, { status: 200, headers: jsonHeaders() });
        } catch {
          throw new ServiceError('The personal artwork configuration could not be loaded.', 502, 'invalid_personal_artwork');
        }
      }
      if (url.pathname === '/api/data' && request.method === 'GET') {
        const { session, cookie } = await getSession(request, env);
        const canonical = await getCanonical(env, session.accessToken);
        if (!canonical.exists || !canonical.rawData || !canonical.revision) {
          return json({ exists: false, data: null, revision: null, commitSha: canonical.commitSha, updatedAt: null }, 200, cookie);
        }
        return jsonVault(canonical.rawData, canonical.revision, canonical.commitSha, canonical.updatedAt, cookie);
      }
      if (url.pathname === '/api/revision' && request.method === 'GET') {
        const { session, cookie } = await getSession(request, env);
        const current = await getRepositoryHead(env, session.accessToken);
        return json({ exists: current.exists, revision: current.revision }, 200, cookie);
      }
      if (url.pathname === '/api/data' && request.method === 'PUT') {
        assertSameOrigin(request);
        const { session, cookie } = await getSession(request, env);
        const input = await readJsonLimited<{ expectedRevision?: unknown; data?: unknown }>(request, MAX_SNAPSHOT_BYTES);
        if (input.expectedRevision !== null && (typeof input.expectedRevision !== 'string' || !/^[a-f0-9]{40}$/i.test(input.expectedRevision))) throw new ServiceError('Invalid expected revision. Reload the private backup and try again.', 400, 'invalid_revision');
        let data: VaultData;
        try { data = migrateVault(input.data); }
        catch { throw new ServiceError('Invalid vault snapshot. Check the schema version and catalog relationships before syncing.', 400, 'invalid_snapshot'); }
        return json(await commitSnapshot(env, session, input.expectedRevision as string | null, data), 200, cookie);
      }
      return json({ error: 'not_found', message: 'This private sync route was not found.' }, 404);
    } catch (cause) {
      const error = cause instanceof Error ? cause : new Error('Unknown private sync failure.');
      const status = cause instanceof ServiceError ? cause.status : 502;
      const code = cause instanceof ServiceError ? cause.code : 'sync_failed';
      console.error(JSON.stringify({ event: 'private_sync_failed', route: url.pathname, status, code }));
      return json({ error: code, message: error.message }, status, undefined, cause instanceof ServiceError && cause.retryAfter ? { 'Retry-After': cause.retryAfter } : undefined);
    }
  },
};

async function discoverSrgReleases(request: Request): Promise<Response> {
  const cache = typeof caches === 'undefined' ? undefined : (caches as CacheStorage & { default?: Cache }).default;
  const cacheKey = new Request(new URL('/api/catalog/srg/releases', request.url), { method: 'GET' });
  let cached: Response | undefined;
  try { cached = await cache?.match(cacheKey); } catch { /* Discovery remains available when edge caching is unavailable. */ }
  if (cached) return cached;

  const sourceUrls = [SRG_ALL_PRODUCTS_FEED_URL];
  const outcomes = await Promise.all(sourceUrls.map(async (sourceUrl) => {
    try { return { sourceUrl, products: await fetchShopifyProducts(sourceUrl), error: undefined }; }
    catch (error) { return { sourceUrl, products: [] as Record<string, unknown>[], error: error instanceof Error ? error.message : 'Catalog source request failed.' }; }
  }));
  const successful = outcomes.filter((outcome) => !outcome.error);
  for (const outcome of outcomes) if (outcome.error) console.warn(JSON.stringify({ event: 'srg_catalog_source_failed', source: new URL(outcome.sourceUrl).pathname, message: outcome.error }));
  if (!successful.length) throw new ServiceError('Super Rare Games catalog is unavailable right now. Your existing collection was not changed.', 502, 'catalog_unavailable');

  const unique = new Map<string, Record<string, unknown>>();
  for (const product of successful.flatMap((outcome) => outcome.products)) {
    const key = String(product.id ?? product.handle ?? '');
    if (key) unique.set(key, product);
  }
  const checkedAt = new Date().toISOString();
  const result = parseSrgShopifyProducts([...unique.values()], checkedAt);
  result.warnings.push(...outcomes.filter((outcome) => outcome.error).map((outcome) => `${outcome.sourceUrl} could not be checked: ${outcome.error}`));
  const response = json(result);
  response.headers.set('Cache-Control', 'public, max-age=900');
  if (outcomes.every((outcome) => !outcome.error)) {
    try { await cache?.put(cacheKey, response.clone()); } catch { /* Caching is best effort; the official result remains usable. */ }
  }
  return response;
}

async function fetchShopifyProducts(firstPageUrl: string): Promise<Record<string, unknown>[]> {
  const products: Record<string, unknown>[] = [];
  let nextUrl: string | null = firstPageUrl;
  let pageCount = 0;
  while (nextUrl && pageCount < 4) {
    const currentUrl: URL = new URL(nextUrl);
    if (currentUrl.origin !== 'https://superraregames.com' || !currentUrl.pathname.endsWith('/products.json')) throw new ServiceError('The official product feed returned an unsafe pagination link.', 502, 'invalid_catalog_pagination');
    const response = await fetchShopifyPage(currentUrl);
    const length = Number(response.headers.get('content-length') ?? 0);
    if (length > 2_000_000) throw new ServiceError('The official product feed exceeded the safe response size.', 502, 'catalog_source_too_large');
    const text = await response.text();
    if (new TextEncoder().encode(text).length > 2_000_000) throw new ServiceError('The official product feed exceeded the safe response size.', 502, 'catalog_source_too_large');
    const data = JSON.parse(text) as { products?: unknown };
    if (!Array.isArray(data.products)) throw new ServiceError('The official product feed has an unsupported format.', 502, 'invalid_catalog_feed');
    for (const item of data.products) if (item && typeof item === 'object' && !Array.isArray(item)) products.push(item as Record<string, unknown>);
    const nextLink = response.headers.get('link')?.split(',').find((part) => /rel\s*=\s*"?next"?/i.test(part));
    const linkedNextUrl = nextLink?.match(/<([^>]+)>/)?.[1];
    if (linkedNextUrl) nextUrl = linkedNextUrl;
    else {
      const limit = Number(currentUrl.searchParams.get('limit'));
      // Shopify's public products.json feed may omit pagination links. When
      // the page is full, advance using its documented `page` query parameter.
      if (Number.isFinite(limit) && limit > 0 && Array.isArray(data.products) && data.products.length >= limit) {
        const nextPage = Number(currentUrl.searchParams.get('page') ?? '1') + 1;
        currentUrl.searchParams.set('page', String(nextPage));
        nextUrl = currentUrl.toString();
      } else nextUrl = null;
    }
    pageCount++;
  }
  if (nextUrl) throw new ServiceError('The official product feed has more pages than the safe discovery limit.', 502, 'catalog_feed_page_limit');
  return products;
}

async function fetchShopifyPage(url: URL): Promise<Response> {
  for (let attempt = 0; attempt < 3; attempt++) {
    let response: Response;
    try {
      response = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'CollectEverything/0.1 personal collection catalog' } });
    } catch {
      if (attempt === 2) throw new ServiceError('The official product feed could not be reached after retrying.', 502, 'catalog_source_failed');
      await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
      continue;
    }
    if (response.ok) return response;
    const retryable = response.status === 429 || response.status >= 500;
    if (!retryable || attempt === 2) throw new ServiceError(`The official product feed returned HTTP ${response.status}.`, 502, 'catalog_source_failed');
    await new Promise((resolve) => setTimeout(resolve, retryDelayMs(response.headers.get('retry-after'), attempt)));
  }
  throw new ServiceError('The official product feed could not be reached after retrying.', 502, 'catalog_source_failed');
}

function retryDelayMs(retryAfter: string | null, attempt: number): number {
  if (retryAfter) {
    const seconds = Number(retryAfter);
    const requested = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(retryAfter) - Date.now();
    if (Number.isFinite(requested)) return Math.max(0, Math.min(5000, requested));
  }
  return Math.min(1500, 250 * 2 ** attempt);
}

async function startDeviceFlow(request: Request, env: Env): Promise<Response> {
  assertSameOrigin(request);
  const form = new URLSearchParams({ client_id: env.GITHUB_APP_CLIENT_ID!, scope: 'offline_access' });
  let response: Response;
  try {
    response = await fetch('https://github.com/login/device/code', { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: form.toString() });
  } catch {
    throw new ServiceError('Could not reach GitHub sign-in. Check the connection and try again.', 502, 'github_sign_in_unreachable');
  }
  const result = await response.json().catch(() => null) as Record<string, unknown> | null;
  if (!response.ok || typeof result?.device_code !== 'string' || typeof result.user_code !== 'string') {
    const providerError = typeof result?.error === 'string' ? result.error : '';
    if (response.status === 429 || providerError === 'rate_limit_exceeded') {
      throw new ServiceError('GitHub is temporarily limiting sign-in code requests. Wait a few minutes, then try again.', 503, 'github_sign_in_rate_limited');
    }
    if (providerError === 'device_flow_disabled') {
      throw new ServiceError('GitHub reports Device Flow is disabled for the app used by this Worker. Confirm the deployed Worker is using the intended GitHub App, where Device Flow is enabled.', 502, 'device_flow_disabled');
    }
    if (providerError === 'incorrect_client_credentials' || providerError === 'invalid_client') {
      throw new ServiceError('GitHub rejected the Worker’s app identifier. Verify that its configured Client ID matches the intended Collect Everything Private Sync GitHub App.', 502, 'github_app_client_id_rejected');
    }
    throw new ServiceError(`GitHub could not start device sign-in (HTTP ${response.status}). Verify the Worker’s app configuration and try again.`, 502, 'device_flow_unavailable');
  }
  return json({ deviceCode: result.device_code, userCode: result.user_code, verificationUri: 'https://github.com/login/device', expiresIn: Number(result.expires_in) || 900, interval: Number(result.interval) || 5 });
}

async function pollDeviceFlow(request: Request, env: Env): Promise<Response> {
  assertSameOrigin(request);
  const input = await readJsonLimited<{ deviceCode?: unknown; interval?: unknown }>(request, 4096);
  if (typeof input.deviceCode !== 'string' || !/^[A-Za-z0-9._-]{30,200}$/.test(input.deviceCode)) throw new ServiceError('The one-time code is invalid. Start GitHub sign-in again.', 400, 'invalid_device_code');
  const interval = typeof input.interval === 'number' && Number.isFinite(input.interval) ? Math.max(5, Math.min(60, Math.floor(input.interval))) : 5;
  const form = new URLSearchParams({ client_id: env.GITHUB_APP_CLIENT_ID!, device_code: input.deviceCode, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' });
  const response = await fetch('https://github.com/login/oauth/access_token', { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: form.toString() });
  const token = await response.json().catch(() => null) as Record<string, unknown> | null;
  if (token?.error === 'authorization_pending') return json({ status: 'pending' }, 202);
  if (token?.error === 'slow_down') return json({ status: 'pending', interval: Number(token.interval) || interval + 5 }, 202);
  if (token?.error) throw new ServiceError(token.error === 'access_denied' ? 'GitHub sign-in was denied. Start again when ready.' : 'GitHub sign-in expired or could not be completed. Start a new code.', token.error === 'access_denied' ? 403 : 400, 'device_authorization_failed');
  if (!response.ok || typeof token?.access_token !== 'string' || typeof token.refresh_token !== 'string') throw new ServiceError('GitHub did not return the required expiring sign-in tokens. Check that expiring user tokens and offline access are enabled for the GitHub App.', 502, 'token_exchange_failed');
  const established = await establishSession(token as TokenResponse, env);
  return json({ authenticated: true, login: established.login, expiresAt: established.expiresAt }, 200, established.cookie);
}

async function establishSession(token: TokenResponse, env: Env) {
  const user = await githubApi<{ login: string }>('/user', token.access_token);
  if (!env.GITHUB_ALLOWED_LOGIN || user.login.toLowerCase() !== env.GITHUB_ALLOWED_LOGIN.toLowerCase()) throw new ServiceError('This GitHub account is not allowed to use this personal collection.', 403, 'account_not_allowed');
  const { owner, repository, branch } = repositoryConfig(env);
  const repo = await githubApi<{ full_name?: string; permissions?: { push?: boolean } }>(`/repos/${owner}/${repository}`, token.access_token);
  if (repo.full_name?.toLowerCase() !== `${owner}/${repository}`.toLowerCase() || repo.permissions?.push !== true) throw new ServiceError('The GitHub App needs Contents read/write access to the configured private data repository.', 403, 'repository_not_writable');
  void branch;
  const expiresAt = Date.now() + (Number(token.expires_in) || 28_800) * 1000;
  const refreshExpiresAt = Date.now() + (Number(token.refresh_token_expires_in) || 15_897_600) * 1000;
  const session: AuthSession = { login: user.login, accessToken: token.access_token, refreshToken: token.refresh_token, accessExpiresAt: expiresAt, refreshExpiresAt };
  const sealed = await seal(session, env.SESSION_ENCRYPTION_KEY!);
  const cookie = `${COOKIE}=${sealed}; Path=/; Max-Age=${Math.floor((refreshExpiresAt - Date.now()) / 1000)}; HttpOnly; Secure; SameSite=Lax`;
  return { login: user.login, expiresAt, cookie };
}

async function getSession(request: Request, env: Env, refresh = true): Promise<{ session: AuthSession; cookie?: string }> {
  const value = readCookie(request, COOKIE);
  if (!value) throw new ServiceError('Sign in with GitHub to reach the private backup.', 401, 'unauthorized');
  let session: AuthSession;
  try { session = await unseal<AuthSession>(value, env.SESSION_ENCRYPTION_KEY!); }
  catch { throw new ServiceError('The encrypted session expired. Sign in again.', 401, 'unauthorized'); }
  if (!env.GITHUB_ALLOWED_LOGIN || session.login.toLowerCase() !== env.GITHUB_ALLOWED_LOGIN.toLowerCase()) throw new ServiceError('This account is not allowed to use this private collection.', 401, 'unauthorized');
  if (session.accessExpiresAt > Date.now() + (refresh ? 60_000 : 0)) return { session };
  if (!refresh) throw new ServiceError('Wait for private sync to renew your session.', 401, 'unauthorized');
  if (session.refreshExpiresAt <= Date.now()) throw new ServiceError('GitHub authorization expired. Sign in again.', 401, 'reauthorization_required');
  const refreshed = await tokenRequest(new URLSearchParams({ client_id: env.GITHUB_APP_CLIENT_ID!, client_secret: env.GITHUB_APP_CLIENT_SECRET!, refresh_token: session.refreshToken }), 'refresh_token');
  session = { ...session, accessToken: refreshed.access_token, refreshToken: refreshed.refresh_token, accessExpiresAt: Date.now() + (Number(refreshed.expires_in) || 28_800) * 1000, refreshExpiresAt: Date.now() + (Number(refreshed.refresh_token_expires_in) || 15_897_600) * 1000 };
  const cookie = `${COOKIE}=${await seal(session, env.SESSION_ENCRYPTION_KEY!)}; Path=/; Max-Age=${Math.floor((session.refreshExpiresAt - Date.now()) / 1000)}; HttpOnly; Secure; SameSite=Lax`;
  return { session, cookie };
}

async function getCanonical(env: Env, token: string): Promise<Canonical> {
  const head = await getRepositoryHead(env, token);
  if (!head.exists || !head.revision) return { ...head, rawData: null, updatedAt: null };
  const { owner, repository } = repositoryConfig(env);
  // GitHub's default blob response is base64 JSON. Read the raw media type to
  // avoid holding that encoded copy plus a parsed copy of this large catalog in
  // the Worker. The browser validates and migrates the snapshot after download.
  const rawData = await githubRaw(`/repos/${owner}/${repository}/git/blobs/${head.revision}`, token);
  return { ...head, rawData, updatedAt: null };
}

async function getRepositoryHead(env: Env, token: string): Promise<RepositoryHead> {
  const { owner, repository, branch } = repositoryConfig(env);
  const root = `/repos/${owner}/${repository}`;
  let ref: { object: { sha: string } };
  try { ref = await githubApi(`${root}/git/ref/heads/${encodeURIComponent(branch)}`, token); }
  catch (cause) { if (cause instanceof ServiceError && cause.status === 404) throw new ServiceError(`The private data repository needs an initial commit on branch “${branch}”. Add a README, then retry.`, 400, 'repository_not_initialized'); throw cause; }
  const commit = await githubApi<{ tree: { sha: string } }>(`${root}/git/commits/${ref.object.sha}`, token);
  const tree = await githubApi<{ truncated?: boolean; tree: Array<{ path: string; sha: string; type: string }> }>(`${root}/git/trees/${commit.tree.sha}?recursive=1`, token);
  if (tree.truncated) throw new ServiceError('The private repository tree is too large to inspect safely.', 502, 'repository_too_large');
  const file = tree.tree.find((entry) => entry.path === SNAPSHOT_PATH && entry.type === 'blob');
  if (!file) return { exists: false, revision: null, commitSha: ref.object.sha, treeSha: commit.tree.sha };
  return { exists: true, revision: file.sha, commitSha: ref.object.sha, treeSha: commit.tree.sha };
}

/** Migrate older canonical snapshots in memory; reading never writes to the private repository. */
export function migrateRemoteSnapshot(value: unknown): VaultData {
  try {
    return migrateVault(value);
  } catch {
    // Return one consistent sync error without exposing private snapshot contents.
  }
  throw new ServiceError('The canonical private snapshot has an unsupported schema or invalid catalog records. No change was applied.', 502, 'invalid_remote_snapshot');
}

export function assertExpectedRevision(expected: string | null, current: string | null): void {
  if (expected !== current) throw new ServiceError('Revision conflict: the private backup changed on another device. Your local changes remain here; reload and review both copies.', 409, 'revision_conflict');
}

async function commitSnapshot(env: Env, session: AuthSession, expectedRevision: string | null, data: VaultData) {
  const current = await getRepositoryHead(env, session.accessToken);
  assertExpectedRevision(expectedRevision, current.revision);
  const content = serializeCanonicalSnapshot(data);
  if (new TextEncoder().encode(content).length > MAX_SNAPSHOT_BYTES) throw new ServiceError('The proposed vault exceeds the supported snapshot size.', 400, 'snapshot_too_large');
  const { owner, repository, branch } = repositoryConfig(env);
  const root = `/repos/${owner}/${repository}`;
  const blob = await githubApi<{ sha: string }>(`${root}/git/blobs`, session.accessToken, { method: 'POST', body: JSON.stringify({ content, encoding: 'utf-8' }) });
  const treeEntries: Array<{ path: string; mode: '100644'; type: 'blob'; sha: string }> = [{ path: SNAPSHOT_PATH, mode: '100644', type: 'blob', sha: blob.sha }];
  if (current.exists && current.revision) treeEntries.push({ path: `backups/${current.revision}.json`, mode: '100644', type: 'blob', sha: current.revision });
  const tree = await githubApi<{ sha: string }>(`${root}/git/trees`, session.accessToken, { method: 'POST', body: JSON.stringify({ base_tree: current.treeSha, tree: treeEntries }) });
  const commit = await githubApi<{ sha: string }>(`${root}/git/commits`, session.accessToken, { method: 'POST', body: JSON.stringify({ message: `Save Collect Everything vault ${data.updatedAt}`, tree: tree.sha, parents: [current.commitSha] }) });
  try {
    const updatedRef = await githubApi<{ object?: { sha?: string } }>(`${root}/git/refs/heads/${encodeURIComponent(branch)}`, session.accessToken, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false }) });
    if (updatedRef.object?.sha !== commit.sha) throw new ServiceError('Revision conflict: the private repository did not confirm this save. Your local changes remain here.', 409, 'revision_conflict');
  } catch (cause) {
    if (cause instanceof ServiceError && cause.status === 409) throw new ServiceError('Revision conflict: another device saved first. Your local changes remain here; review both copies.', 409, 'revision_conflict');
    throw cause;
  }
  return { exists: true, data: null, revision: blob.sha, commitSha: commit.sha, updatedAt: data.updatedAt };
}

export function serializeCanonicalSnapshot(data: VaultData): string {
  // Keep the canonical snapshot compact: pretty-printing pushes otherwise
  // valid catalogs over the service limit without adding any user value.
  return JSON.stringify(data);
}

async function githubApi<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`https://api.github.com${path}`, { ...init, headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'User-Agent': 'CollectEverything/0.1', 'X-GitHub-Api-Version': API_VERSION, 'Content-Type': 'application/json', ...init.headers } });
  if (!response.ok) throw await githubResponseError(response);
  return response.json() as Promise<T>;
}

async function githubRaw(path: string, token: string): Promise<string> {
  const response = await fetch(`https://api.github.com${path}`, { headers: { Accept: 'application/vnd.github.raw+json', Authorization: `Bearer ${token}`, 'User-Agent': 'CollectEverything/0.1', 'X-GitHub-Api-Version': API_VERSION } });
  if (!response.ok) throw await githubResponseError(response);
  const contentLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_SNAPSHOT_BYTES) throw new ServiceError('The private snapshot exceeds the supported size.', 502, 'snapshot_too_large');
  const rawData = await response.text();
  if (rawData.length > MAX_SNAPSHOT_BYTES) throw new ServiceError('The private snapshot exceeds the supported size.', 502, 'snapshot_too_large');
  return rawData;
}

export async function githubResponseError(response: Response): Promise<ServiceError> {
  if (response.status === 401) return new ServiceError('GitHub access expired. Sign in again.', 401, 'unauthorized');
  if (response.status === 409 || response.status === 422) return new ServiceError(`GitHub rejected a stale repository update (${response.status}).`, 409, 'revision_conflict');
  const body = await response.json().catch(() => null) as { message?: unknown } | null;
  const githubMessage = typeof body?.message === 'string' ? body.message : '';
  const retryAfter = response.headers.get('retry-after')
    ?? (response.headers.get('x-ratelimit-reset') ? String(Math.max(0, Math.ceil(Number(response.headers.get('x-ratelimit-reset')) - Date.now() / 1000))) : undefined);
  const rateLimited = response.status === 429 || (response.status === 403 && (response.headers.get('x-ratelimit-remaining') === '0' || /rate limit/i.test(githubMessage)));
  if (rateLimited) return new ServiceError('GitHub is temporarily rate limiting private sync. Your device copy remains unchanged; retry after the stated delay.', 503, 'github_rate_limited', retryAfter);
  if (response.status === 403) return new ServiceError('GitHub denied access to the private data repository. Check the app installation and repository permission.', 403, 'github_forbidden');
  return new ServiceError('GitHub repository request failed (' + response.status + ').', response.status === 404 ? 404 : 502, 'github_request_failed');
}

async function tokenRequest(body: URLSearchParams, grant: 'device_code' | 'refresh_token') {
  if (grant === 'refresh_token') body.set('grant_type', 'refresh_token');
  const response = await fetch('https://github.com/login/oauth/access_token', { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() });
  const token = await response.json().catch(() => null) as Record<string, unknown> | null;
  if (!response.ok || typeof token?.access_token !== 'string' || typeof token.refresh_token !== 'string') throw new ServiceError('GitHub token renewal failed. Sign in again.', 401, 'reauthorization_required');
  return token as TokenResponse;
}

async function readJsonLimited<T>(request: Pick<Request, 'body'>, maxBytes: number): Promise<T> {
  const reader = request.body?.getReader();
  if (!reader) throw new ServiceError('A JSON request body is required.', 400, 'invalid_request');
  const parts: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) { await reader.cancel(); throw new ServiceError('The vault snapshot exceeds the supported size.', 400, 'snapshot_too_large'); }
    parts.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  try { return JSON.parse(new TextDecoder().decode(bytes)) as T; }
  catch { throw new ServiceError('The request body is not valid JSON.', 400, 'invalid_json'); }
}

function repositoryConfig(env: Env) {
  const owner = env.GITHUB_REPO_OWNER ?? '';
  const repository = env.GITHUB_REPO_NAME ?? '';
  const branch = env.GITHUB_REPO_BRANCH ?? 'main';
  if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repository) || !/^[A-Za-z0-9_./-]+$/.test(branch)) throw new ServiceError('The private repository configuration is invalid.', 503, 'invalid_configuration');
  return { owner, repository, branch };
}

function isConfigured(env: Env) {
  const owner = env.GITHUB_REPO_OWNER ?? '';
  const repository = env.GITHUB_REPO_NAME ?? '';
  const branch = env.GITHUB_REPO_BRANCH ?? 'main';
  const validRepository = /^[A-Za-z0-9_.-]+$/.test(owner) && /^[A-Za-z0-9_.-]+$/.test(repository) && /^[A-Za-z0-9_./-]+$/.test(branch);
  return Boolean(env.GITHUB_APP_CLIENT_ID && env.GITHUB_APP_CLIENT_SECRET && env.GITHUB_ALLOWED_LOGIN && validRepository && env.SESSION_ENCRYPTION_KEY && new TextEncoder().encode(env.SESSION_ENCRYPTION_KEY).length >= 32);
}

function assertSameOrigin(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin || request.headers.get('x-collect-everything-request') !== '1') throw new ServiceError('This request did not come from the Collect Everything app.', 403, 'invalid_origin');
}

function readCookie(request: Request, name: string) { return request.headers.get('cookie')?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1); }
function json(value: unknown, status = 200, cookie?: string, additionalHeaders?: HeadersInit) {
  const headers = jsonHeaders(cookie);
  new Headers(additionalHeaders).forEach((value, key) => headers.set(key, value));
  return new Response(JSON.stringify(value), { status, headers });
}
function jsonVault(rawData: string, revision: string, commitSha: string, updatedAt: string | null, cookie?: string) {
  const encoder = new TextEncoder();
  const prefix = encoder.encode('{"exists":true,"data":');
  const suffix = encoder.encode(`,"revision":${JSON.stringify(revision)},"commitSha":${JSON.stringify(commitSha)},"updatedAt":${JSON.stringify(updatedAt)}` + '}');
  let offset = 0;
  const body = new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(prefix); },
    pull(controller) {
      if (offset < rawData.length) {
        let end = Math.min(offset + 32_768, rawData.length);
        const last = rawData.charCodeAt(end - 1);
        if (end < rawData.length && last >= 0xd800 && last <= 0xdbff) end--;
        controller.enqueue(encoder.encode(rawData.slice(offset, end)));
        offset = end;
        return;
      }
      controller.enqueue(suffix);
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: jsonHeaders(cookie) });
}
function jsonHeaders(cookie?: string) {
  const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'" });
  if (cookie) headers.append('Set-Cookie', cookie);
  return headers;
}
function clearSession() { return new Response(JSON.stringify({ signedOut: true }), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Set-Cookie': `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax` } }); }
function base64Url(bytes: Uint8Array) { return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', ''); }
async function seal(value: unknown, secret: string) {
  const key = await encryptionKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(value)));
  const data = new Uint8Array(iv.length + encrypted.byteLength);
  data.set(iv);
  data.set(new Uint8Array(encrypted), iv.length);
  return base64Url(data);
}
async function unseal<T>(encoded: string, secret: string): Promise<T> {
  const padded = encoded.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - encoded.length % 4) % 4);
  const bytes = Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
  const clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, await encryptionKey(secret), bytes.slice(12));
  return JSON.parse(new TextDecoder().decode(clear)) as T;
}
async function encryptionKey(secret: string) {
  let raw = new TextEncoder().encode(secret);
  try { const decoded = Uint8Array.from(atob(secret), (character) => character.charCodeAt(0)); if (decoded.length === 32) raw = decoded; } catch { /* Random text is hashed into an AES-256 key. */ }
  if (raw.length < 32) throw new ServiceError('The Worker session encryption key must contain at least 32 bytes.', 503, 'invalid_configuration');
  const key = raw.length === 32 ? raw : new Uint8Array(await crypto.subtle.digest('SHA-256', raw));
  return crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
