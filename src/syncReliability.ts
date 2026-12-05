import { CloudRequestError } from './cloudSync';

export type SyncFailureKind = 'device-offline' | 'service-unavailable' | 'authentication-required' | 'configuration-error' | 'conflict' | 'failed';
export type SyncFailure = { kind: SyncFailureKind; message: string; retryable: boolean; retryAfterMs?: number };

export function classifySyncFailure(cause: unknown, browserOnline: boolean): SyncFailure {
  if (cause instanceof CloudRequestError) {
    if (cause.status === 401) return { kind: 'authentication-required', message: 'Your GitHub authorization expired. Sign in again; this device remains unchanged.', retryable: false };
    if (cause.status === 409 || cause.code === 'revision_conflict') return { kind: 'conflict', message: 'The GitHub vault changed while this device had edits. Both copies are preserved for review.', retryable: false };
    if (cause.code === 'sync_not_configured' || cause.code === 'invalid_configuration') return { kind: 'configuration-error', message: 'Private sync is not configured correctly. Your collection remains saved on this device.', retryable: false };
    if (cause.code === 'invalid_response' || cause.code === 'invalid_remote_snapshot' || cause.code === 'snapshot_too_large') {
      return { kind: 'failed', message: 'The private sync response could not be validated. No local data was replaced.', retryable: false };
    }
    if (cause.status === 429 || cause.status === 502 || cause.status === 503 || cause.status >= 500) {
      return { kind: 'service-unavailable', message: 'The private sync service is temporarily unavailable. Changes are saved on this device but are not yet confirmed on GitHub.', retryable: true, retryAfterMs: cause.retryAfterMs };
    }
    if (!browserOnline) return { kind: 'device-offline', message: 'This device is offline. Changes are saved here and will retry when the connection returns.', retryable: false };
    return { kind: 'failed', message: 'Private sync could not complete. Your device copy was left unchanged.', retryable: false };
  }

  if (!browserOnline) return { kind: 'device-offline', message: 'This device is offline. Changes are saved here and will retry when the connection returns.', retryable: false };
  if (cause instanceof TypeError) {
    return { kind: 'service-unavailable', message: 'The private sync service could not be reached. Changes are saved on this device but are not yet confirmed on GitHub.', retryable: true };
  }
  return { kind: 'failed', message: 'Private sync could not complete. Your device copy was left unchanged.', retryable: false };
}

export const MAX_AUTOMATIC_SYNC_RETRIES = 4;

export function nextSyncRetryDelay(attempt: number, retryAfterMs?: number, random = Math.random()): number {
  if (retryAfterMs !== undefined) return Math.max(0, retryAfterMs);
  const exponential = Math.min(30_000, 2_000 * 2 ** Math.max(0, attempt - 1));
  const jitter = 0.8 + Math.min(1, Math.max(0, random)) * 0.4;
  return Math.round(exponential * jitter);
}
