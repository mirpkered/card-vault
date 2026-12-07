import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'vite';

const filePath = process.argv[2];
// Keep aligned with worker/src/index.ts MAX_SNAPSHOT_BYTES.
const MAX_SNAPSHOT_BYTES = 16_000_000;
if (!filePath) {
  console.error('Usage: node scripts/verify-vault-migration.mjs <backup.json>');
  process.exit(2);
}

let source;
try {
  source = JSON.parse(await readFile(path.resolve(filePath), 'utf8'));
} catch {
  console.error('The supplied backup could not be read as JSON.');
  process.exit(1);
}

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
try {
  const domain = await vite.ssrLoadModule('/src/domain.ts');
  const migrated = domain.migrateVault(source);
  if (!domain.validateVault(migrated)) throw new Error('Migrated vault failed validation.');
  const migratedSnapshotBytes = new TextEncoder().encode(JSON.stringify(migrated)).byteLength;
  if (migratedSnapshotBytes > MAX_SNAPSHOT_BYTES) throw new Error('Migrated vault exceeds the private sync snapshot limit.');

  const sourceOwnership = new Map(source.catalog.ownership.map((item) => [item.cardId, item]));
  const nextOwnership = new Map(migrated.catalog.ownership.map((item) => [item.cardId, item]));
  const archivedCards = new Set(migrated.catalogMigrationBackups
    .filter((backup) => backup.id.includes('srg-no-title-switch-releases'))
    .flatMap((backup) => backup.removedCards.map((card) => card.id)));
  let preservedOwnership = 0;
  for (const [cardId, before] of sourceOwnership) {
    if (archivedCards.has(cardId)) continue;
    const after = nextOwnership.get(cardId);
    if (!after || after.owned !== before.owned || JSON.stringify(after.variantOwnership ?? {}) !== JSON.stringify(before.variantOwnership ?? {})) {
      throw new Error('Migration changed an existing Owned or Holo state outside the documented Title Card removals.');
    }
    preservedOwnership += 1;
  }

  const targetSets = migrated.catalog.sets.filter((set) => set.seriesId === domain.SRG_SERIES_ID
    && set.platformId === 'nintendo-switch' && set.setKind === 'release'
    && ['001', '002'].includes(domain.normalizeSrgReleaseNumber(set.releaseNumber) ?? ''));
  if (targetSets.length !== 2) throw new Error('Expected both confirmed Nintendo Switch no-Title-Card releases.');
  const remainingTitles = migrated.catalog.cards.filter((card) => targetSets.some((set) => set.id === card.setId)
    && (card.slot === 'title' || card.number?.trim().toLowerCase() === 'title'));
  if (remainingTitles.length) throw new Error('A confirmed nonexistent Title Card remains active.');
  if (targetSets.some((set) => set.cardStructure?.titleCard !== false || set.expectedCardCount !== 5)) {
    throw new Error('The no-Title-Card completion metadata is incorrect.');
  }
  if (!archivedCards.size || [...archivedCards].some((id) => nextOwnership.has(id))) {
    throw new Error('Removed Title Card definitions were not retained only in the recovery archive.');
  }

  console.log(JSON.stringify({
    sourceSchemaVersion: source.schemaVersion,
    migratedSchemaVersion: migrated.schemaVersion,
    activeCardsBefore: source.catalog.cards.length,
    activeCardsAfter: migrated.catalog.cards.length,
    titleCardsArchived: archivedCards.size,
    ownedAndHoloRecordsPreserved: preservedOwnership,
    newCatalogMigrationBackups: migrated.catalogMigrationBackups.length,
    migratedSnapshotBytes,
    valid: true,
  }));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Vault migration validation failed.');
  process.exitCode = 1;
} finally {
  await vite.close();
}
