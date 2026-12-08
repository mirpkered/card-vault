import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { VaultData } from './domain';
import { CloudRequestError, getCloudHealth, getCloudSession, getRemoteRevision, getRemoteVault, pollDeviceSignIn, putRemoteVault, signOutCloud, startDeviceSignIn, type RemoteVault } from './cloudSync';
import { applyVaultMerge, isPristineVault, prepareVaultMerge, shouldSaveRecoveryBeforeRemoteRefresh, vaultsEqual, type MergeChoice, type VaultMergePlan } from './syncMerge';
import { hasRecoveryVault, listRecoveryVaults, loadSyncBaseline, saveRecoveryVault, saveSyncBaseline, saveVault, withBackupMetadata, type SyncBaseline } from './storage';
import { classifySyncFailure, MAX_AUTOMATIC_SYNC_RETRIES, nextSyncRetryDelay } from './syncReliability';

export type CloudSyncStatus = 'checking' | 'local-only' | 'signed-out' | 'needs-initial-upload' | 'changes-pending' | 'syncing' | 'synced' | 'device-offline' | 'service-unavailable' | 'authentication-required' | 'configuration-error' | 'sync-conflict' | 'failed';
export type DeviceFlow = { deviceCode: string; userCode: string; verificationUri: string; interval: number; expiresIn: number; lastPollAt: number };
export type SyncMergeReview = { deviceSnapshot: VaultData; privateCopy: RemoteVault; plan: VaultMergePlan; choices: Record<string, MergeChoice> };

function online(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine;
}

function copyForDownload(data: VaultData, copyKind: 'current-device' | 'last-confirmed-github' | 'previous-device', revision: string | null, lastConfirmedAt: string | null) {
  return withBackupMetadata(data, { format: 'collect-everything-backup', formatVersion: 1, copyKind, exportedAt: new Date().toISOString(), remoteRevision: revision, lastConfirmedAt });
}

function describeSyncError(cause: unknown): string {
  if (cause instanceof CloudRequestError) return cause.message;
  if (cause instanceof TypeError) return 'The browser could not complete the private sync request. Check the connection and retry.';
  return cause instanceof Error ? cause.message : 'Private sync could not complete.';
}

export function useCloudSync(vault: VaultData, setVault: Dispatch<SetStateAction<VaultData>>, ready: boolean) {
  const [status, setStatus] = useState<CloudSyncStatus>('checking');
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [login, setLogin] = useState('');
  const [message, setMessage] = useState('Checking private sync…');
  const [error, setError] = useState('');
  const [device, setDevice] = useState<DeviceFlow | null>(null);
  const [remote, setRemote] = useState<RemoteVault | null>(null);
  const [mergeReview, setMergeReview] = useState<SyncMergeReview | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [recoveryAvailable, setRecoveryAvailable] = useState(false);
  const [bootstrapped, setBootstrapped] = useState(false);
  const [syncCycle, setSyncCycle] = useState(0);
  const syncInFlight = useRef(false);
  const suppressAutoSync = useRef(false);
  const recoveryFailed = useRef(false);
  const vaultRef = useRef(vault);
  const remoteRef = useRef(remote);
  const baselineRef = useRef<SyncBaseline | null>(null);
  const retryAttempt = useRef(0);
  const retryAfterMs = useRef<number | undefined>();
  const lastForegroundRetryAt = useRef(0);

  useEffect(() => { vaultRef.current = vault; }, [vault]);
  useEffect(() => { remoteRef.current = remote; }, [remote]);
  useEffect(() => { void hasRecoveryVault().then(setRecoveryAvailable).catch(() => setRecoveryAvailable(false)); }, []);

  const setRemoteSnapshot = useCallback((next: RemoteVault | null) => {
    remoteRef.current = next;
    setRemote(next);
  }, []);

  const saveConfirmedBaseline = useCallback(async (next: RemoteVault) => {
    if (!next.exists || !next.data || !next.revision) return;
    const baseline: SyncBaseline = {
      revision: next.revision,
      confirmedAt: next.updatedAt ?? next.data.updatedAt,
      ownership: JSON.parse(JSON.stringify(next.data.catalog.ownership)),
    };
    baselineRef.current = baseline;
    try { await saveSyncBaseline(baseline); }
    catch { setError('Sync was confirmed, but this browser could not save its comparison checkpoint.'); }
  }, []);

  const inspectRemote = useCallback(async (next: RemoteVault, local: VaultData, setLocal: Dispatch<SetStateAction<VaultData>>) => {
    setError('');
    setMergeReview(null);
    if (!next.exists || !next.data) {
      if (remoteRef.current?.exists) {
        setStatus('failed');
        setMessage('GitHub did not return the previously saved vault. This device was left unchanged.');
        setError('The saved vault could not be confirmed. No device data was replaced.');
      } else {
        setRemoteSnapshot(next);
        setStatus('needs-initial-upload');
        setMessage('The private repository is ready for its first vault backup.');
      }
      setBootstrapped(true);
      return;
    }
    if (vaultsEqual(local, next.data)) {
      setRemoteSnapshot(next);
      setStatus('synced');
      setMessage('This device matches the private GitHub vault.');
      setLastSavedAt(next.updatedAt ?? next.data.updatedAt);
      await saveConfirmedBaseline(next);
      setBootstrapped(true);
      recoveryFailed.current = false;
      retryAttempt.current = 0;
      return;
    }

    const previouslyConfirmed = remoteRef.current;
    const deviceStillMatchesLastConfirmed = previouslyConfirmed?.exists === true
      && !!previouslyConfirmed.data && vaultsEqual(local, previouslyConfirmed.data);
    const canSafelyRefresh = isPristineVault(local) || deviceStillMatchesLastConfirmed;
    if (canSafelyRefresh) {
      if (shouldSaveRecoveryBeforeRemoteRefresh(local, next.data)) {
        try {
          await saveRecoveryVault(local);
          setRecoveryAvailable(true);
          recoveryFailed.current = false;
        } catch (cause) {
          recoveryFailed.current = true;
          setStatus('failed');
          setMessage('This device was not changed because its local recovery copy could not be saved.');
          setError(cause instanceof Error ? `Could not protect this device’s current copy: ${cause.message}` : 'Could not save a recovery copy of this device. Export a backup before retrying.');
          setBootstrapped(true);
          return;
        }
      }
      setRemoteSnapshot(next);
      suppressAutoSync.current = true;
      setLocal(next.data);
      setLastSavedAt(next.updatedAt ?? next.data.updatedAt);
      setStatus('synced');
      setMessage('Updated from the latest GitHub save. The previous device copy is preserved here.');
      await saveConfirmedBaseline(next);
      setBootstrapped(true);
      return;
    }

    try {
      if (shouldSaveRecoveryBeforeRemoteRefresh(local, next.data)) {
        await saveRecoveryVault(local);
        setRecoveryAvailable(true);
        recoveryFailed.current = false;
      }
    } catch (cause) {
      recoveryFailed.current = true;
      setStatus('failed');
      setMessage('The copies differ, and this device was left unchanged because its recovery copy could not be saved.');
      setError(cause instanceof Error ? cause.message : 'Could not save a recovery copy before comparing the two vaults.');
      setBootstrapped(true);
      return;
    }

    const plan = prepareVaultMerge(local, next.data, baselineRef.current?.ownership);
    setRemoteSnapshot(next);
    setLastSavedAt(next.updatedAt ?? next.data.updatedAt);
    if (plan.conflicts.length) {
      setMergeReview({ deviceSnapshot: local, privateCopy: next, plan, choices: {} });
      setStatus('sync-conflict');
      setMessage(`${plan.conflicts.length} record${plan.conflicts.length === 1 ? '' : 's'} changed on both copies. Review the choices before saving either version.`);
      setBootstrapped(true);
      return;
    }

    const merged = applyVaultMerge(plan, {}, next.data.updatedAt);
    suppressAutoSync.current = false;
    if (vaultsEqual(merged, next.data)) {
      setLocal(next.data);
      setStatus('synced');
      setMessage('Updated to match GitHub. The previous device copy remains available as a recovery backup.');
      await saveConfirmedBaseline(next);
    } else {
      setLocal(merged);
      setStatus('synced');
      setMessage('Combined non-overlapping changes from both copies. Saving the combined vault to GitHub…');
    }
    setBootstrapped(true);
  }, [saveConfirmedBaseline, setRemoteSnapshot]);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    setBootstrapped(false);
    setStatus('checking');
    setError('');
    void (async () => {
      try {
        baselineRef.current = await loadSyncBaseline().catch(() => null);
        const health = await getCloudHealth();
        if (!active) return;
        setConfigured(health.configured);
        if (!health.configured) {
          setStatus('local-only');
          setMessage('Private sync is not configured here. This device still works locally.');
          setBootstrapped(true);
          return;
        }
        const session = await getCloudSession();
        if (!active) return;
        if (!session) {
          setStatus('signed-out');
          setMessage('Sign in to load the private GitHub vault on this device.');
          setBootstrapped(true);
          return;
        }
        setLogin(session.login);
        const next = await getRemoteVault();
        if (!active) return;
        await inspectRemote(next, vaultRef.current, setVault);
      } catch (cause) {
        if (!active) return;
        const failure = classifySyncFailure(cause, online());
        if (failure.kind === 'authentication-required') setLogin('');
        let locallyConfirmed = false;
        try { await saveVault(vaultRef.current); locallyConfirmed = true; } catch { /* Do not claim local persistence when IndexedDB failed. */ }
        const statusForFailure: Record<typeof failure.kind, CloudSyncStatus> = {
          'device-offline': 'device-offline',
          'service-unavailable': 'service-unavailable',
          'authentication-required': 'authentication-required',
          'configuration-error': 'configuration-error',
          conflict: 'sync-conflict',
          failed: 'failed',
        };
        setStatus(statusForFailure[failure.kind]);
        setMessage(locallyConfirmed ? failure.message : 'The sync check failed, and this browser could not confirm saving its current copy. Keep this app open and retry the backup before leaving.');
        retryAfterMs.current = failure.retryAfterMs;
        setError(describeSyncError(cause));
        setBootstrapped(true);
      }
    })();
    return () => { active = false; };
  }, [ready, inspectRemote, setVault]);

  const recordFailure = useCallback(async (cause: unknown) => {
    const failure = classifySyncFailure(cause, online());
    if (failure.kind === 'authentication-required') setLogin('');
    let locallyConfirmed = false;
    try { await saveVault(vaultRef.current); locallyConfirmed = true; } catch { /* A failed local write must not be described as saved. */ }
    const statusForFailure: Record<typeof failure.kind, CloudSyncStatus> = {
      'device-offline': 'device-offline',
      'service-unavailable': 'service-unavailable',
      'authentication-required': 'authentication-required',
      'configuration-error': 'configuration-error',
      conflict: 'sync-conflict',
      failed: 'failed',
    };
    setStatus(locallyConfirmed ? statusForFailure[failure.kind] : 'failed');
    setMessage(locallyConfirmed ? failure.message : 'The private save was not confirmed, and this browser could not confirm saving the current device copy. Keep the app open and export a backup before leaving.');
    setError(describeSyncError(cause));
    retryAfterMs.current = failure.retryAfterMs;
    setBootstrapped(true);
  }, []);

  const refreshRemote = useCallback(async () => {
    try {
      const next = await getRemoteVault();
      await inspectRemote(next, vaultRef.current, setVault);
    } catch (cause) { await recordFailure(cause); }
  }, [inspectRemote, recordFailure, setVault]);

  const handleWriteError = useCallback(async (cause: unknown) => {
    if (cause instanceof CloudRequestError && cause.status === 409) {
      try {
        const latest = await getRemoteVault();
        if (latest.exists && latest.data && vaultsEqual(vaultRef.current, latest.data)) {
          setRemoteSnapshot(latest);
          setMergeReview(null);
          setLastSavedAt(latest.updatedAt ?? latest.data.updatedAt);
          setStatus('synced');
          setMessage('GitHub confirms this device’s changes were saved.');
          setError('');
          await saveConfirmedBaseline(latest);
          retryAttempt.current = 0;
          retryAfterMs.current = undefined;
          setBootstrapped(true);
          return;
        }
        await inspectRemote(latest, vaultRef.current, setVault);
      } catch (refreshError) { await recordFailure(refreshError); }
      return;
    }
    await recordFailure(cause);
  }, [inspectRemote, recordFailure, saveConfirmedBaseline, setRemoteSnapshot, setVault]);

  const writeVault = useCallback(async (source: VaultData, expectedRevision: string | null) => {
    // Manual and automatic syncs both confirm the exact local snapshot in
    // IndexedDB before sending it to GitHub.
    await saveVault(source);
    const snapshot = { ...source, updatedAt: new Date().toISOString() };
    const saved = await putRemoteVault(expectedRevision, snapshot);
    const confirmed = { ...saved, data: saved.data ?? snapshot };
    await saveConfirmedBaseline(confirmed);
    setRemoteSnapshot(confirmed);
    setMergeReview(null);
    const currentMatchesUpload = vaultsEqual(vaultRef.current, source);
    if (currentMatchesUpload) setVault(confirmed.data ?? snapshot);
    setLastSavedAt(saved.updatedAt!);
    setError('');
    retryAttempt.current = 0;
    retryAfterMs.current = undefined;
    setStatus(currentMatchesUpload ? 'synced' : 'changes-pending');
    setMessage(currentMatchesUpload ? 'Saved and confirmed in the private GitHub vault.' : 'GitHub confirmed an earlier save. Newer device changes are still waiting to sync.');
    setBootstrapped(true);
  }, [saveConfirmedBaseline, setRemoteSnapshot, setVault]);

  const runSyncNow = useCallback(async () => {
    if (!login) {
      if (syncInFlight.current) return;
      syncInFlight.current = true;
      setStatus('syncing');
      setMessage('Checking the private sync service and saved GitHub session…');
      try {
        const health = await getCloudHealth();
        setConfigured(health.configured);
        if (!health.configured) {
          setStatus('local-only');
          setMessage('Private sync is not configured here. This device still works locally.');
          setBootstrapped(true);
          return;
        }
        const session = await getCloudSession();
        if (!session) {
          setStatus('signed-out');
          setMessage('Sign in to load the private GitHub vault on this device.');
          setBootstrapped(true);
          return;
        }
        setLogin(session.login);
        const current = await getRemoteVault();
        await inspectRemote(current, vaultRef.current, setVault);
      } catch (cause) {
        await recordFailure(cause);
      } finally {
        syncInFlight.current = false;
        setSyncCycle((value) => value + 1);
      }
      return;
    }
    if (mergeReview) {
      setStatus('sync-conflict');
      setMessage('Review the changes from both copies before retrying sync.');
      return;
    }
    if (syncInFlight.current) return;
    syncInFlight.current = true;
    setStatus('syncing');
    setMessage('Checking GitHub for the latest vault…');
    try {
      const current = await getRemoteVault();
      const known = remoteRef.current;
      if (current.exists && current.data && (recoveryFailed.current || !known?.exists || current.revision !== known.revision)) {
        await inspectRemote(current, vaultRef.current, setVault);
      } else if (!current.exists && known?.exists) {
        setRemoteSnapshot(known);
        setStatus('failed');
        setMessage('GitHub did not return the previously saved vault. This device was left unchanged.');
        setError('The saved vault could not be confirmed. No device data was replaced.');
      } else {
        setRemoteSnapshot(current);
        if (current.exists && current.data && vaultsEqual(vaultRef.current, current.data)) {
          setLastSavedAt(current.updatedAt ?? current.data.updatedAt);
          setStatus('synced');
          setMessage('This device matches the private GitHub vault.');
          await saveConfirmedBaseline(current);
          retryAttempt.current = 0;
        } else {
          await writeVault(vaultRef.current, current.revision);
        }
      }
    } catch (cause) { await handleWriteError(cause); }
    finally { syncInFlight.current = false; setSyncCycle((value) => value + 1); }
  }, [handleWriteError, inspectRemote, login, mergeReview, recordFailure, saveConfirmedBaseline, setRemoteSnapshot, setVault, writeVault]);

  const syncNow = useCallback(() => {
    retryAttempt.current = 0;
    retryAfterMs.current = undefined;
    return runSyncNow();
  }, [runSyncNow]);

  useEffect(() => {
    if (!ready || !bootstrapped || !['synced', 'changes-pending'].includes(status) || !remote?.exists || !remote.data || syncInFlight.current) return;
    if (suppressAutoSync.current) { suppressAutoSync.current = false; return; }
    if (vaultsEqual(vault, remote.data)) return;
    const timer = window.setTimeout(() => {
      if (syncInFlight.current) return;
      syncInFlight.current = true;
      setStatus('syncing');
      setMessage('Saving this change to the private GitHub vault…');
      void writeVault(vaultRef.current, remote.revision)
        .catch((cause: unknown) => handleWriteError(cause))
        .finally(() => { syncInFlight.current = false; setSyncCycle((value) => value + 1); });
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [ready, bootstrapped, status, vault, remote, writeVault, handleWriteError, syncCycle]);

  useEffect(() => {
    if (!ready || !bootstrapped || !['service-unavailable', 'device-offline'].includes(status) || !online()) return;
    if (retryAttempt.current >= MAX_AUTOMATIC_SYNC_RETRIES) return;
    const attempt = retryAttempt.current + 1;
    const delay = nextSyncRetryDelay(attempt, retryAfterMs.current);
    const timer = window.setTimeout(() => {
      retryAttempt.current = attempt;
      void runSyncNow();
    }, delay);
    return () => window.clearTimeout(timer);
  }, [ready, bootstrapped, login, status, syncCycle, runSyncNow]);

  useEffect(() => {
    const retryIfPending = () => {
      if (!online() || !['service-unavailable', 'device-offline'].includes(status)) return;
      if (Date.now() - lastForegroundRetryAt.current < 5000) return;
      lastForegroundRetryAt.current = Date.now();
      retryAttempt.current = 0;
      retryAfterMs.current = undefined;
      void runSyncNow();
    };
    window.addEventListener('online', retryIfPending);
    window.addEventListener('focus', retryIfPending);
    document.addEventListener('visibilitychange', retryIfPending);
    return () => {
      window.removeEventListener('online', retryIfPending);
      window.removeEventListener('focus', retryIfPending);
      document.removeEventListener('visibilitychange', retryIfPending);
    };
  }, [status, runSyncNow]);

  useEffect(() => {
    if (!ready || !bootstrapped || !login || !remote?.exists) return;
    let active = true;
    const checkForUpdate = async () => {
      if (!active || document.visibilityState !== 'visible' || syncInFlight.current) return;
      syncInFlight.current = true;
      try {
        const revision = await getRemoteRevision();
        if (!active) return;
        if (!revision.exists) {
          setStatus('failed');
          setMessage('GitHub did not return the previously saved vault. This device was left unchanged.');
          setError('The saved vault could not be confirmed. No device data was replaced.');
        } else if (revision.revision !== remote.revision) {
          const latest = await getRemoteVault();
          if (active) await inspectRemote(latest, vaultRef.current, setVault);
        }
      } catch (cause) {
        if (active) await recordFailure(cause);
      } finally {
        syncInFlight.current = false;
        if (active) setSyncCycle((value) => value + 1);
      }
    };
    const refreshWhenVisible = () => { if (document.visibilityState === 'visible') void checkForUpdate(); };
    const timer = window.setInterval(() => void checkForUpdate(), 60_000);
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [ready, bootstrapped, login, remote?.revision, remote?.exists, inspectRemote, recordFailure, setVault]);

  const beginSignIn = useCallback(async () => {
    setError('');
    try {
      const started = await startDeviceSignIn();
      setDevice({ ...started, lastPollAt: 0 });
      setMessage('Enter the one-time code in GitHub, then return here.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not start GitHub sign-in.');
    }
  }, []);

  const checkSignIn = useCallback(async () => {
    if (!device) return;
    const waitMs = device.interval * 1000 - (Date.now() - device.lastPollAt);
    if (waitMs > 0) {
      setMessage(`Wait ${Math.ceil(waitMs / 1000)} seconds before checking again.`);
      return;
    }
    setDevice({ ...device, lastPollAt: Date.now() });
    setError('');
    setMessage('Checking GitHub authorization…');
    try {
      const result = await pollDeviceSignIn(device.deviceCode, device.interval);
      if (!result.authenticated) {
        if (result.interval) setDevice((current) => current ? { ...current, interval: result.interval! } : current);
        setMessage('Still waiting for approval. Check again after approving the code in GitHub.');
        return;
      }
      setDevice(null);
      const session = await getCloudSession();
      if (!session) throw new Error('GitHub did not create a sign-in session. Start again.');
      setLogin(session.login);
      const next = await getRemoteVault();
      await inspectRemote(next, vaultRef.current, setVault);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not finish GitHub sign-in.');
    }
  }, [device, inspectRemote, setVault]);

  const disconnect = useCallback(async () => {
    try {
      await signOutCloud();
      setLogin('');
      setDevice(null);
      setRemoteSnapshot(null);
      setMergeReview(null);
      setStatus(configured ? 'signed-out' : 'local-only');
      setMessage('Signed out. This device’s offline copy remains available.');
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not sign out.');
    }
  }, [configured, setRemoteSnapshot]);

  const setMergeChoice = useCallback((key: string, choice: MergeChoice) => {
    setMergeReview((current) => current ? { ...current, choices: { ...current.choices, [key]: choice } } : current);
    setError('');
  }, []);

  const chooseAllMerge = useCallback((choice: MergeChoice) => {
    setMergeReview((current) => current ? {
      ...current,
      choices: Object.fromEntries(current.plan.conflicts.map((conflict) => [conflict.key, choice])),
    } : current);
    setError('');
  }, []);

  const applyMergeReview = useCallback(async () => {
    const review = mergeReview;
    if (!review) return;
    const missing = review.plan.conflicts.filter((conflict) => !review.choices[conflict.key]);
    if (missing.length) {
      setError(`Choose which copy to keep for all ${missing.length} remaining changed record${missing.length === 1 ? '' : 's'}.`);
      return;
    }
    if (!vaultsEqual(vaultRef.current, review.deviceSnapshot)) {
      setMessage('This device changed while the review was open. Refreshing the comparison before continuing.');
      await inspectRemote(review.privateCopy, vaultRef.current, setVault);
      return;
    }
    if (syncInFlight.current) return;
    const merged = applyVaultMerge(review.plan, review.choices);
    try {
      await saveVault(merged);
    } catch {
      setStatus('failed');
      setMessage('The reviewed merge was not sent because this browser could not save it locally.');
      setError('Could not save the reviewed merge on this device. No GitHub write was attempted. Download a backup before retrying.');
      return;
    }
    vaultRef.current = merged;
    setVault(merged);
    // The reviewed resolution is now safely stored locally. If the remote write
    // fails, treat it as pending sync rather than leaving a stale review that
    // blocks every retry.
    setMergeReview(null);
    syncInFlight.current = true;
    setStatus('syncing');
    setMessage('Saving the reviewed merge to GitHub…');
    try { await writeVault(merged, review.privateCopy.revision); }
    catch (cause) { await handleWriteError(cause); }
    finally { syncInFlight.current = false; setSyncCycle((value) => value + 1); }
  }, [handleWriteError, inspectRemote, mergeReview, setVault, writeVault]);

  const getCurrentDeviceCopy = useCallback(async () => {
    const current = JSON.parse(JSON.stringify(vaultRef.current)) as VaultData;
    await saveVault(current);
    const confirmed = remoteRef.current?.exists ? remoteRef.current : null;
    return copyForDownload(current, 'current-device', confirmed?.revision ?? null, lastSavedAt);
  }, [lastSavedAt]);

  const getLastConfirmedCopy = useCallback(() => {
    const confirmed = remoteRef.current;
    if (!confirmed?.exists || !confirmed.data) return null;
    return copyForDownload(confirmed.data, 'last-confirmed-github', confirmed.revision, confirmed.updatedAt ?? confirmed.data.updatedAt);
  }, []);

  const getRecoveryCopies = useCallback(async () => (await listRecoveryVaults()).map((copy) => ({
    id: copy.id,
    savedAt: copy.savedAt,
    data: copyForDownload(copy.vault, 'previous-device', null, copy.savedAt),
  })), []);

  const changesPending = status === 'synced' && !!remote?.exists && !!remote.data && !vaultsEqual(vault, remote.data);
  const visibleStatus = changesPending ? 'changes-pending' : status;
  const visibleMessage = changesPending ? 'Changes on this device are waiting to be confirmed on GitHub.' : message;
  const updateInProgress = status === 'checking' || status === 'syncing' || changesPending || status === 'changes-pending';

  return { status: visibleStatus, configured, login, message: visibleMessage, error, device, remote, mergeReview, lastSavedAt, recoveryAvailable, updateInProgress, beginSignIn, checkSignIn, syncNow, disconnect, refreshRemote, getRecoveryCopies, getCurrentDeviceCopy, getLastConfirmedCopy, setMergeChoice, chooseAllMerge, applyMergeReview };
}
