import { describe, expect, it } from 'vitest';
import { CloudRequestError } from './cloudSync';
import { classifySyncFailure, MAX_AUTOMATIC_SYNC_RETRIES, nextSyncRetryDelay } from './syncReliability';

describe('private sync error classification and bounded retries', () => {
  it('distinguishes device connectivity from temporary service outages', () => {
    expect(classifySyncFailure(new TypeError('fetch failed'), true)).toMatchObject({ kind: 'service-unavailable', retryable: true });
    expect(classifySyncFailure(new TypeError('fetch failed'), false)).toMatchObject({ kind: 'device-offline', retryable: false });
    expect(classifySyncFailure(new CloudRequestError('Unavailable', 503), true)).toMatchObject({ kind: 'service-unavailable', retryable: true });
    expect(classifySyncFailure(new CloudRequestError('Upstream failed', 502), true)).toMatchObject({ kind: 'service-unavailable', retryable: true });
    expect(classifySyncFailure(new CloudRequestError('Request timed out', 504, 'request_timeout'), true)).toMatchObject({ kind: 'service-unavailable', retryable: true });
  });

  it('keeps authentication, configuration, revision, and invalid-response errors separate', () => {
    expect(classifySyncFailure(new CloudRequestError('Sign in', 401), true).kind).toBe('authentication-required');
    expect(classifySyncFailure(new CloudRequestError('Bad config', 503, 'invalid_configuration'), true).kind).toBe('configuration-error');
    expect(classifySyncFailure(new CloudRequestError('Conflict', 409), true).kind).toBe('conflict');
    expect(classifySyncFailure(new CloudRequestError('Malformed', 502, 'invalid_response'), true)).toMatchObject({ kind: 'failed', retryable: false });
  });

  it('uses capped exponential delay with jitter and honors Retry-After', () => {
    expect(nextSyncRetryDelay(1, undefined, 0)).toBe(1600);
    expect(nextSyncRetryDelay(2, undefined, 1)).toBe(4800);
    expect(nextSyncRetryDelay(20, undefined, 0.5)).toBe(30000);
    expect(nextSyncRetryDelay(1, 12000, 0)).toBe(12000);
    expect(MAX_AUTOMATIC_SYNC_RETRIES).toBe(4);
  });
});
