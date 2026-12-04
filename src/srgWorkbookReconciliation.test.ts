import { describe, expect, it } from 'vitest';
import {
  cardStatus, compareSrgWorkbook, emptyVault, isHoloOwned, mergeSrgWorkbookReviewDecisions, recordSrgWorkbookObservations,
  migrateVault, SRG_DEFAULT_CARD_STRUCTURE, SRG_SERIES_ID, SRG_SET_ID,
  srgWorkbookDiscrepancyId, updateSrgWorkbookReview, validateVault,
  type CardDefinition, type CardSet, type VaultData,
} from './domain';

const stamp = '2026-12-04T12:00:00.000Z';

function workbookVault(options: { row?: number; marker?: 'complete' | 'incomplete' | 'unmarked'; platform?: 'nintendo-switch' | 'nintendo-switch-2'; name?: string; missingCardNumber?: string } = {}) {
  const vault = emptyVault();
  const row = options.row ?? 3;
  const marker = options.marker ?? 'complete';
  const platform = options.platform ?? 'nintendo-switch';
  const parentSetId = platform === 'nintendo-switch' ? SRG_SET_ID : 'set:srg-switch:nintendo-switch-2';
  const setSuffix = (options.name ?? 'Test Release').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const set: CardSet = {
    id: `set:srg-switch:${platform}:test-release-${row}-${setSuffix}`, seriesId: SRG_SERIES_ID, name: options.name ?? 'Test Release',
    releaseNumber: platform === 'nintendo-switch' ? '001' : '001', tracked: true, parentSetId, platformId: platform,
    setKind: 'release', expectedCardCount: 6, cardStructure: SRG_DEFAULT_CARD_STRUCTURE,
    ...(options.row !== undefined || marker !== 'unmarked' ? { sourceRow: row } : {}),
    ...(marker !== 'unmarked' ? { sourceCompletionIndicator: marker } : {}),
  };
  const cards: CardDefinition[] = ['Title', '1', '2', '3', '4', '5'].map((number) => ({
    id: `${set.id}:${number.toLowerCase()}`, setId: set.id, number, name: number === 'Title' ? 'Title Card' : `Card ${number}`,
    slot: number === 'Title' ? 'title' : 'numbered', releaseName: set.name,
    ...(marker !== 'unmarked' ? { releaseSourceCompletionIndicator: marker } : {}),
    ...(options.row !== undefined || marker !== 'unmarked' ? { releaseSourceRow: row } : {}),
  }));
  vault.catalog.sets.push(set);
  vault.catalog.cards.push(...cards);
  // A fixture can mirror a blank Personal cell while preserving the marker conflict.
  vault.catalog.ownership.push(...cards.filter((card) => card.number !== (options.missingCardNumber ?? 'Title')).map((card) => ({ cardId: card.id, owned: true, updatedAt: stamp })));
  return { vault, set, cards };
}

describe('Super Rare Games workbook reconciliation', () => {
  it('treats a green marker with an unchecked Title Card as actionable and never changes Owned', () => {
    const { vault, cards } = workbookVault({ row: 77, marker: 'complete', name: 'Example Complete Release' });
    const beforeOwnership = structuredClone(vault.catalog.ownership);
    const comparison = compareSrgWorkbook(vault.catalog, vault.catalog.ownership);
    expect(comparison.actionableDiscrepancies).toHaveLength(1);
    expect(comparison.actionableDiscrepancies[0].missingCards.map((card) => card.number)).toEqual(['Title']);
    const reviewed = updateSrgWorkbookReview(vault, comparison.actionableDiscrepancies[0], 'reviewed', stamp);
    expect(reviewed.catalog.ownership).toEqual(beforeOwnership);
    expect(cardStatus(cards[0].id, reviewed.catalog.ownership)).toBe('missing');
    expect(isHoloOwned(cards[5].id, reviewed.catalog.ownership)).toBe(false);
    expect(compareSrgWorkbook(reviewed.catalog, reviewed.catalog.ownership, reviewed.srgWorkbookReviewDecisions).actionableDiscrepancies).toHaveLength(0);
  });

  it('detects a green marker missing Card #1 and a yellow marker with all six cards Owned', () => {
    const green = workbookVault({ row: 78, marker: 'complete', name: 'Example Green Release', missingCardNumber: '1' });
    const yellow = workbookVault({ row: 79, marker: 'incomplete', name: 'Example Yellow Release', missingCardNumber: 'not-a-card' });
    green.vault.catalog.sets.push(yellow.set);
    green.vault.catalog.cards.push(...yellow.cards);
    green.vault.catalog.ownership.push(...yellow.vault.catalog.ownership);
    const comparison = compareSrgWorkbook(green.vault.catalog, green.vault.catalog.ownership);
    expect(comparison.actionableDiscrepancies).toHaveLength(2);
    expect(comparison.actionableDiscrepancies[0].missingCards.map((card) => card.number)).toEqual(['1']);
    expect(comparison.actionableDiscrepancies[1].indicator).toBe('incomplete');
    expect(comparison.actionableDiscrepancies[1].missingCards).toHaveLength(0);
  });

  it('keeps a missing color marker as historical information, not an ownership discrepancy', () => {
    const first = workbookVault({ row: 108, marker: 'unmarked', name: 'Example Unmarked Release A', missingCardNumber: '4' });
    const others = [
      workbookVault({ row: 115, marker: 'unmarked', name: 'Example Unmarked Release B', missingCardNumber: '4' }),
      workbookVault({ row: 122, marker: 'unmarked', name: 'Example Unmarked Release C', missingCardNumber: '2' }),
    ];
    for (const { vault } of others) {
      first.vault.catalog.sets.push(...vault.catalog.sets.filter((set) => set.setKind === 'release'));
      first.vault.catalog.cards.push(...vault.catalog.cards);
      first.vault.catalog.ownership.push(...vault.catalog.ownership);
    }
    const comparison = compareSrgWorkbook(first.vault.catalog, first.vault.catalog.ownership);
    expect(comparison.actionableDiscrepancies).toHaveLength(0);
    expect(comparison.historicalDifferences).toHaveLength(3);
    expect(comparison.historicalDifferences.map((entry) => [entry.name, entry.sourceRow, entry.missingCards[0]?.number])).toEqual([
      ['Example Unmarked Release A', 108, '4'], ['Example Unmarked Release B', 115, '4'], ['Example Unmarked Release C', 122, '2'],
    ]);
  });

  it('classifies releases without workbook rows as catalog additions', () => {
    const { vault } = workbookVault({ marker: 'unmarked', name: 'Out of Sight' });
    const comparison = compareSrgWorkbook(vault.catalog, vault.catalog.ownership);
    expect(comparison.actionableDiscrepancies).toHaveLength(0);
    expect(comparison.historicalDifferences).toHaveLength(0);
    expect(comparison.catalogAdditions).toMatchObject([{ name: 'Out of Sight', requiredCards: expect.any(Array) }]);
  });

  it('does not count archived workbook source records as active comparisons', () => {
    const { vault, set } = workbookVault({ row: 93, marker: 'complete', name: 'Archived Historical Release' });
    vault.catalog.sets = vault.catalog.sets.map((item) => item.id === set.id ? { ...item, archived: true, tracked: false } : item);
    const comparison = compareSrgWorkbook(vault.catalog, vault.catalog.ownership);
    expect(comparison.actionableDiscrepancies).toHaveLength(0);
    expect(comparison.catalogAdditions).toHaveLength(0);
    expect(comparison.historicalDifferences).toHaveLength(0);
  });

  it('uses stable set identities even when separate platforms share a display title', () => {
    const first = workbookVault({ marker: 'unmarked', name: 'Same Game' });
    const second = workbookVault({ marker: 'unmarked', platform: 'nintendo-switch-2', name: 'Same Game' });
    first.vault.catalog.sets.push(...second.vault.catalog.sets.filter((set) => set.setKind === 'release'));
    first.vault.catalog.cards.push(...second.vault.catalog.cards);
    const additions = compareSrgWorkbook(first.vault.catalog, first.vault.catalog.ownership).catalogAdditions;
    expect(additions).toHaveLength(2);
    expect(new Set(additions.map((entry) => entry.setId)).size).toBe(2);
  });

  it('persists reviewed state through JSON restore and keeps the original ownership backup unchanged', () => {
    const { vault } = workbookVault({ row: 42, marker: 'complete', name: 'Example Release B', missingCardNumber: '1' });
    const backup = { id: 'legacy-backup', sourceSchemaVersion: 7, migratedAt: stamp, ownershipRecords: [{ cardId: 'legacy', personal: 0 }], acquisitionRecords: [], ambiguousDuplicateOnlyCardIds: [], conflictingHoloCardIds: [] };
    vault.ownershipMigrationBackups.push(backup);
    const comparison = compareSrgWorkbook(vault.catalog, vault.catalog.ownership);
    const reviewed = updateSrgWorkbookReview(vault, comparison.actionableDiscrepancies[0], 'reviewed', stamp);
    const restored = migrateVault(JSON.parse(JSON.stringify(reviewed)));
    expect(validateVault(restored)).toBe(true);
    expect(restored.srgWorkbookReviewDecisions).toHaveLength(1);
    expect(restored.srgWorkbookReviewDecisions?.[0].id).toBe(srgWorkbookDiscrepancyId(comparison.actionableDiscrepancies[0].setId, 'complete'));
    expect(restored.catalog.ownership).toEqual(vault.catalog.ownership);
    expect(restored.ownershipMigrationBackups).toEqual([backup]);
  });

  it('reopens a reviewed discrepancy and merges the latest decision across sync copies', () => {
    const { vault } = workbookVault({ row: 91, marker: 'complete', name: 'Example Complete Release C' });
    const entry = compareSrgWorkbook(vault.catalog, vault.catalog.ownership).actionableDiscrepancies[0];
    const reviewed = updateSrgWorkbookReview(vault, entry, 'reviewed', '2026-12-04T12:00:00.000Z');
    const reviewedEntry = compareSrgWorkbook(reviewed.catalog, reviewed.catalog.ownership, reviewed.srgWorkbookReviewDecisions).resolvedDiscrepancies[0];
    const reopened = updateSrgWorkbookReview(reviewed, reviewedEntry, 'reopened', '2026-12-04T12:01:00.000Z');
    const merged = mergeSrgWorkbookReviewDecisions(reviewed.srgWorkbookReviewDecisions ?? [], reopened.srgWorkbookReviewDecisions ?? []);
    expect(merged).toHaveLength(1);
    expect(merged[0].status).toBe('reopened');
    expect(compareSrgWorkbook(reopened.catalog, reopened.catalog.ownership, merged).actionableDiscrepancies).toHaveLength(1);
  });

  it('keeps a corrected conflict in resolved history and protects explicit decisions from newer automatic observations', () => {
    const { vault, cards } = workbookVault({ row: 92, marker: 'complete', name: 'Example Corrected Release' });
    const entry = compareSrgWorkbook(vault.catalog, vault.catalog.ownership).actionableDiscrepancies[0];
    const observed = recordSrgWorkbookObservations(vault, [entry], stamp);
    expect(compareSrgWorkbook(observed.catalog, observed.catalog.ownership, observed.srgWorkbookReviewDecisions).actionableDiscrepancies).toHaveLength(1);
    expect(observed.catalog.ownership).toEqual(vault.catalog.ownership);

    observed.catalog.ownership.push({ cardId: cards.find((card) => card.number === 'Title')!.id, owned: true, updatedAt: stamp });
    const reconciled = compareSrgWorkbook(observed.catalog, observed.catalog.ownership, observed.srgWorkbookReviewDecisions);
    expect(reconciled.actionableDiscrepancies).toHaveLength(0);
    expect(reconciled.resolvedDiscrepancies[0].reviewDecision?.status).toBe('noticed');

    const explicitlyReviewed = updateSrgWorkbookReview(vault, entry, 'reviewed', stamp).srgWorkbookReviewDecisions ?? [];
    const laterObservation = { ...observed.srgWorkbookReviewDecisions![0], updatedAt: '2026-12-04T13:00:00.000Z' };
    expect(mergeSrgWorkbookReviewDecisions(explicitlyReviewed, [laterObservation])[0].status).toBe('reviewed');
  });

  it('normalizes a schema-v9 backup with no review extension without changing its catalog or ownership', () => {
    const { vault } = workbookVault({ row: 72, marker: 'complete', name: 'Example Complete Release D' });
    const oldBackup = { ...vault } as VaultData;
    delete oldBackup.srgWorkbookReviewDecisions;
    const restored = migrateVault(oldBackup);
    expect(restored.srgWorkbookReviewDecisions).toEqual([]);
    expect(restored.catalog).toEqual(vault.catalog);
  });
});
