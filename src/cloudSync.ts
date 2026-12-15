import { migrateVault, type VaultData } from './domain';

export type CloudHealth = { ok: true; configured: boolean };
export type CloudSession = { authenticated: true; login: string; expiresAt: number };
export type RemoteVault = { exists: boolean; data: VaultData | null; revision: string | null; commitSha: string | null; updatedAt: string | null };
export type RemoteRevision = Pick<RemoteVault, 'exists' | 'revision'>;

const SHA_PATTERN = /^[a-f0-9]{40}$/i;
const CLOUD_REQUEST_TIMEOUT_MS = 30_000;

// GitHub Pages is intentionally local-only because the sync API and its
// authentication cookie are served from the same-origin Worker application.
export const SYNC_ENABLED_APP_URL = 'https://collect-everything-private-sync.mirpkered.workers.dev/';

export class CloudRequestError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string, readonly retryAfterMs?: number) {
    super(message);
    this.name = 'CloudRequestError';
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function invalidResponse(name: string): never {
  throw new CloudRequestError(`The private sync service returned an invalid ${name} response. No local data was changed.`, 502, 'invalid_response');
}

function retryAfterMilliseconds(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  const requested = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now();
  if (!Number.isFinite(requested) || requested < 0) return undefined;
  return Math.min(60 * 60_000, requested);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.method && init.method !== 'GET') {
    headers.set('Content-Type', 'application/json');
    headers.set('X-Collect-Everything-Request', '1');
  }
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), CLOUD_REQUEST_TIMEOUT_MS);
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(path, { ...init, headers, credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
    body = await response.json().catch((cause: unknown) => {
      if (controller.signal.aborted) throw cause;
      return null;
    });
  } catch (cause) {
    if (controller.signal.aborted) {
      throw new CloudRequestError('The private sync request timed out. Retry when the service responds.', 504, 'request_timeout');
    }
    throw cause;
  } finally {
    window.clearTimeout(timeout);
  }
  if (!response.ok) {
    const record = isObject(body) ? body : null;
    const message = typeof record?.message === 'string' ? record.message : `Private sync is unavailable (HTTP ${response.status}).`;
    throw new CloudRequestError(message, response.status, typeof record?.error === 'string' ? record.error : undefined, retryAfterMilliseconds(response.headers.get('Retry-After')));
  }
  if (!isObject(body)) invalidResponse(path);
  return body as T;
}

export async function getCloudHealth(): Promise<CloudHealth> {
  try {
    const body = await request<Record<string, unknown>>('/api/health');
    if (body.ok !== true || typeof body.configured !== 'boolean') invalidResponse('health');
    return { ok: true, configured: body.configured };
  } catch (error) {
    if (error instanceof CloudRequestError && error.status === 404) return { ok: true, configured: false };
    throw error;
  }
}

export async function getCloudSession(): Promise<CloudSession | null> {
  try {
    const body = await request<Record<string, unknown>>('/api/session');
    if (body.authenticated !== true || typeof body.login !== 'string' || !body.login.trim() || typeof body.expiresAt !== 'number' || !Number.isFinite(body.expiresAt)) invalidResponse('session');
    return { authenticated: true, login: body.login, expiresAt: body.expiresAt };
  } catch (error) { if (error instanceof CloudRequestError && error.status === 401) return null; throw error; }
}

export function startDeviceSignIn() {
  return request<{ deviceCode: string; userCode: string; verificationUri: string; interval: number; expiresIn: number }>('/api/auth/device/start', { method: 'POST', body: '{}' });
}

export function pollDeviceSignIn(deviceCode: string, interval: number) {
  return request<{ status?: 'pending'; interval?: number; authenticated?: true; login?: string }>('/api/auth/device/poll', { method: 'POST', body: JSON.stringify({ deviceCode, interval }) });
}

export function signOutCloud() {
  return request<{ signedOut: true }>('/api/auth/sign-out', { method: 'POST', body: '{}' });
}

function validateRemoteEnvelope(value: unknown, allowNullData: boolean): RemoteVault {
  if (!isObject(value) || typeof value.exists !== 'boolean' || !('data' in value) || !('revision' in value)) return invalidResponse('vault');
  const commitSha = value.commitSha === null || value.commitSha === undefined ? null : value.commitSha;
  const updatedAt = value.updatedAt === null || value.updatedAt === undefined ? null : value.updatedAt;
  if (commitSha !== null && (typeof commitSha !== 'string' || !SHA_PATTERN.test(commitSha))) return invalidResponse('vault');
  if (updatedAt !== null && (typeof updatedAt !== 'string' || !Number.isFinite(Date.parse(updatedAt)))) return invalidResponse('vault');

  if (!value.exists) {
    if (value.data !== null || value.revision !== null) return invalidResponse('vault');
    return { exists: false, data: null, revision: null, commitSha, updatedAt: null };
  }
  if (typeof value.revision !== 'string' || !SHA_PATTERN.test(value.revision) || !commitSha) return invalidResponse('vault');
  if (value.data === null && allowNullData) return { exists: true, data: null, revision: value.revision, commitSha, updatedAt };
  if (!isObject(value.data)) return invalidResponse('vault');

  try {
    const data = migrateVault(value.data);
    return { exists: true, data, revision: value.revision, commitSha, updatedAt: updatedAt ?? data.updatedAt };
  } catch {
    throw new CloudRequestError('The private snapshot has an unsupported schema or invalid catalog records. No change was applied.', 502, 'invalid_remote_snapshot');
  }
}

export async function getRemoteVault(): Promise<RemoteVault> {
  const body = await request<unknown>('/api/data');
  return validateRemoteEnvelope(body, false);
}

export async function getRemoteRevision(): Promise<RemoteRevision> {
  const body = await request<Record<string, unknown>>('/api/revision');
  if (typeof body.exists !== 'boolean') return invalidResponse('revision');
  if (!body.exists && body.revision === null) return { exists: false, revision: null };
  if (!body.exists || typeof body.revision !== 'string' || !SHA_PATTERN.test(body.revision)) return invalidResponse('revision');
  return { exists: true, revision: body.revision };
}

export async function putRemoteVault(expectedRevision: string | null, data: VaultData): Promise<RemoteVault> {
  const body = await request<unknown>('/api/data', { method: 'PUT', body: JSON.stringify({ expectedRevision, data }) });
  const confirmed = validateRemoteEnvelope(body, true);
  if (!confirmed.exists || !confirmed.revision || !confirmed.commitSha || !confirmed.updatedAt) invalidResponse('save confirmation');
  return confirmed;
}
