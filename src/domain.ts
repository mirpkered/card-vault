export type Catalog = {
  publishers: Publisher[];
  franchises: Franchise[];
  series: Series[];
  sets: CardSet[];
  cards: CardDefinition[];
  variants: CardVariant[];
  ownership: Ownership[];
  acquisitions: Acquisition[];
};
export type Publisher = { id: string; name: string };
export type Franchise = { id: string; publisherId: string; name: string };
export type CollectionCategory = 'cards' | 'media' | 'misc';
export type Series = { id: string; franchiseId?: string; name: string; category?: CollectionCategory; releaseYear?: number; platform?: string; collectionType?: string };
export type SourceCompletionIndicator = 'complete' | 'incomplete' | 'unmarked';
export type CardSet = { id: string; seriesId: string; name: string; releaseNumber?: string; expectedCardCount?: number; rarityScheme?: string[]; tracked: boolean; archived?: boolean; sourceCompletionIndicator?: SourceCompletionIndicator; sourceRow?: number };
export type CardDefinition = { id: string; setId: string; number: string; name: string; category?: string; character?: string; sport?: string; rarity?: string; slot?: 'title' | 'numbered'; sourceNote?: string; releaseName?: string; releaseNumber?: string; releaseSourceCompletionIndicator?: SourceCompletionIndicator; releaseSourceRow?: number; countsTowardSetCompletion?: boolean; relatedCardId?: string; bonusLabel?: string };
export type CardVariant = {
  id: string;
  cardId: string;
  name: string;
  imageUrls: ImageSource[];
  treatment?: 'normal' | 'foil' | 'full-art' | 'special';
  imageNote?: string;
};
export type ImageSource = { url: string; source: 'verified-remote' | 'user-provided'; verifiedAt?: string };
export type Ownership = { cardId: string; variantId?: string; personal: number; duplicates: number; duplicatesKnown?: boolean; incoming: number; updatedAt: string };
export type Acquisition = { id: string; cardId: string; quantity: number; status: 'incoming' | 'received'; acquiredAt?: string; note?: string };
export type VaultData = { schemaVersion: number; updatedAt: string; catalog: Catalog };

export const CURRENT_SCHEMA_VERSION = 7;
export const SRG_SERIES_ID = 'series:srg-switch';
export const SRG_SET_ID = 'set:srg-switch:nintendo-switch-releases';
export const emptyCatalog = (): Catalog => ({ publishers: [], franchises: [], series: [], sets: [], cards: [], variants: [], ownership: [], acquisitions: [] });
export function starterCatalog(): Catalog {
  return {
    publishers: [{ id: 'publisher:kayou', name: 'Kayou' }, { id: 'publisher:super-rare-games', name: 'Super Rare Games' }],
    franchises: [{ id: 'franchise:naruto', publisherId: 'publisher:kayou', name: 'Naruto' }, { id: 'franchise:nintendo-switch-release-cards', publisherId: 'publisher:super-rare-games', name: 'Nintendo Switch release cards' }],
    series: [
      { id: 'series:kayou-naruto', franchiseId: 'franchise:naruto', name: 'Kayou Naruto', category: 'cards' },
      { id: SRG_SERIES_ID, franchiseId: 'franchise:nintendo-switch-release-cards', name: 'Super Rare Games', category: 'cards' },
      { id: 'series:media:snl-dvds', name: 'SNL DVDs', category: 'media' },
    ],
    sets: [
      { id: 'set:kayou-naruto-nrea02', seriesId: 'series:kayou-naruto', name: 'NREA02', tracked: true },
      { id: 'set:kayou-naruto-nrea03', seriesId: 'series:kayou-naruto', name: 'NREA03', tracked: true },
      { id: SRG_SET_ID, seriesId: SRG_SERIES_ID, name: 'Nintendo Switch releases', tracked: true },
      { id: 'set:media:snl-dvds:collection', seriesId: 'series:media:snl-dvds', name: 'DVD collection', tracked: true },
    ], cards: [], variants: [], ownership: [], acquisitions: [],
  };
}
export const emptyVault = (): VaultData => ({ schemaVersion: CURRENT_SCHEMA_VERSION, updatedAt: new Date().toISOString(), catalog: starterCatalog() });

function ensureSnlDvdCollection(catalog: Catalog): Catalog {
  const seriesId = 'series:media:snl-dvds';
  const setId = 'set:media:snl-dvds:collection';
  const series = catalog.series.some((item) => item.id === seriesId)
    ? catalog.series
    : [...catalog.series, { id: seriesId, name: 'SNL DVDs', category: 'media' as const }];
  const sets = catalog.sets.some((item) => item.id === setId)
    ? catalog.sets
    : [...catalog.sets, { id: setId, seriesId, name: 'DVD collection', tracked: true }];
  return { ...catalog, series, sets };
}

function consolidateSrgReleases(catalog: Catalog): Catalog {
  if (!catalog.series.some((series) => series.id === SRG_SERIES_ID)) return catalog;
  const sourceSets = catalog.sets.filter((set) => set.seriesId === SRG_SERIES_ID);
  const oldSetsById = new Map(sourceSets.map((set) => [set.id, set]));
  const priorAggregate = sourceSets.find((set) => set.id === SRG_SET_ID);
  const legacyReleaseSets = sourceSets.filter((set) => set.id !== SRG_SET_ID);
  const tracked = priorAggregate?.tracked === true || legacyReleaseSets.some((set) => set.tracked) || (!priorAggregate && sourceSets.length === 0);

  const sets = catalog.sets.map((set) => {
    if (set.seriesId !== SRG_SERIES_ID || set.id === SRG_SET_ID) return set;
    const archived = { ...set, tracked: false, archived: true } as CardSet;
    delete archived.expectedCardCount;
    return archived;
  });
  const aggregate: CardSet = { ...(priorAggregate ?? {} as CardSet), id: SRG_SET_ID, seriesId: SRG_SERIES_ID, name: 'Nintendo Switch releases', tracked };
  delete aggregate.expectedCardCount;
  delete aggregate.archived;
  const aggregateExists = sets.some((set) => set.id === SRG_SET_ID);
  const nextSets = aggregateExists ? sets.map((set) => set.id === SRG_SET_ID ? aggregate : set) : [...sets, aggregate];
  const cards = catalog.cards.map((card) => {
    const previousSet = oldSetsById.get(card.setId);
    if (!previousSet || card.setId === SRG_SET_ID) return card;
    return {
      ...card,
      setId: SRG_SET_ID,
      releaseName: card.releaseName ?? previousSet.name,
      ...(card.releaseNumber ?? previousSet.releaseNumber ? { releaseNumber: card.releaseNumber ?? previousSet.releaseNumber } : {}),
      ...(card.releaseSourceCompletionIndicator ?? previousSet.sourceCompletionIndicator ? { releaseSourceCompletionIndicator: card.releaseSourceCompletionIndicator ?? previousSet.sourceCompletionIndicator } : {}),
      ...(card.releaseSourceRow ?? previousSet.sourceRow ? { releaseSourceRow: card.releaseSourceRow ?? previousSet.sourceRow } : {}),
    };
  });
  return { ...catalog, sets: nextSets, cards };
}

export type ReleaseMarkerReview = {
  name: string;
  indicator: SourceCompletionIndicator;
  sourceRow?: number;
  missingSlots: string[];
  mismatch: boolean;
};

export function reviewReleaseMarkers(cards: CardDefinition[], inventory: Ownership[]): ReleaseMarkerReview[] {
  const releases = new Map<string, CardDefinition[]>();
  for (const card of cards) {
    if (!card.releaseName) continue;
    releases.set(card.releaseName, [...(releases.get(card.releaseName) ?? []), card]);
  }
  return [...releases.entries()].map(([name, releaseCards]) => {
    const indicator = releaseCards.find((card) => card.releaseSourceCompletionIndicator)?.releaseSourceCompletionIndicator ?? 'unmarked';
    const sourceRow = releaseCards.find((card) => card.releaseSourceRow !== undefined)?.releaseSourceRow;
    const missingSlots = releaseCards.filter((card) => !inventory.some((item) => item.cardId === card.id && item.personal + item.duplicates > 0)).map((card) => card.number);
    return { name, indicator, sourceRow, missingSlots, mismatch: indicator === 'complete' ? missingSlots.length > 0 : indicator === 'incomplete' ? missingSlots.length === 0 : false };
  }).sort((left, right) => (left.sourceRow ?? Number.MAX_SAFE_INTEGER) - (right.sourceRow ?? Number.MAX_SAFE_INTEGER) || left.name.localeCompare(right.name));
}

export function fullArtBonusCardId(cardId: string) { return `${cardId}:full-art`; }

export function fullArtBonusCard(card: CardDefinition, label = 'Full Art'): CardDefinition {
  return { ...card, id: fullArtBonusCardId(card.id), countsTowardSetCompletion: false, relatedCardId: card.id, bonusLabel: label };
}

function separateFinalFantasyFullArtEntries(catalog: Catalog): Catalog {
  const finalFantasySetIds = new Set(catalog.sets.filter((set) => set.seriesId === 'series:final-fantasy-tcg').map((set) => set.id));
  if (!finalFantasySetIds.size) return catalog;
  const cards = [...catalog.cards];
  const cardsById = new Map(cards.map((card) => [card.id, card]));
  const fullArtVariantIds = new Set<string>();
  const variants = catalog.variants.map((variant) => {
    if (variant.treatment !== 'full-art') return variant;
    const baseCard = cardsById.get(variant.cardId);
    if (!baseCard || !finalFantasySetIds.has(baseCard.setId)) return variant;
    const bonusCard = fullArtBonusCard(baseCard, variant.name || 'Full Art');
    const existing = cardsById.get(bonusCard.id);
    if (existing && (existing.relatedCardId !== baseCard.id || existing.countsTowardSetCompletion !== false)) {
      throw new Error(`Full Art migration conflict: ${bonusCard.id} is already used by another card.`);
    }
    if (!existing) { cards.push(bonusCard); cardsById.set(bonusCard.id, bonusCard); }
    fullArtVariantIds.add(variant.id);
    return { ...variant, cardId: bonusCard.id };
  });
  if (!fullArtVariantIds.size) return catalog;
  const ownership = catalog.ownership.map((item) => item.variantId && fullArtVariantIds.has(item.variantId)
    ? { ...item, cardId: fullArtBonusCardId(item.cardId) }
    : item);
  return { ...catalog, cards, variants, ownership };
}

function isCollectionCategory(value: unknown): value is CollectionCategory {
  return value === 'cards' || value === 'media' || value === 'misc';
}

export function validateCatalog(catalog: Catalog): string[] {
  const errors: string[] = [];
  const collections: [string, { id: string }[]][] = Object.entries(catalog).filter(([name]) => name !== 'ownership') as [string, { id: string }[]][];
  const idsByCollection = new Map<string, Set<string>>();
  const cardsById = new Map<string, CardDefinition>();
  const variantById = new Map<string, CardVariant>();
  for (const [name, records] of collections) {
    if (!Array.isArray(records)) { errors.push(`${name} must be an array.`); continue; }
    const ids = name === 'cards' || name === 'variants' ? undefined : new Set<string>();
    if (ids) idsByCollection.set(name, ids);
    for (const record of records) {
      if (!record.id) errors.push(`${name} contains a record without an ID.`);
      else if (name === 'cards') {
        if (cardsById.has(record.id)) errors.push(`${name} contains duplicate ID “${record.id}”.`);
        else cardsById.set(record.id, record as CardDefinition);
      } else if (name === 'variants') {
        if (variantById.has(record.id)) errors.push(`${name} contains duplicate ID “${record.id}”.`);
        else variantById.set(record.id, record as CardVariant);
      } else if (ids?.has(record.id)) errors.push(`${name} contains duplicate ID “${record.id}”.`);
      else ids?.add(record.id);
    }
  }
  const has = (key: keyof Catalog, id: string) => key === 'cards' ? cardsById.has(id) : key === 'variants' ? variantById.has(id) : idsByCollection.get(key)?.has(id) ?? false;
  const requiredCardsBySet = new Map<string, number>();
  for (const card of catalog.cards) if (card.countsTowardSetCompletion !== false) requiredCardsBySet.set(card.setId, (requiredCardsBySet.get(card.setId) ?? 0) + 1);
  for (const item of catalog.franchises) if (!has('publishers', item.publisherId)) errors.push(`Franchise ${item.id} references missing publisher ${item.publisherId}.`);
  for (const item of catalog.series) {
    if (item.franchiseId && !has('franchises', item.franchiseId)) errors.push(`Series ${item.id} references missing franchise ${item.franchiseId}.`);
    if (!isCollectionCategory(item.category)) errors.push(`Series ${item.id} must use Cards, Media, or Misc as its category.`);
    if (item.releaseYear !== undefined && (!Number.isInteger(item.releaseYear) || item.releaseYear < 1900 || item.releaseYear > 2200)) errors.push(`Series ${item.id} has an invalid release year.`);
    if (item.platform !== undefined && (typeof item.platform !== 'string' || !item.platform.trim())) errors.push(`Series ${item.id} has an invalid platform.`);
    if (item.collectionType !== undefined && (typeof item.collectionType !== 'string' || !item.collectionType.trim())) errors.push(`Series ${item.id} has an invalid collection type.`);
  }
  for (const item of catalog.sets) if (!has('series', item.seriesId)) errors.push(`Set ${item.id} references missing series ${item.seriesId}.`);
  for (const item of catalog.sets) if (typeof item.tracked !== 'boolean') errors.push(`Set ${item.id} must record whether it is tracked.`);
  for (const item of catalog.sets) if (item.archived !== undefined && typeof item.archived !== 'boolean') errors.push(`Set ${item.id} has an invalid archive state.`);
  for (const item of catalog.sets) if (item.expectedCardCount !== undefined && (requiredCardsBySet.get(item.id) ?? 0) !== item.expectedCardCount) errors.push(`Set ${item.id} must define exactly ${item.expectedCardCount} required cards.`);
  for (const item of catalog.cards) if (!has('sets', item.setId)) errors.push(`Card ${item.id} references missing set ${item.setId}.`);
  for (const item of catalog.cards) {
    if (item.character !== undefined && (typeof item.character !== 'string' || !item.character.trim())) errors.push(`Card ${item.id} has an invalid character.`);
    if (item.sport !== undefined && (typeof item.sport !== 'string' || !item.sport.trim())) errors.push(`Card ${item.id} has an invalid sport.`);
    if (item.releaseName !== undefined && typeof item.releaseName !== 'string') errors.push(`Card ${item.id} has an invalid release name.`);
    if (item.releaseSourceCompletionIndicator !== undefined && !['complete', 'incomplete', 'unmarked'].includes(item.releaseSourceCompletionIndicator)) errors.push(`Card ${item.id} has an invalid release completion marker.`);
    if (item.releaseSourceRow !== undefined && (!Number.isInteger(item.releaseSourceRow) || item.releaseSourceRow < 1)) errors.push(`Card ${item.id} has an invalid release source row.`);
    if (item.countsTowardSetCompletion !== undefined && typeof item.countsTowardSetCompletion !== 'boolean') errors.push(`Card ${item.id} has an invalid completion setting.`);
    if (item.relatedCardId !== undefined && !has('cards', item.relatedCardId)) errors.push(`Card ${item.id} references missing related card ${item.relatedCardId}.`);
    if (item.relatedCardId && cardsById.get(item.relatedCardId)?.setId !== item.setId) errors.push(`Card ${item.id} and its related card must be in the same set.`);
    if (item.countsTowardSetCompletion === false && !item.bonusLabel?.trim()) errors.push(`Bonus card ${item.id} must have a label.`);
    if (item.bonusLabel !== undefined && (typeof item.bonusLabel !== 'string' || !item.bonusLabel.trim())) errors.push(`Card ${item.id} has an invalid bonus label.`);
  }
  for (const item of catalog.variants) {
    if (!has('cards', item.cardId)) errors.push(`Variant ${item.id} references missing card ${item.cardId}.`);
    if (item.treatment !== undefined && !['normal', 'foil', 'full-art', 'special'].includes(item.treatment)) errors.push(`Variant ${item.id} has an unsupported treatment.`);
    if (!Array.isArray(item.imageUrls)) errors.push(`Variant ${item.id} must contain an image list.`);
    if (item.imageNote !== undefined && typeof item.imageNote !== 'string') errors.push(`Variant ${item.id} has an invalid image note.`);
  }
  for (const item of catalog.ownership) {
    if (!has('cards', item.cardId)) errors.push(`Ownership references missing card ${item.cardId}.`);
    if (item.variantId && variantById.get(item.variantId)?.cardId !== item.cardId) errors.push(`Ownership for ${item.cardId} references a missing or mismatched card version ${item.variantId}.`);
    if (!Number.isInteger(item.personal) || item.personal < 0 || !Number.isInteger(item.duplicates) || item.duplicates < 0 || !Number.isInteger(item.incoming) || item.incoming < 0) errors.push(`Ownership for ${item.cardId} must use non-negative whole quantities.`);
    if (item.duplicatesKnown !== undefined && typeof item.duplicatesKnown !== 'boolean') errors.push(`Ownership for ${item.cardId} must mark duplicate quantity knowledge as true or false.`);
  }
  const ownershipKeys = catalog.ownership.map((item) => JSON.stringify([item.cardId, item.variantId ?? null]));
  if (new Set(ownershipKeys).size !== catalog.ownership.length) errors.push('A card version may have only one ownership record.');
  for (const item of catalog.acquisitions) {
    if (!has('cards', item.cardId)) errors.push(`Acquisition ${item.id} references missing card ${item.cardId}.`);
    if (!Number.isInteger(item.quantity) || item.quantity < 1) errors.push(`Acquisition ${item.id} must have a positive whole quantity.`);
  }
  if (cardsById.size !== catalog.cards.length) errors.push('Card definition IDs must be unique across all sets.');
  return errors;
}

export function validateVault(value: unknown): value is VaultData {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as VaultData;
  return candidate.schemaVersion === CURRENT_SCHEMA_VERSION && !!candidate.catalog && validateCatalog(candidate.catalog).length === 0;
}

export function migrateVault(value: unknown): VaultData {
  if (!value || typeof value !== 'object') throw new Error('Backup must be a JSON object.');
  const source = value as Partial<VaultData>;
  if (source.schemaVersion === CURRENT_SCHEMA_VERSION && source.catalog && validateCatalog(source.catalog).length === 0) return source as VaultData;
  if (source.schemaVersion === 5 && source.catalog) {
    const catalog = separateFinalFantasyFullArtEntries(ensureSnlDvdCollection(source.catalog));
    const migrated = { ...source, catalog, schemaVersion: CURRENT_SCHEMA_VERSION, updatedAt: source.updatedAt ?? new Date().toISOString() } as VaultData;
    const errors = validateCatalog(migrated.catalog);
    if (errors.length) throw new Error(`Migration failed: ${errors.join(' ')}`);
    return migrated;
  }
  if (source.schemaVersion === 6 && source.catalog) {
    const migrated = { ...source, schemaVersion: CURRENT_SCHEMA_VERSION, updatedAt: source.updatedAt ?? new Date().toISOString() } as VaultData;
    const errors = validateCatalog(migrated.catalog);
    if (errors.length) throw new Error(`Migration failed: ${errors.join(' ')}`);
    return migrated;
  }
  if (source.schemaVersion === 4 && source.catalog) {
    const catalog = separateFinalFantasyFullArtEntries(ensureSnlDvdCollection(consolidateSrgReleases(source.catalog)));
    const migrated = { ...source, catalog, schemaVersion: CURRENT_SCHEMA_VERSION, updatedAt: source.updatedAt ?? new Date().toISOString() } as VaultData;
    const errors = validateCatalog(migrated.catalog);
    if (errors.length) throw new Error(`Migration failed: ${errors.join(' ')}`);
    return migrated;
  }
  if ((source.schemaVersion === 0 || source.schemaVersion === 1 || source.schemaVersion === 2 || source.schemaVersion === 3) && source.catalog) {
    const previous = source.catalog as Omit<Catalog, 'ownership'> & { ownership?: (Partial<Ownership> & { cardId: string; owned?: number })[]; series: Series[] };
    const migratedCatalog = { ...previous, sets: previous.sets.map((item) => ({ ...item, tracked: typeof item.tracked === 'boolean' ? item.tracked : true })), series: previous.series.map((item) => ({ ...item, category: isCollectionCategory(item.category) ? item.category : 'cards' as const })), ownership: (previous.ownership ?? []).map((item) => ({
      cardId: item.cardId, variantId: item.variantId, personal: item.personal ?? item.owned ?? 0,
      duplicates: item.duplicates ?? 0, ...(item.duplicatesKnown === undefined ? {} : { duplicatesKnown: item.duplicatesKnown }),
      incoming: item.incoming ?? 0, updatedAt: item.updatedAt ?? new Date().toISOString(),
    })) } as Catalog;
    const catalog = separateFinalFantasyFullArtEntries(ensureSnlDvdCollection(consolidateSrgReleases(migratedCatalog)));
    const migrated = { ...source, catalog, schemaVersion: CURRENT_SCHEMA_VERSION, updatedAt: source.updatedAt ?? new Date().toISOString() } as VaultData;
    const errors = validateCatalog(migrated.catalog);
    if (errors.length) throw new Error(`Migration failed: ${errors.join(' ')}`);
    return migrated;
  }
  throw new Error(`Unsupported or invalid backup schema version: ${String(source.schemaVersion)}.`);
}

export type CardStatus = 'owned' | 'missing' | 'duplicate';
export function cardStatus(cardId: string, inventory: Ownership[]): CardStatus {
  const records = inventory.filter((item) => item.cardId === cardId);
  const hasDuplicateVersion = records.some((item) => item.duplicates > 0 || item.personal + item.duplicates > 1);
  const personal = records.reduce((sum, item) => sum + item.personal, 0);
  const duplicates = records.reduce((sum, item) => sum + item.duplicates, 0);
  const total = personal + duplicates;
  if (hasDuplicateVersion) return 'duplicate';
  if (total > 0) return 'owned';
  return 'missing';
}
export function completion(cards: CardDefinition[], inventory: Ownership[]) {
  const owned = new Set(inventory.filter((item) => item.personal + item.duplicates > 0).map((item) => item.cardId));
  const requiredCards = cards.filter((card) => card.countsTowardSetCompletion !== false);
  const ownedCount = requiredCards.filter((card) => owned.has(card.id)).length;
  return { owned: ownedCount, total: requiredCards.length, percent: requiredCards.length ? Math.round(ownedCount / requiredCards.length * 100) : 0 };
}
export function getTrackedCards(catalog: Pick<Catalog, 'sets' | 'cards'>): CardDefinition[] {
  const trackedSetIds = new Set(catalog.sets.filter((set) => set.tracked && !set.archived).map((set) => set.id));
  return catalog.cards.filter((card) => trackedSetIds.has(card.setId));
}
const cardNumberCollator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
export function sortCardsByNumber(cards: CardDefinition[]): CardDefinition[] {
  return [...cards].sort((left, right) => cardNumberCollator.compare(left.number, right.number) || left.id.localeCompare(right.id));
}
export function findConflicts(local: VaultData, remote: VaultData): string[] {
  const conflicts: string[] = [];
  for (const key of ['publishers', 'franchises', 'series', 'sets', 'cards', 'variants', 'acquisitions'] as const) {
    const remoteById = new Map(remote.catalog[key].map((x) => [x.id, x]));
    for (const record of local.catalog[key]) if (remoteById.has(record.id) && JSON.stringify(record) !== JSON.stringify(remoteById.get(record.id))) conflicts.push(`${key.slice(0, -1)} ${record.id} differs between local and remote data.`);
  }
  const ownershipKey = (item: Ownership) => JSON.stringify([item.cardId, item.variantId ?? null]);
  const localInventory = new Map(local.catalog.ownership.map((x) => [ownershipKey(x), x]));
  const remoteInventory = new Map(remote.catalog.ownership.map((x) => [ownershipKey(x), x]));
  for (const [id, record] of localInventory) if (remoteInventory.has(id) && JSON.stringify(record) !== JSON.stringify(remoteInventory.get(id))) conflicts.push(`Ownership for ${id} differs between local and remote data.`);
  return conflicts;
}

export type CardFilterFacets = { character?: string; sport?: string };
export function filterCards(cards: CardDefinition[], inventory: Ownership[], filter: CardStatus | 'all', query = '', facets: CardFilterFacets = {}): CardDefinition[] {
  const normalized = query.trim().toLowerCase();
  return cards.filter((card) => (filter === 'all' || cardStatus(card.id, inventory) === filter)
    && (!normalized || `${card.name} ${card.number} ${card.character ?? ''} ${card.sport ?? ''} ${card.rarity ?? ''} ${card.category ?? ''} ${card.releaseName ?? ''} ${card.releaseNumber ?? ''} ${card.bonusLabel ?? ''}`.toLowerCase().includes(normalized))
    && (!facets.character || card.character === facets.character)
    && (!facets.sport || card.sport === facets.sport));
}

export function validateInventoryRows(rows: Record<string, string>[], cards: CardDefinition[], variants: CardVariant[] = []): { updates: Ownership[]; errors: string[] } {
  const errors: string[] = []; const known = new Set(cards.map((card) => card.id)); const updates: Ownership[] = [];
  const knownVariants = new Map(variants.map((variant) => [variant.id, variant.cardId]));
  const normalVariantByCard = new Map(variants.filter((variant) => variant.treatment === 'normal').map((variant) => [variant.cardId, variant.id]));
  rows.forEach((row, index) => {
    const line = index + 2;
    if (!known.has(row.card_id)) errors.push(`Row ${line} references unknown card ID ${row.card_id}.`);
    const variantId = row.variant_id?.trim() || normalVariantByCard.get(row.card_id);
    if (variantId && knownVariants.get(variantId) !== row.card_id) errors.push(`Row ${line} references an unknown card variant ${variantId}.`);
    const personal = Number(row.personal ?? row.owned); const duplicates = Number(row.duplicates ?? row.dupes ?? 0); const incoming = Number(row.incoming ?? 0);
    if (![personal, duplicates, incoming].every((x) => Number.isInteger(x) && x >= 0)) errors.push(`Row ${line} has invalid Personal or Dupes quantities.`);
    else {
      const duplicateFlag = row.duplicates_known?.trim().toLowerCase();
      if (duplicateFlag && duplicateFlag !== 'true' && duplicateFlag !== 'false') errors.push(`Row ${line} has invalid duplicates_known; use true or false.`);
      else updates.push({ cardId: row.card_id, ...(variantId ? { variantId } : {}), personal, duplicates, incoming, ...(duplicateFlag ? { duplicatesKnown: duplicateFlag === 'true' } : {}), updatedAt: new Date().toISOString() });
    }
  });
  if (new Set(updates.map((x) => JSON.stringify([x.cardId, x.variantId ?? null]))).size !== updates.length) errors.push('CSV contains duplicate card and variant rows.');
  return { updates, errors };
}

export function parseCsv(text: string): { rows: Record<string, string>[]; errors: string[] } {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.trim());
  if (!lines.length) return { rows: [], errors: ['CSV file is empty.'] };
  const parseLine = (line: string) => {
    const cells: string[] = []; let cell = ''; let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"' && line[i + 1] === '"' && quoted) { cell += '"'; i++; }
      else if (char === '"') quoted = !quoted;
      else if (char === ',' && !quoted) { cells.push(cell); cell = ''; }
      else cell += char;
    }
    cells.push(cell);
    return cells.map((x) => x.trim());
  };
  const headers = parseLine(lines[0]).map((x) => x.toLowerCase());
  const errors: string[] = [];
  const rows = lines.slice(1).map((line, index) => {
    const values = parseLine(line);
    if (values.length !== headers.length) errors.push(`Row ${index + 2} has ${values.length} values; expected ${headers.length}.`);
    return Object.fromEntries(headers.map((header, i) => [header, values[i] ?? '']));
  });
  if (!headers.includes('card_id')) errors.push('CSV is missing required “card_id” column.');
  if (!headers.includes('personal') && !headers.includes('owned')) errors.push('CSV is missing required “personal” column.');
  return { rows, errors };
}
