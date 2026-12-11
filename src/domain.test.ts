import { describe, expect, it } from 'vitest';
import {
  buildMissingChecklist, cardStatus, completion, decodeHtmlAmpersands, emptyVault, filterCards, findConflicts, getTrackedCards, isHoloOwned,
  isSrgHoloEligible, migrateVault, parseCsv, reviewReleaseMarkers, sortCardsByNumber,
  setOwnedForCards, SRG_HOLO_VARIANT_ID, SRG_SERIES_ID, SRG_SET_ID, superRareFullCompletion, validateCatalog,
  validateInventoryRows, type CardDefinition, type CardSet, type CardVariant, type Ownership,
} from './domain';

const cards: CardDefinition[] = [
  { id: 'set:one:01', setId: 'set:one', number: '01', name: 'Kakashi', rarity: 'Rare' },
  { id: 'set:two:01', setId: 'set:two', number: '01', name: 'Naruto' },
  { id: 'set:one:02', setId: 'set:one', number: '02', name: 'Sasuke' },
];
const ownership: Ownership[] = [
  { cardId: cards[0].id, owned: true, updatedAt: '2026-01-01' },
  { cardId: cards[1].id, owned: false, updatedAt: '2026-01-01' },
];

function legacyVault(): { schemaVersion: number; updatedAt: string; catalog: any; ownershipMigrationBackups?: unknown[] } {
  const current = emptyVault();
  const releaseCards: CardDefinition[] = ['Title', '1', '2', '3', '4', '5'].map((number) => ({
    id: `${SRG_SET_ID}:sample:${number.toLowerCase()}`, setId: SRG_SET_ID, number,
    name: number === 'Title' ? 'Title card' : `Card ${number}`,
    slot: number === 'Title' ? 'title' : 'numbered', releaseName: 'Sample release',
  }));
  const card5 = releaseCards.find((card) => card.number === '5')!;
  current.catalog.cards.push(...releaseCards);
  current.catalog.sets.push({ id: 'set:one', seriesId: 'series:kayou-naruto', name: 'Test Set One', tracked: true }, { id: 'set:two', seriesId: 'series:kayou-naruto', name: 'Test Set Two', tracked: true });
  current.catalog.cards.push(...cards);
  const legacyCatalog = {
    ...current.catalog,
    acquisitions: [{ id: 'acquisition:incoming-only', cardId: cards[1].id, quantity: 2, status: 'incoming' }],
    ownership: [
      { cardId: cards[0].id, personal: 1, duplicates: 4, incoming: 2, updatedAt: 'physical' },
      { cardId: cards[1].id, personal: 0, duplicates: 0, incoming: 2, updatedAt: 'incoming-only' },
      { cardId: cards[2].id, personal: 0, duplicates: 3, incoming: 0, updatedAt: 'duplicate-only' },
      { cardId: card5.id, variantId: `${card5.id}:normal`, personal: 1, duplicates: 5, incoming: 0, updatedAt: 'regular' },
    ],
  };
  return { schemaVersion: 7, updatedAt: '2026-11-27T12:00:00.000Z', catalog: legacyCatalog };
}

describe('universal collection ownership', () => {
  it('keeps same printed numbers unique across namespaced sets', () => {
    expect(cards[0].number).toBe(cards[1].number);
    expect(cards[0].id).not.toBe(cards[1].id);
  });

  it('uses a single boolean for owned and missing', () => {
    expect(cardStatus(cards[0].id, ownership)).toBe('owned');
    expect(cardStatus(cards[1].id, ownership)).toBe('missing');
    expect(cardStatus(cards[2].id, ownership)).toBe('missing');
    expect(completion(cards, ownership)).toEqual({ owned: 1, total: 3, percent: 33 });
  });

  it('counts unique required card definitions, never extra artwork entries', () => {
    const bonus = { ...cards[0], id: `${cards[0].id}:full-art`, countsTowardSetCompletion: false };
    expect(completion([...cards, bonus], ownership)).toEqual({ owned: 1, total: 3, percent: 33 });
  });

  it('exports only Missing required entries and lists Super Rare Holo independently', () => {
    const set = {
      id: 'set:srg-switch:nintendo-switch:tc-001:sample', seriesId: SRG_SERIES_ID, name: 'Sample Game',
      releaseNumber: '001', parentSetId: SRG_SET_ID, setKind: 'release' as const, tracked: true,
      cardStructure: { titleCard: true as const, numberedCards: ['1', '2', '3', '4', '5'], holoNumbers: ['5'] },
    };
    const cards: CardDefinition[] = ['Title', '1', '2', '3', '4', '5'].map((number) => ({
      id: `${set.id}:${number.toLowerCase()}`, setId: set.id, number,
      name: number === 'Title' ? 'Title Card' : `Card ${number}`, slot: number === 'Title' ? 'title' : 'numbered',
    }));
    const optional = { ...cards[1], id: `${cards[1].id}:full-art`, name: 'Optional art', countsTowardSetCompletion: false };
    const inventory: Ownership[] = [
      { cardId: cards[1].id, owned: true, updatedAt: 'test' },
      { cardId: cards[5].id, owned: true, updatedAt: 'test' },
    ];
    expect(buildMissingChecklist([...cards, optional], [...emptyVault().catalog.sets, set], inventory)).toBe(
      'Collect Everything! — Missing checklist\n\n## #001 - Sample Game\n[ ] Title Card\n[ ] Card #2\n[ ] Card #3\n[ ] Card #4\n[ ] Card #5 Holo\n',
    );
    inventory.find((item) => item.cardId === cards[5].id)!.variantOwnership = { [SRG_HOLO_VARIANT_ID]: true };
    expect(buildMissingChecklist([...cards, optional], [...emptyVault().catalog.sets, set], inventory)).not.toContain('Card #5 Holo');
  });

  it('supports bulk Owned/Missing updates without changing a separate variant value', () => {
    const holoCard = { ...cards[0], setId: SRG_SET_ID, number: '5', slot: 'numbered' as const };
    const current: Ownership[] = [{ cardId: holoCard.id, owned: false, ownedFinish: 'foil', variantOwnership: { [SRG_HOLO_VARIANT_ID]: true }, updatedAt: 'before' }];
    const marked = setOwnedForCards(current, [holoCard, cards[1]], true, 'marked');
    expect(marked.find((item) => item.cardId === holoCard.id)).toEqual({ cardId: holoCard.id, owned: true, ownedFinish: 'foil', variantOwnership: { [SRG_HOLO_VARIANT_ID]: true }, updatedAt: 'marked' });
    expect(marked.find((item) => item.cardId === cards[1].id)).toMatchObject({ owned: true, updatedAt: 'marked' });
    const cleared = setOwnedForCards(marked, [holoCard], false, 'cleared');
    expect(cleared.find((item) => item.cardId === holoCard.id)).toMatchObject({ owned: false, ownedFinish: 'foil', variantOwnership: { [SRG_HOLO_VARIANT_ID]: true } });
    expect(cleared.find((item) => item.cardId === cards[1].id)?.owned).toBe(true);
  });

  it('composes Owned or Missing with text, character, and sport filters', () => {
    const sports = [
      { ...cards[0], character: 'Mario', sport: 'Soccer' },
      { ...cards[1], character: 'Luigi', sport: 'Baseball' },
      { ...cards[2], character: 'Mario', sport: 'Tennis' },
    ];
    expect(filterCards(sports, ownership, 'owned', 'soc', { character: 'Mario', sport: 'Soccer' })).toEqual([sports[0]]);
    expect(filterCards(sports, ownership, 'missing', '', { character: 'Luigi', sport: 'Baseball' })).toEqual([sports[1]]);
    expect(filterCards(sports, ownership, 'missing', '', { character: 'Mario', sport: 'Soccer' })).toEqual([]);
    expect(filterCards(sports, ownership, 'all', 'mario')).toEqual([sports[0], sports[2]]);
  });

  it('decodes encoded ampersands in collectible labels, search, and missing checklists', () => {
    const encoded = { ...cards[0], name: 'Ovjang &amp; Mnejing' };
    const set: CardSet = { id: 'set:one', seriesId: 'series:one', name: 'Set &amp; Collection', tracked: true };
    expect(decodeHtmlAmpersands('&amp;amp;&#38;&#x26;')).toBe('&&&');
    expect(filterCards([encoded], [], 'all', 'Ovjang & Mnejing')).toEqual([encoded]);
    expect(buildMissingChecklist([encoded], [set], [])).toContain('## Set & Collection');
    expect(buildMissingChecklist([encoded], [set], [])).toContain('#01 — Ovjang & Mnejing');
  });

  it('keeps set visibility independent of saved ownership', () => {
    const catalog = emptyVault().catalog;
    const activeCard = { id: `${catalog.sets[0].id}:01`, setId: catalog.sets[0].id, number: '01', name: 'Active' };
    const hiddenCard = { id: `${catalog.sets[1].id}:01`, setId: catalog.sets[1].id, number: '01', name: 'Hidden' };
    catalog.cards.push(activeCard, hiddenCard);
    catalog.sets[1].tracked = false;
    expect(getTrackedCards(catalog)).toEqual([activeCard]);
    expect(catalog.cards).toHaveLength(2);
    expect(completion([activeCard], [{ cardId: activeCard.id, owned: true, updatedAt: '' }])).toEqual({ owned: 1, total: 1, percent: 100 });
  });

  it('sorts card codes numerically without mutating the catalog', () => {
    const unsorted = ['30-117R', '30-118H', '20-077L', '21-004L', '25-105L', '30-2C', '30-10C'].map((number) => ({ id: `set:memories:${number}`, setId: 'set:memories', number, name: number }));
    expect(sortCardsByNumber(unsorted).map((card) => card.number)).toEqual(['20-077L', '21-004L', '25-105L', '30-2C', '30-10C', '30-117R', '30-118H']);
    expect(unsorted.map((card) => card.number)).toEqual(['30-117R', '30-118H', '20-077L', '21-004L', '25-105L', '30-2C', '30-10C']);
  });
});

describe('Super Rare Games Holo ownership', () => {
  const vault = emptyVault();
  const releaseCards: CardDefinition[] = ['Title', '1', '2', '3', '4', '5'].map((number) => ({
    id: `${SRG_SET_ID}:game:${number.toLowerCase()}`, setId: SRG_SET_ID, number,
    name: number === 'Title' ? 'Title card' : `Card ${number}`,
    ...(number === 'Title' ? { slot: 'title' as const } : { slot: 'numbered' as const }), releaseName: 'Game',
  }));
  const card5 = releaseCards.find((card) => card.number === '5')!;

  it('identifies only numbered card 5 in the stable Super Rare shared set', () => {
    expect(isSrgHoloEligible(card5, vault.catalog.sets)).toBe(true);
    expect(releaseCards.filter((card) => isSrgHoloEligible(card, vault.catalog.sets))).toEqual([card5]);
    expect(isSrgHoloEligible({ ...card5, setId: 'set:other', id: 'set:other:5' }, vault.catalog.sets)).toBe(false);
    expect(isSrgHoloEligible({ ...card5, slot: 'title' }, vault.catalog.sets)).toBe(false);
    expect(SRG_SERIES_ID).toBe('series:srg-switch');
  });

  it.each([
    [false, false], [true, false], [false, true], [true, true],
  ])('keeps Owned=%s and Holo=%s independently stored', (owned, holo) => {
    const state: Ownership[] = [{ cardId: card5.id, owned, variantOwnership: { [SRG_HOLO_VARIANT_ID]: holo }, updatedAt: 'test' }];
    expect(cardStatus(card5.id, state)).toBe(owned ? 'owned' : 'missing');
    expect(isHoloOwned(card5.id, state)).toBe(holo);
  });

  it('calculates regular, holo-inclusive, and Holo-only progress independently', () => {
    const regular: Ownership[] = releaseCards.map((card) => ({ cardId: card.id, owned: true, updatedAt: '' }));
    const complete = superRareFullCompletion(releaseCards, regular, vault.catalog.sets);
    expect(complete).toMatchObject({ owned: 6, total: 7, percent: 86, holoOwned: 0, holoTotal: 1 });
    regular.find((item) => item.cardId === card5.id)!.variantOwnership = { [SRG_HOLO_VARIANT_ID]: true };
    expect(superRareFullCompletion(releaseCards, regular, vault.catalog.sets)).toMatchObject({ owned: 7, total: 7, percent: 100, holoOwned: 1, holoTotal: 1 });
    regular.find((item) => item.cardId === card5.id)!.owned = false;
    expect(superRareFullCompletion(releaseCards, regular, vault.catalog.sets)).toMatchObject({ owned: 6, total: 7, holoOwned: 1, holoTotal: 1 });
  });

  it('counts the Title Card in the six-card standard completion total', () => {
    const regular: Ownership[] = releaseCards.map((card) => ({ cardId: card.id, owned: true, updatedAt: '' }));
    expect(completion(releaseCards, regular)).toEqual({ owned: 6, total: 6, percent: 100 });
    const withoutTitle = regular.filter((record) => record.cardId !== releaseCards[0].id);
    expect(completion(releaseCards, withoutTitle)).toEqual({ owned: 5, total: 6, percent: 83 });
    expect(superRareFullCompletion(releaseCards, withoutTitle, vault.catalog.sets)).toMatchObject({ owned: 5, total: 7, holoOwned: 0, holoTotal: 1 });
  });

  it('validates SRG release source markers from Boolean ownership', () => {
    const review = reviewReleaseMarkers(releaseCards.map((card) => ({ ...card, releaseSourceCompletionIndicator: 'complete' as const })), releaseCards.slice(0, 5).map((card) => ({ cardId: card.id, owned: true, updatedAt: '' })));
    expect(review).toEqual([{ name: 'Game', indicator: 'complete', missingSlots: ['5'], mismatch: true }]);
  });

  it('filters Holo status on eligible card 5 while combining it with standard ownership', () => {
    const state: Ownership[] = [{ cardId: card5.id, owned: false, variantOwnership: { [SRG_HOLO_VARIANT_ID]: true }, updatedAt: 'test' }];
    expect(filterCards(releaseCards, state, 'missing', '', { holo: 'owned' }, vault.catalog.sets)).toEqual([card5]);
    expect(filterCards(releaseCards, state, 'owned', '', { holo: 'owned' }, vault.catalog.sets)).toEqual([]);
    expect(filterCards(releaseCards, state, 'all', '', { holo: 'missing' }, vault.catalog.sets)).toEqual([]);
  });
});

describe('schema v8 migration and backup', () => {
  it('converts legacy quantities without losing the source rows or acquisitions', () => {
    const old = legacyVault();
    const migrated = migrateVault(JSON.parse(JSON.stringify(old)));
    expect(migrated.schemaVersion).toBe(11);
    expect(migrated.catalog.ownership.find((item) => item.cardId === cards[0].id)).toMatchObject({ owned: true });
    expect(migrated.catalog.ownership.find((item) => item.cardId === cards[1].id)).toMatchObject({ owned: false });
    expect(migrated.catalog.ownership.find((item) => item.cardId === cards[2].id)).toMatchObject({ owned: false });
    expect(migrated.catalog.ownership.find((item) => item.cardId === `${SRG_SET_ID}:sample:5`)).toMatchObject({ owned: true });
    expect('acquisitions' in migrated.catalog).toBe(false);
    expect(migrated.ownershipMigrationBackups[0]).toMatchObject({
      sourceSchemaVersion: 7,
      ambiguousDuplicateOnlyCardIds: [cards[2].id],
      ownershipRecords: old.catalog.ownership,
      acquisitionRecords: old.catalog.acquisitions,
    });
    expect(migrated.catalog.ownership.every((item) => typeof item.owned === 'boolean')).toBe(true);
    expect(migrated.catalog.ownership.some((item) => 'personal' in item || 'duplicates' in item || 'incoming' in item)).toBe(false);
  });

  it('flags duplicate-only ownership even when older exports split a card across rows', () => {
    const old = legacyVault();
    old.catalog.ownership.push(
      { cardId: cards[2].id, personal: 0, duplicates: 0, incoming: 0, updatedAt: 'empty-row' },
    );
    const migrated = migrateVault(JSON.parse(JSON.stringify(old)));
    expect(migrated.catalog.ownership.find((item) => item.cardId === cards[2].id)?.owned).toBe(false);
    expect(migrated.ownershipMigrationBackups[0].ambiguousDuplicateOnlyCardIds).toContain(cards[2].id);
  });

  it('preserves explicit Holo values and reports contradictory legacy records without guessing from duplicates', () => {
    const old = legacyVault();
    const card5Id = `${SRG_SET_ID}:sample:5`;
    old.catalog.ownership.push(
      { cardId: card5Id, variantId: `${card5Id}:holo`, personal: 0, duplicates: 0, incoming: 0, updatedAt: 'holo-explicit-false' },
      { cardId: card5Id, holo: true, personal: 0, duplicates: 0, incoming: 0, updatedAt: 'holo-explicit-true' },
    );
    const migrated = migrateVault(JSON.parse(JSON.stringify(old)));
    expect(isHoloOwned(card5Id, migrated.catalog.ownership)).toBe(true);
    expect(migrated.ownershipMigrationBackups[0].conflictingHoloCardIds).toEqual([card5Id]);
    const regular = migrated.catalog.ownership.find((item) => item.cardId === card5Id)!;
    expect(regular.owned).toBe(true);
    expect(regular.variantOwnership?.[SRG_HOLO_VARIANT_ID]).toBe(true);
  });

  it('is repeatable and does not reset a later ownership edit', () => {
    const migrated = migrateVault(legacyVault());
    const edited = { ...migrated, catalog: { ...migrated.catalog, ownership: migrated.catalog.ownership.map((item) => item.cardId === cards[0].id ? { ...item, owned: false } : item) } };
    const reloaded = migrateVault(JSON.parse(JSON.stringify(edited)));
    expect(reloaded.catalog.ownership.find((item) => item.cardId === cards[0].id)?.owned).toBe(false);
    expect(reloaded.ownershipMigrationBackups).toHaveLength(1);
  });

  it('round trips a current backup and rejects obsolete fields in a v8 catalog', () => {
    const current = emptyVault();
    const serialized = JSON.parse(JSON.stringify(current));
    expect(migrateVault(serialized)).toEqual(current);
    const malformed = { ...serialized, catalog: { ...serialized.catalog, acquisitions: [] } };
    expect(() => migrateVault(malformed)).toThrow('invalid');
    expect(validateCatalog({ ...current.catalog, acquisitions: [] } as never)).toContain('Catalog must not contain retired acquisition records.');
  });

  it('migrates schema v10 to v11 without changing any existing ownership or Holo state', () => {
    const current = migrateVault(legacyVault());
    const originalOwnership = JSON.parse(JSON.stringify(current.catalog.ownership)) as Ownership[];
    const old = { ...current, schemaVersion: 10 };
    const migrated = migrateVault(JSON.parse(JSON.stringify(old)));
    expect(migrated.schemaVersion).toBe(11);
    expect(migrated.catalog.ownership).toEqual(originalOwnership);
    expect(migrated.ownershipMigrationBackups).toEqual(current.ownershipMigrationBackups);
  });

  it('upgrades older category/visibility defaults and keeps the empty SNL collection', () => {
    const old = emptyVault() as unknown as { schemaVersion: number; updatedAt: string; catalog: Record<string, any> };
    old.schemaVersion = 2;
    old.catalog.series = old.catalog.series.filter((series: { id: string }) => series.id !== 'series:media:snl-dvds').map(({ category: _category, ...series }: { category?: string; id: string }) => series);
    old.catalog.sets = old.catalog.sets.filter((set: { id: string }) => set.id !== 'set:media:snl-dvds:collection').map(({ tracked: _tracked, ...set }: { tracked?: boolean; id: string }) => set);
    const migrated = migrateVault(JSON.parse(JSON.stringify(old)));
    expect(migrated.schemaVersion).toBe(11);
    expect(migrated.catalog.series.find((series) => series.id === 'series:media:snl-dvds')).toMatchObject({ category: 'media' });
    expect(migrated.catalog.sets.find((set) => set.id === 'set:media:snl-dvds:collection')).toMatchObject({ tracked: true });
  });

  it('moves legacy Full Art ownership to the optional Full Art entry and excludes it from progress', () => {
    const old = emptyVault() as unknown as { schemaVersion: number; updatedAt: string; catalog: Record<string, any> };
    old.schemaVersion = 5;
    const setId = 'set:final-fantasy-tcg:memories-of-life';
    old.catalog.publishers.push({ id: 'publisher:square-enix', name: 'Square Enix' });
    old.catalog.franchises.push({ id: 'franchise:final-fantasy', publisherId: 'publisher:square-enix', name: 'Final Fantasy' });
    old.catalog.series.push({ id: 'series:final-fantasy-tcg', franchiseId: 'franchise:final-fantasy', name: 'Final Fantasy TCG', category: 'cards' });
    old.catalog.sets.push({ id: setId, seriesId: 'series:final-fantasy-tcg', name: 'Memories of Life', tracked: true });
    const cardId = `${setId}:7-001C`;
    const fullArtId = `${cardId}:fftcg:full-art`;
    old.catalog.cards.push({ id: cardId, setId, number: '7-001C', name: 'Example Hero' });
    old.catalog.variants.push({ id: fullArtId, cardId, name: 'Full Art', treatment: 'full-art', imageUrls: [] });
    old.catalog.ownership.push({ cardId, variantId: fullArtId, personal: 1, duplicates: 2, incoming: 3, updatedAt: 'full-art' });
    const migrated = migrateVault(JSON.parse(JSON.stringify(old)));
    const bonusId = `${cardId}:full-art`;
    const bonus = migrated.catalog.cards.find((card) => card.id === bonusId)!;
    expect(bonus).toMatchObject({ countsTowardSetCompletion: false, relatedCardId: cardId, bonusLabel: 'Full Art' });
    expect(migrated.catalog.ownership.find((item) => item.cardId === bonusId)).toMatchObject({ owned: true });
    expect(completion([bonus], migrated.catalog.ownership)).toEqual({ owned: 0, total: 0, percent: 0 });
  });
});

describe('ownership CSV validation and safe sync conflicts', () => {
  const testCards = [...cards, { id: `${SRG_SET_ID}:x:5`, setId: SRG_SET_ID, number: '5', name: 'Holo slot', slot: 'numbered' as const }];

  it('exports and imports canonical Owned, finish, and Holo values', () => {
    const parsed = parseCsv(`card_id,set_id,card_number,name,owned,owned_finish,holo\n${cards[0].id},set:one,01,Kakashi,true,foil,\n${testCards[3].id},${SRG_SET_ID},5,Holo slot,false,,true`);
    expect(parsed.errors).toEqual([]);
    const checked = validateInventoryRows(parsed.rows, testCards);
    expect(checked.errors).toEqual([]);
    expect(checked.updates).toEqual([
      expect.objectContaining({ cardId: cards[0].id, owned: true, ownedFinish: 'foil' }),
      expect.objectContaining({ cardId: testCards[3].id, owned: false, variantOwnership: { [SRG_HOLO_VARIANT_ID]: true } }),
    ]);
  });

  it('rejects unknown owned finish values instead of silently normalizing them', () => {
    expect(validateInventoryRows([{ card_id: cards[0].id, owned: 'true', owned_finish: 'etched' }], cards).errors)
      .toContain('Row 2 has an invalid owned finish; use normal or foil.');
  });

  it('accepts legacy quantity exports, maps only Personal to Owned, and reports duplicate-only ambiguity', () => {
    const parsed = parseCsv(`card_id,variant_id,personal,duplicates,incoming\n${cards[0].id},normal,2,4,1\n${cards[2].id},,0,3,0\n${cards[1].id},,0,0,5`);
    expect(parsed.errors).toEqual([]);
    const checked = validateInventoryRows(parsed.rows, cards);
    expect(checked.errors).toEqual([]);
    expect(checked.updates.find((item) => item.cardId === cards[0].id)?.owned).toBe(true);
    expect(checked.updates.find((item) => item.cardId === cards[1].id)?.owned).toBe(false);
    expect(checked.updates.find((item) => item.cardId === cards[2].id)?.owned).toBe(false);
    expect(checked.ambiguousDuplicateOnlyCardIds).toEqual([cards[2].id]);
    expect(checked.legacyRecords).toHaveLength(3);
  });

  it('rejects Holo values on unrelated collectibles and malformed card IDs', () => {
    expect(validateInventoryRows([{ card_id: cards[0].id, owned: 'true', holo: 'true' }], cards).errors).toContain('Row 2 includes Holo ownership for an item that is not Super Rare Games card #5.');
    expect(validateInventoryRows([{ card_id: 'unknown', owned: 'maybe' }], cards).errors).toContain('Row 2 references unknown card ID unknown.');
  });

  it('detects a changed same-ID ownership record for review before sync overwrites', () => {
    const local = emptyVault(); const remote = emptyVault();
    const cardId = 'set:kayou-naruto-nrea02:01';
    local.catalog.ownership.push({ cardId, owned: true, updatedAt: 'device' });
    remote.catalog.ownership.push({ cardId, owned: false, updatedAt: 'private' });
    expect(findConflicts(local, remote)).toContain(`Ownership for ${cardId} differs between local and remote data.`);
  });

  it('validates current ownership references and forbids retired active fields', () => {
    const catalog = emptyVault().catalog;
    catalog.cards.push({ id: 'set:kayou-naruto-nrea02:01', setId: 'set:kayou-naruto-nrea02', number: '01', name: 'Test' });
    catalog.ownership.push({ cardId: 'set:kayou-naruto-nrea02:01', owned: true, updatedAt: '' });
    expect(validateCatalog(catalog)).toEqual([]);
    expect(validateCatalog({ ...catalog, ownership: [{ cardId: 'set:kayou-naruto-nrea02:01', owned: true, personal: 1, updatedAt: '' }] } as never)).toContain('Ownership for set:kayou-naruto-nrea02:01 contains retired quantity or version fields.');
  });

  it('combines view-independent status filtering with search', () => {
    const filters = ['gallery', 'list', 'checklist'] as const;
    for (const _view of filters) {
      expect(filterCards(cards, ownership, 'owned', 'kak')).toEqual([cards[0]]);
      expect(filterCards(cards, ownership, 'missing', 'nar')).toEqual([cards[1]]);
    }
  });

  it('does not infer Holo from regular ownership or multiple older copies', () => {
    const migrated = migrateVault(legacyVault());
    const card5Id = `${SRG_SET_ID}:sample:5`;
    expect(migrated.catalog.ownership.find((item) => item.cardId === card5Id)?.owned).toBe(true);
    expect(isHoloOwned(card5Id, migrated.catalog.ownership)).toBe(false);
  });

  it('does not allow duplicate item ownership records', () => {
    const catalog = emptyVault().catalog;
    catalog.cards.push({ id: 'x', setId: catalog.sets[0].id, number: 'x', name: 'x' });
    expect(validateCatalog({ ...catalog, ownership: [{ cardId: 'x', owned: true, updatedAt: '' }, { cardId: 'x', owned: false, updatedAt: '' }] })).toContain('A collectible may have only one ownership record.');
  });
});

describe('legacy Super Rare collection migration', () => {
  it('consolidates release sets and recalculates workbook markers from Boolean ownership', () => {
    const old = emptyVault() as unknown as { schemaVersion: number; updatedAt: string; catalog: Record<string, any> };
    old.schemaVersion = 4;
    old.catalog.sets = old.catalog.sets.filter((set: { id: string }) => set.id !== SRG_SET_ID);
    const releaseId = 'set:srg-switch:game-one';
    old.catalog.sets.push({ id: releaseId, seriesId: SRG_SERIES_ID, name: 'Game One', tracked: true, expectedCardCount: 6, sourceCompletionIndicator: 'complete', sourceRow: 3 });
    const releaseCards: CardDefinition[] = ['Title', '1', '2', '3', '4', '5'].map((number) => ({
      id: `${releaseId}:${number.toLowerCase()}`, setId: releaseId, number, name: number,
      ...(number === 'Title' ? { slot: 'title' as const } : { slot: 'numbered' as const }),
    }));
    old.catalog.cards.push(...releaseCards);
    old.catalog.ownership.push({ cardId: releaseCards[0].id, personal: 1, duplicates: 3, incoming: 0, updatedAt: 'legacy' });
    const migrated = migrateVault(JSON.parse(JSON.stringify(old)));
    expect(migrated.catalog.cards.filter((card) => releaseCards.some((old) => old.id === card.id)).every((card) => card.setId !== SRG_SET_ID)).toBe(true);
    expect(migrated.catalog.sets).toContainEqual(expect.objectContaining({ id: SRG_SET_ID, setKind: 'platform' }));
    const releaseSet = migrated.catalog.sets.find((set) => set.name === 'Game One' && set.parentSetId === SRG_SET_ID)!;
    const migratedReleaseCards = migrated.catalog.cards.filter((card) => card.setId === releaseSet.id);
    expect(releaseSet.expectedCardCount).toBe(6);
    expect(reviewReleaseMarkers(migratedReleaseCards, migrated.catalog.ownership)).toMatchObject([{ indicator: 'complete', missingSlots: ['1', '2', '3', '4', '5'], mismatch: true }]);
  });
});

describe('variant artwork does not create separate ownership', () => {
  it('keeps image variants on one card record', () => {
    const normal: CardVariant = { id: `${cards[0].id}:normal`, cardId: cards[0].id, name: 'Normal', treatment: 'normal', imageUrls: [] };
    const foil: CardVariant = { id: `${cards[0].id}:foil`, cardId: cards[0].id, name: 'Foil', treatment: 'foil', imageUrls: [] };
    const catalog = emptyVault().catalog;
    catalog.sets.push({ id: 'set:one', seriesId: 'series:kayou-naruto', name: 'one', tracked: true }, { id: 'set:two', seriesId: 'series:kayou-naruto', name: 'two', tracked: true });
    catalog.cards = cards;
    catalog.variants = [normal, foil];
    catalog.ownership = [{ cardId: cards[0].id, owned: true, updatedAt: 'test' }];
    expect(validateCatalog(catalog)).toEqual([]);
    expect(completion(cards, catalog.ownership)).toEqual({ owned: 1, total: 3, percent: 33 });
  });
});
