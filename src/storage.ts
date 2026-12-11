import { initialVault, migrateVault, type Ownership, type VaultData } from './domain';

const DB_NAME = 'card-vault';
const STORE = 'vault';
const KEY = 'current';
const RECOVERY_KEY = 'before-private-refresh';
const RECOVERY_KEY_PREFIX = `${RECOVERY_KEY}:`;
const RECOVERY_HASH_KEY = `${RECOVERY_KEY}-last-hash`;
const OWNERSHIP_MIGRATION_BACKUP_KEY = 'before-ownership-v8';
const SYNC_BASELINE_KEY = 'last-confirmed-private-sync-baseline';
const PRICING_CACHE_KEY = 'pricing-cache-v1';

export type DeviceRecoveryCopy = { id: string; savedAt: string; vault: VaultData };
export type SyncBaseline = { revision: string; confirmedAt: string; ownership: Ownership[] };
export type BackupCopyKind = 'current-device' | 'previous-device' | 'last-confirmed-github';
export type BackupMetadata = { format: 'collect-everything-backup'; formatVersion: 1; copyKind: BackupCopyKind; exportedAt: string; remoteRevision: string | null; lastConfirmedAt: string | null };

export function withBackupMetadata(data: VaultData, metadata: BackupMetadata): VaultData & { backupMetadata: BackupMetadata } {
  return { ...data, backupMetadata: metadata };
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

export async function loadVault(): Promise<VaultData> {
  if (!('indexedDB' in globalThis)) return initialVault();
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const get = store.get(KEY);
    let result = initialVault();
    let failure: unknown;
    get.onsuccess = () => {
      try {
        if (!get.result) return;
        const raw = get.result as { schemaVersion?: number };
        result = migrateVault(raw);
        if (raw.schemaVersion !== result.schemaVersion) {
          const saved = store.getKey(OWNERSHIP_MIGRATION_BACKUP_KEY);
          saved.onsuccess = () => {
            if (saved.result === undefined) store.put(raw, OWNERSHIP_MIGRATION_BACKUP_KEY);
            store.put(result, KEY);
          };
          saved.onerror = () => { failure = saved.error; tx.abort(); };
        }
      } catch (error) {
        failure = error;
        tx.abort();
      }
    };
    get.onerror = () => { failure = get.error; tx.abort(); };
    tx.oncomplete = () => { db.close(); resolve(result); };
    tx.onerror = () => { db.close(); reject(failure ?? tx.error); };
    tx.onabort = () => { db.close(); reject(failure ?? tx.error ?? new Error('Local vault migration was cancelled.')); };
  });
}

type VaultSaveWaiter = { resolve: () => void; reject: (error: unknown) => void };
let queuedVaultSnapshot: VaultData | null = null;
let queuedVaultWaiters: VaultSaveWaiter[] = [];
let vaultSaveDrainRunning = false;

async function saveVaultDirect(data: VaultData): Promise<void> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(data, KEY);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

/**
 * Serialize local snapshots and collapse only writes that have not started.
 * Each newer vault is a complete snapshot containing all earlier edits, so a
 * rapid run of checkbox changes can be committed once without losing state.
 */
export function saveVault(data: VaultData): Promise<void> {
  if (!('indexedDB' in globalThis)) return Promise.reject(new Error('IndexedDB is unavailable in this browser. Export a backup before closing this page.'));
  const saved = new Promise<void>((resolve, reject) => {
    queuedVaultSnapshot = data;
    queuedVaultWaiters.push({ resolve, reject });
  });
  if (!vaultSaveDrainRunning) {
    vaultSaveDrainRunning = true;
    void drainVaultSaveQueue();
  }
  return saved;
}

async function drainVaultSaveQueue(): Promise<void> {
  try {
    while (queuedVaultSnapshot) {
      const snapshot = queuedVaultSnapshot;
      const waiters = queuedVaultWaiters;
      queuedVaultSnapshot = null;
      queuedVaultWaiters = [];
      try {
        await saveVaultDirect(snapshot);
        for (const waiter of waiters) waiter.resolve();
      } catch (error) {
        for (const waiter of waiters) waiter.reject(error);
      }
    }
  } finally {
    vaultSaveDrainRunning = false;
    // A new caller can enqueue after the loop's last check but before this
    // finally runs only through a separate microtask; start another drain if so.
    if (queuedVaultSnapshot) {
      vaultSaveDrainRunning = true;
      void drainVaultSaveQueue();
    }
  }
}

export async function saveSyncBaseline(baseline: SyncBaseline): Promise<void> {
  if (!('indexedDB' in globalThis)) throw new Error('IndexedDB is unavailable in this browser.');
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(baseline, SYNC_BASELINE_KEY);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

export async function loadSyncBaseline(): Promise<SyncBaseline | null> {
  if (!('indexedDB' in globalThis)) return null;
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const get = tx.objectStore(STORE).get(SYNC_BASELINE_KEY);
    get.onsuccess = () => {
      const value = get.result as unknown;
      if (!value || typeof value !== 'object') { db.close(); resolve(null); return; }
      const candidate = value as Partial<SyncBaseline>;
      if (typeof candidate.revision !== 'string' || !/^[a-f0-9]{40}$/i.test(candidate.revision)
        || typeof candidate.confirmedAt !== 'string' || !Array.isArray(candidate.ownership)) { db.close(); resolve(null); return; }
      db.close();
      resolve({ revision: candidate.revision, confirmedAt: candidate.confirmedAt, ownership: candidate.ownership as Ownership[] });
    };
    get.onerror = () => { db.close(); reject(get.error); };
  });
}

/** Price snapshots are device-local cache data, separate from the synced vault and its backups. */
export async function loadPricingCache(): Promise<unknown | null> {
  if (!('indexedDB' in globalThis)) return null;
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const get = tx.objectStore(STORE).get(PRICING_CACHE_KEY);
    get.onsuccess = () => { const value = get.result ?? null; db.close(); resolve(value); };
    get.onerror = () => { db.close(); reject(get.error); };
  });
}

/** Price-cache failures must never affect ownership saves or private synchronization. */
export async function savePricingCache(value: unknown): Promise<void> {
  if (!('indexedDB' in globalThis)) throw new Error('IndexedDB is unavailable in this browser.');
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, PRICING_CACHE_KEY);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

export async function saveRecoveryVault(data: VaultData): Promise<void> {
  if (!('indexedDB' in globalThis)) throw new Error('IndexedDB is unavailable in this browser.');
  const fingerprint = await recoveryFingerprint(data);
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const previousFingerprint = store.get(RECOVERY_HASH_KEY);
    previousFingerprint.onsuccess = () => {
      if (previousFingerprint.result === fingerprint) return;
      const savedAt = new Date().toISOString();
      const nonce = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2);
      store.put({ kind: 'device-recovery', savedAt, fingerprint, vault: data }, `${RECOVERY_KEY_PREFIX}${savedAt}:${nonce}`);
      store.put(fingerprint, RECOVERY_HASH_KEY);
    };
    previousFingerprint.onerror = () => { db.close(); reject(previousFingerprint.error); };
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error ?? new Error('Device recovery save was cancelled.')); };
  });
}

async function recoveryFingerprint(data: VaultData): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  try {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)].map((part) => part.toString(16).padStart(2, '0')).join('');
  } catch {
    let hash = 2166136261;
    for (const byte of bytes) { hash ^= byte; hash = Math.imul(hash, 16777619); }
    return `${bytes.byteLength}:${(hash >>> 0).toString(16)}`;
  }
}

export async function loadRecoveryVault(): Promise<VaultData | null> {
  const copies = await listRecoveryVaults();
  return copies[0]?.vault ?? null;
}

export async function listRecoveryVaults(): Promise<DeviceRecoveryCopy[]> {
  if (!('indexedDB' in globalThis)) return [];
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const store = tx.objectStore(STORE);
    const keys = store.getAllKeys();
    const values = store.getAll();
    tx.oncomplete = () => {
      try {
        const copies: DeviceRecoveryCopy[] = [];
        keys.result.forEach((key, index) => {
          if (typeof key !== 'string' || (key !== RECOVERY_KEY && !key.startsWith(RECOVERY_KEY_PREFIX))) return;
          const value = values.result[index] as unknown;
          if (key === RECOVERY_KEY) {
            const vault = migrateVault(value);
            copies.push({ id: key, savedAt: vault.updatedAt, vault });
            return;
          }
          if (!value || typeof value !== 'object' || !('vault' in value)) throw new Error('A saved device recovery copy has an invalid format.');
          const envelope = value as { savedAt?: unknown; vault: unknown };
          const vault = migrateVault(envelope.vault);
          copies.push({ id: key, savedAt: typeof envelope.savedAt === 'string' ? envelope.savedAt : vault.updatedAt, vault });
        });
        copies.sort((left, right) => right.savedAt.localeCompare(left.savedAt) || right.id.localeCompare(left.id));
        resolve(copies);
      } catch (error) { reject(error); }
      finally { db.close(); }
    };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

export async function hasRecoveryVault(): Promise<boolean> {
  if (!('indexedDB' in globalThis)) return false;
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const keys = tx.objectStore(STORE).getAllKeys();
    keys.onsuccess = () => { const found = keys.result.some((key) => key === RECOVERY_KEY || (typeof key === 'string' && key.startsWith(RECOVERY_KEY_PREFIX))); db.close(); resolve(found); };
    keys.onerror = () => { db.close(); reject(keys.error); };
  });
}
