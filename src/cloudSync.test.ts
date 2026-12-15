import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyVault } from './domain';
import { CloudRequestError, getCloudHealth, getCloudSession, getRemoteRevision, getRemoteVault, putRemoteVault } from './cloudSync';

const sha = 'a'.repeat(40);
const commitSha = 'b'.repeat(40);
const updatedAt = '2026-12-05T15:05:23.273Z';

function response(body: unknown, status = 200, headers?: HeadersInit) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('private sync response validation', () => {
  it('accepts the configured health response and rejects a malformed 200 response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ ok: true, configured: true })).mockResolvedValueOnce(response({ configured: true })));
    await expect(getCloudHealth()).resolves.toEqual({ ok: true, configured: true });
    await expect(getCloudHealth()).rejects.toMatchObject({ status: 502, code: 'invalid_response' });
  });

  it('distinguishes an HTTP 503 with its code and Retry-After from an HTTP 502', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ error: 'service_unavailable', message: 'Try later.' }, 503, { 'Retry-After': '7' })).mockResolvedValueOnce(response({ error: 'sync_failed' }, 502)));
    await expect(getRemoteVault()).rejects.toMatchObject({ status: 503, code: 'service_unavailable', retryAfterMs: 7000 });
    await expect(getRemoteVault()).rejects.toMatchObject({ status: 502, code: 'sync_failed' });
  });

  it('turns a stalled private sync request into a bounded retryable timeout', async () => {
    vi.useFakeTimers();
    const fetchStub = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Request aborted', 'AbortError')), { once: true });
    }));
    vi.stubGlobal('fetch', fetchStub);

    const pending = getCloudHealth();
    const timeoutAssertion = expect(pending).rejects.toMatchObject({ status: 504, code: 'request_timeout' });
    await vi.advanceTimersByTimeAsync(30_000);

    await timeoutAssertion;
  });

  it('keeps authentication expiration distinct from malformed success responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ error: 'unauthorized' }, 401)).mockResolvedValueOnce(response({ authenticated: true, login: '', expiresAt: 0 })));
    await expect(getCloudSession()).resolves.toBeNull();
    await expect(getCloudSession()).rejects.toMatchObject({ status: 502, code: 'invalid_response' });
  });

  it('rejects an incomplete remote snapshot rather than interpreting it as an empty vault', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ exists: true, data: null, revision: null, commitSha, updatedAt: null })));
    await expect(getRemoteVault()).rejects.toMatchObject({ status: 502, code: 'invalid_response' });
  });

  it('accepts the explicit no-snapshot response without inventing data', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ exists: false, data: null, revision: null, commitSha, updatedAt: null })));
    await expect(getRemoteVault()).resolves.toEqual({ exists: false, data: null, revision: null, commitSha, updatedAt: null });
  });

  it('requires a valid revision and commit confirmation before a save can be considered confirmed', async () => {
    const vault = emptyVault();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({ exists: true, data: null, revision: sha, commitSha, updatedAt })));
    await expect(putRemoteVault(null, vault)).resolves.toMatchObject({ exists: true, revision: sha, commitSha, updatedAt, data: null });

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ exists: true, data: null, revision: 'bad', commitSha, updatedAt })));
    await expect(putRemoteVault(null, vault)).rejects.toMatchObject({ status: 502, code: 'invalid_response' });
  });

  it('rejects malformed revision-check responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ exists: true, revision: 'unknown' })));
    await expect(getRemoteRevision()).rejects.toBeInstanceOf(CloudRequestError);
    await expect(getRemoteRevision()).rejects.toMatchObject({ status: 502, code: 'invalid_response' });
  });
});
