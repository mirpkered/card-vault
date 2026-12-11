import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { emptyVault, migrateVault, SRG_SET_ID, type VaultData } from './domain';
import { hasRecoveryVault, listRecoveryVaults, loadPricingCache, loadRecoveryVault, loadSyncBaseline, loadVault, savePricingCache, saveRecoveryVault, saveSyncBaseline, saveVault, withBackupMetadata } from './storage';

const DB_NAME = 'card-vault';
const STORE = 'vault';

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error ?? new Error('Transaction aborted.'));
  });
}

async function resetDatabase() {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

describe('IndexedDB ownership migration', () => {
  beforeEach(async () => resetDatabase());

  it('backs up the exact old vault, migrates once, and preserves later edits after reload', async () => {
    const base = emptyVault();
    base.schemaVersion = 7;
    const cardId = 'set:kayou-naruto-nrea02:migration-test';
    base.catalog.cards.push({ id: cardId, setId: 'set:kayou-naruto-nrea02', number: 'T1', name: 'Migration test' });
    const legacyOwnership = { cardId, personal: 2, duplicates: 4, incoming: 1, updatedAt: 'legacy' };
    Object.assign(base.catalog, { ownership: [legacyOwnership], acquisitions: [{ id: 'incoming:test', cardId, quantity: 1, status: 'incoming' }] });
    const original = JSON.parse(JSON.stringify(base));

    const opening = indexedDB.open(DB_NAME, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
    const db = await requestResult(opening);
    const seedTransaction = db.transaction(STORE, 'readwrite');
    seedTransaction.objectStore(STORE).put(original, 'current');
    await transactionComplete(seedTransaction);
    db.close();

    const migrated = await loadVault();
    expect(migrated.schemaVersion).toBe(11);
    expect(migrated.catalog.ownership).toEqual([{ cardId, owned: true, updatedAt: 'legacy' }]);
    expect(migrated.ownershipMigrationBackups[0].ownershipRecords).toEqual([legacyOwnership]);
    expect(migrated.ownershipMigrationBackups[0].acquisitionRecords).toEqual([{ id: 'incoming:test', cardId, quantity: 1, status: 'incoming' }]);

    const verifyDb = await requestResult(indexedDB.open(DB_NAME, 1));
    const verifyTransaction = verifyDb.transaction(STORE, 'readonly');
    const store = verifyTransaction.objectStore(STORE);
    const [savedCurrent, savedOriginal] = await Promise.all([
      requestResult(store.get('current')),
      requestResult(store.get('before-ownership-v8')),
    ]);
    verifyDb.close();
    expect(savedOriginal).toEqual(original);
    expect((savedCurrent as VaultData).schemaVersion).toBe(11);

    const edited: VaultData = {
      ...migrated,
      ownershipMigrationAcknowledgments: [`ownership-migration:duplicate-only:${cardId}`],
      catalog: { ...migrated.catalog, ownership: [{ cardId, owned: false, ownedFinish: 'foil', updatedAt: 'later edit' }] },
    };
    await saveVault(edited);
    const reloaded = await loadVault();
    expect(reloaded.catalog.ownership[0]).toMatchObject({ cardId, owned: false, ownedFinish: 'foil', updatedAt: 'later edit' });
    expect(reloaded.ownershipMigrationAcknowledgments).toEqual([`ownership-migration:duplicate-only:${cardId}`]);
    expect(reloaded.ownershipMigrationBackups).toHaveLength(1);
  });
});

describe('sync recovery and backup safety', () => {
  beforeEach(async () => resetDatabase());

  it('serializes rapid local snapshots and keeps all 50 cumulative ownership edits', async () => {
    const base = emptyVault();
    const cards = Array.from({ length: 50 }, (_, index) => ({
      id: `synthetic:performance:${index + 1}`,
      setId: 'set:kayou-naruto-nrea02',
      number: String(index + 1),
      name: `Synthetic card ${index + 1}`,
    }));
    base.catalog.cards.push(...cards);
    let snapshot = base;
    const writes: Promise<void>[] = [];
    for (const card of cards) {
      snapshot = {
        ...snapshot,
        updatedAt: `2026-12-07T00:00:${String(writes.length).padStart(2, '0')}.000Z`,
        catalog: {
          ...snapshot.catalog,
          ownership: [...snapshot.catalog.ownership, { cardId: card.id, owned: true, updatedAt: 'synthetic' }],
        },
      };
      writes.push(saveVault(snapshot));
    }
    await Promise.all(writes);
    const saved = await loadVault();
    expect(saved.catalog.ownership).toHaveLength(50);
    expect(saved.catalog.ownership.every((record) => record.owned)).toBe(true);
    expect(saved.catalog.cards).toHaveLength(50);
  });

  it('preserves an existing recovery copy and appends each newer recovery separately', async () => {
    const older = emptyVault();
    older.updatedAt = '2026-12-01T12:00:00.000Z';
    older.catalog.cards.push({ id: 'set:kayou-naruto-nrea02:recovery-older', setId: 'set:kayou-naruto-nrea02', number: 'REC-1', name: 'Older local copy' });
    const opening = indexedDB.open(DB_NAME, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
    const db = await requestResult(opening);
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(older, 'before-private-refresh');
    await transactionComplete(tx);
    db.close();

    const newer = emptyVault();
    newer.updatedAt = '2026-12-05T15:05:23.273Z';
    newer.catalog.cards.push({ id: 'set:kayou-naruto-nrea02:recovery-newer', setId: 'set:kayou-naruto-nrea02', number: 'REC-2', name: 'Newer local copy' });
    await saveRecoveryVault(newer);
    await saveRecoveryVault(newer);

    const copies = await listRecoveryVaults();
    expect(copies).toHaveLength(2);
    expect(copies[0].vault.catalog.cards[0].id).toBe('set:kayou-naruto-nrea02:recovery-newer');
    expect(copies[1].vault.catalog.cards[0].id).toBe('set:kayou-naruto-nrea02:recovery-older');
    expect((await loadRecoveryVault())?.catalog.cards[0].id).toBe('set:kayou-naruto-nrea02:recovery-newer');
    expect(await hasRecoveryVault()).toBe(true);

    const verifyDb = await requestResult(indexedDB.open(DB_NAME, 1));
    const savedOld = await requestResult(verifyDb.transaction(STORE, 'readonly').objectStore(STORE).get('before-private-refresh')) as VaultData;
    verifyDb.close();
    expect(savedOld.catalog.cards[0].id).toBe('set:kayou-naruto-nrea02:recovery-older');
  });

  it('persists only a compact last-confirmed ownership checkpoint', async () => {
    const vault = emptyVault();
    const baseline = { revision: 'a'.repeat(40), confirmedAt: '2026-12-05T15:05:23.273Z', ownership: [{ cardId: 'set:one:01', owned: false, updatedAt: 'sync' }] };
    await saveSyncBaseline(baseline);
    await saveVault(vault);
    expect(await loadSyncBaseline()).toEqual(baseline);
  });

  it('stores pricing cache separately from the synchronized vault record', async () => {
    const vault = emptyVault();
    await saveVault(vault);
    const cache = { schemaVersion: 1, lastAttemptAt: '2026-12-06T10:00:00.000Z', lastSuccessfulRefreshAt: '2026-12-06T10:00:00.000Z', prices: [{ cardId: 'public:card', amountByFinishMinor: { nonfoil: 123 } }] };
    await savePricingCache(cache);
    expect(await loadPricingCache()).toEqual(cache);
    expect(await loadVault()).toEqual(vault);
    const db = await requestResult(indexedDB.open(DB_NAME, 1));
    const store = db.transaction(STORE, 'readonly').objectStore(STORE);
    expect(await requestResult(store.get('pricing-cache-v1'))).toEqual(cache);
    expect(await requestResult(store.get('current'))).toEqual(vault);
    db.close();
  });

  it('exports a current-device backup that restores the vault without changing its catalog or ownership', () => {
    const vault = emptyVault();
    const cardId = `${SRG_SET_ID}:backup-test`;
    vault.catalog.cards.push({ id: cardId, setId: SRG_SET_ID, number: '5', slot: 'numbered', name: 'Backup card' });
    vault.catalog.ownership.push({ cardId, owned: false, variantOwnership: { 'variant:super-rare-games:holo': true }, updatedAt: 'saved' });
    const backup = withBackupMetadata(vault, { format: 'collect-everything-backup', formatVersion: 1, copyKind: 'current-device', exportedAt: '2026-12-05T15:10:00.000Z', remoteRevision: 'b'.repeat(40), lastConfirmedAt: '2026-12-05T15:05:00.000Z' });
    const restored = migrateVault(JSON.parse(JSON.stringify(backup)));
    expect(restored.catalog).toEqual(vault.catalog);
    expect(restored.updatedAt).toBe(vault.updatedAt);
    expect(backup.backupMetadata).toMatchObject({ copyKind: 'current-device', remoteRevision: 'b'.repeat(40) });
  });
});
