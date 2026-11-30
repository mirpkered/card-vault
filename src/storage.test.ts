import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { emptyVault, type VaultData } from './domain';
import { loadVault, saveVault } from './storage';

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
    expect(migrated.schemaVersion).toBe(9);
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
    expect((savedCurrent as VaultData).schemaVersion).toBe(9);

    const edited: VaultData = {
      ...migrated,
      ownershipMigrationAcknowledgments: [`ownership-migration:duplicate-only:${cardId}`],
      catalog: { ...migrated.catalog, ownership: [{ cardId, owned: false, updatedAt: 'later edit' }] },
    };
    await saveVault(edited);
    const reloaded = await loadVault();
    expect(reloaded.catalog.ownership[0]).toMatchObject({ cardId, owned: false, updatedAt: 'later edit' });
    expect(reloaded.ownershipMigrationAcknowledgments).toEqual([`ownership-migration:duplicate-only:${cardId}`]);
    expect(reloaded.ownershipMigrationBackups).toHaveLength(1);
  });
});
