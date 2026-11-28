export type Catalog = {
  publishers: Publisher[];
  franchises: Franchise[];
  series: Series[];
  sets: CardSet[];
  cards: CardDefinition[];
  variants: CardVariant[];
  ownership: Ownership[];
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
export const SRG_HOLO_VARIANT_ID = 'variant:super-rare-games:holo';
export type Ownership = { cardId: string; owned: boolean; variantOwnership?: Record<string, boolean>; updatedAt: string };
export type LegacyOwnershipRecord = Record<string, unknown> & { cardId: string };
export type OwnershipMigrationBackup = {
  id: string;
  sourceSchemaVersion: number;
  migratedAt: string;
  ownershipRecords: LegacyOwnershipRecord[];
  acquisitionRecords: Record<string, unknown>[];
  ambiguousDuplicateOnlyCardIds: string[];
  conflictingHoloCardIds: string[];
};
export type VaultData = { schemaVersion: number; updatedAt: string; catalog: Catalog; ownershipMigrationBackups: OwnershipMigrationBackup[] };

export const CURRENT_SCHEMA_VERSION = 8;
export const SRG_SERIES_ID = 'series:srg-switch';
export const SRG_SET_ID = 'set:srg-switch:nintendo-switch-releases';
export const emptyCatalog = (): Catalog => ({ publishers: [], franchises: [], series: [], sets: [], cards: [], variants: [], ownership: [] });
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
    ], cards: [], variants: [], ownership: [],
  };
}
export const emptyVault = (): VaultData => ({ schemaVersion: CURRENT_SCHEMA_VERSION, updatedAt: new Date().toISOString(), catalog: starterCatalog(), ownershipMigrationBackups: [] });

function ensureSnlDvdCollection<T extends { series: Series[]; sets: CardSet[] }>(catalog: T): T {
  const seriesId = 'series:media:snl-dvds';
  const setId = 'set:media:snl-dvds:collection';
  const series = catalog.series.some((item) => item.id === seriesId)
    ? catalog.series
    : [...catalog.series, { id: seriesId, name: 'SNL DVDs', category: 'media' as const }];
  const sets = catalog.sets.some((item) => item.id === setId)
    ? catalog.sets
    : [...catalog.sets, { id: setId, seriesId, name: 'DVD collection', tracked: true }];
  return { ...catalog, series, sets } as T;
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

export function isSrgHoloEligible(card: CardDefinition, sets: CardSet[]): boolean {
  return card.setId === SRG_SET_ID
    && sets.some((set) => set.id === SRG_SET_ID && set.seriesId === SRG_SERIES_ID)
    && card.slot === 'numbered'
    && card.number.trim() === '5';
}

export function isHoloOwned(cardId: string, inventory: Ownership[]): boolean {
  return inventory.find((item) => item.cardId === cardId)?.variantOwnership?.[SRG_HOLO_VARIANT_ID] === true;
}

export function reviewReleaseMarkers(cards: CardDefinition[], inventory: Ownership[]): ReleaseMarkerReview[] {
  const releases = new Map<string, CardDefinition[]>();
  for (const card of cards) {
    if (!card.releaseName) continue;
    releases.set(card.releaseName, [...(releases.get(card.releaseName) ?? []), card]);
  }
  return [...releases.entries()].map(([name, releaseCards]) => {
    const indicator = releaseCards.find((card) => card.releaseSourceCompletionIndicator)?.releaseSourceCompletionIndicator ?? 'unmarked';
    const sourceRow = releaseCards.find((card) => card.releaseSourceRow !== undefined)?.releaseSourceRow;
    const missingSlots = releaseCards.filter((card) => !inventory.some((item) => item.cardId === card.id && item.owned)).map((card) => card.number);
    return { name, indicator, sourceRow, missingSlots, mismatch: indicator === 'complete' ? missingSlots.length > 0 : indicator === 'incomplete' ? missingSlots.length === 0 : false };
  }).sort((left, right) => (left.sourceRow ?? Number.MAX_SAFE_INTEGER) - (right.sourceRow ?? Number.MAX_SAFE_INTEGER) || left.name.localeCompare(right.name));
}

export function fullArtBonusCardId(cardId: string) { return `${cardId}:full-art`; }

export function fullArtBonusCard(card: CardDefinition, label = 'Full Art'): CardDefinition {
  return { ...card, id: fullArtBonusCardId(card.id), countsTowardSetCompletion: false, relatedCardId: card.id, bonusLabel: label };
}

type LegacyCatalog = Omit<Catalog, 'ownership'> & { ownership: LegacyOwnershipRecord[]; acquisitions?: Record<string, unknown>[] };

function separateFinalFantasyFullArtEntries(catalog: LegacyCatalog): LegacyCatalog {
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
  const ownership = catalog.ownership.map((item) => typeof item.variantId === 'string' && fullArtVariantIds.has(item.variantId)
    ? { ...item, cardId: fullArtBonusCardId(item.cardId) }
    : item);
  return { ...catalog, cards, variants, ownership };
}

function isCollectionCategory(value: unknown): value is CollectionCategory {
  return value === 'cards' || value === 'media' || value === 'misc';
}

export function validateCatalog(catalog: Catalog): string[] {
  const errors: string[] = [];
  if ('acquisitions' in (catalog as unknown as Record<string, unknown>)) errors.push('Catalog must not contain retired acquisition records.');
  const requiredArrays = ['publishers', 'franchises', 'series', 'sets', 'cards', 'variants', 'ownership'] as const;
  for (const key of requiredArrays) if (!Array.isArray(catalog[key])) errors.push(`${key} must be an array.`);
  if (errors.some((message) => message.endsWith('must be an array.'))) return errors;
  const collections: [string, { id: string }[]][] = [
    ['publishers', catalog.publishers], ['franchises', catalog.franchises], ['series', catalog.series],
    ['sets', catalog.sets], ['cards', catalog.cards], ['variants', catalog.variants],
  ];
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
    if (typeof item.owned !== 'boolean') errors.push(`Ownership for ${item.cardId} must record Owned as true or false.`);
    const legacy = item as unknown as Record<string, unknown>;
    if (['personal', 'duplicates', 'duplicatesKnown', 'incoming', 'variantId'].some((key) => key in legacy)) errors.push(`Ownership for ${item.cardId} contains retired quantity or version fields.`);
    if (item.variantOwnership !== undefined && (!item.variantOwnership || typeof item.variantOwnership !== 'object' || Array.isArray(item.variantOwnership))) errors.push(`Ownership for ${item.cardId} has invalid variant ownership.`);
    for (const [variantId, owned] of Object.entries(item.variantOwnership ?? {})) {
      if (typeof owned !== 'boolean') errors.push(`Ownership for ${item.cardId} variant ${variantId} must be true or false.`);
      if (variantId !== SRG_HOLO_VARIANT_ID) errors.push(`Ownership for ${item.cardId} uses unsupported collectible variant ${variantId}.`);
      const card = cardsById.get(item.cardId);
      if (card && variantId === SRG_HOLO_VARIANT_ID && !isSrgHoloEligible(card, catalog.sets)) errors.push(`Holo ownership is only allowed for Super Rare Games card #5 (${item.cardId}).`);
    }
  }
  const ownershipKeys = catalog.ownership.map((item) => item.cardId);
  if (new Set(ownershipKeys).size !== catalog.ownership.length) errors.push('A collectible may have only one ownership record.');
  if (cardsById.size !== catalog.cards.length) errors.push('Card definition IDs must be unique across all sets.');
  return errors;
}

export function validateVault(value: unknown): value is VaultData {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as VaultData;
  return candidate.schemaVersion === CURRENT_SCHEMA_VERSION && !!candidate.catalog && Array.isArray(candidate.ownershipMigrationBackups) && validateCatalog(candidate.catalog).length === 0;
}

function legacyQuantity(value: unknown, label: string): number {
  if (value === undefined || value === null || value === '') return 0;
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(number) || number < 0) throw new Error(`Migration failed: legacy ${label} must be a non-negative whole quantity.`);
  return number;
}

function stableLegacyId(schemaVersion: number, updatedAt: string, ownership: unknown[], acquisitions: unknown[]): string {
  const input = JSON.stringify([schemaVersion, updatedAt, ownership, acquisitions]);
  let hash = 2166136261;
  for (let index = 0; index < input.length; index++) hash = Math.imul(hash ^ input.charCodeAt(index), 16777619);
  return `ownership-migration:v${schemaVersion}:${(hash >>> 0).toString(16)}`;
}

function convertLegacyOwnership(catalog: LegacyCatalog, schemaVersion: number, updatedAt: string, existingBackups: OwnershipMigrationBackup[]): { catalog: Catalog; backups: OwnershipMigrationBackup[] } {
  const legacyOwnership = catalog.ownership;
  const acquisitions = catalog.acquisitions ?? [];
  const cardsById = new Map(catalog.cards.map((card) => [card.id, card]));
  const records = new Map<string, { owned: boolean; holoValues: boolean[]; updatedAt: string; personalTotal: number; duplicateTotal: number }>();
  const duplicateOnlyIds = new Set<string>();

  for (const raw of legacyOwnership) {
    if (typeof raw.cardId !== 'string' || !raw.cardId) throw new Error('Migration failed: a legacy ownership record has no card ID.');
    const personal = legacyQuantity(raw.personal ?? (typeof raw.owned === 'number' ? raw.owned : 0), 'Personal');
    const duplicates = legacyQuantity(raw.duplicates ?? raw.dupes, 'duplicate');
    const rowOwned = raw.owned === true || personal > 0;
    const record = records.get(raw.cardId) ?? { owned: false, holoValues: [], updatedAt: '', personalTotal: 0, duplicateTotal: 0 };
    record.owned ||= rowOwned;
    record.updatedAt = String(raw.updatedAt ?? record.updatedAt ?? updatedAt);
    record.personalTotal += personal;
    record.duplicateTotal += duplicates;
    if (raw.holo === true || raw.holo === false) record.holoValues.push(raw.holo);
    const variants = raw.variantOwnership;
    if (variants && typeof variants === 'object' && !Array.isArray(variants)) {
      const holo = (variants as Record<string, unknown>)[SRG_HOLO_VARIANT_ID];
      if (holo === true || holo === false) record.holoValues.push(holo);
    }
    if (typeof raw.variantId === 'string' && /(^|[:/.-])holo($|[:/.-])/i.test(raw.variantId)) record.holoValues.push(rowOwned);
    records.set(raw.cardId, record);
  }
  for (const cardId of records.keys()) {
    const record = records.get(cardId)!;
    if (!record.owned && record.personalTotal === 0 && record.duplicateTotal > 0) duplicateOnlyIds.add(cardId);
  }
  for (const raw of acquisitions) {
    if (typeof raw.cardId !== 'string' || !raw.cardId) continue;
    const record = records.get(raw.cardId) ?? { owned: false, holoValues: [], updatedAt, personalTotal: 0, duplicateTotal: 0 };
    records.set(raw.cardId, record);
  }

  const migratedOwnership: Ownership[] = [];
  const holoConflicts = new Set<string>();
  for (const [cardId, record] of records) {
    const card = cardsById.get(cardId);
    let variantOwnership: Record<string, boolean> | undefined;
    if (card && isSrgHoloEligible(card, catalog.sets) && record.holoValues.length) {
      if (new Set(record.holoValues).size > 1) holoConflicts.add(cardId);
      variantOwnership = { [SRG_HOLO_VARIANT_ID]: record.holoValues[record.holoValues.length - 1] };
    } else if (record.holoValues.length) holoConflicts.add(cardId);
    migratedOwnership.push({ cardId, owned: record.owned, ...(variantOwnership ? { variantOwnership } : {}), updatedAt: record.updatedAt || updatedAt });
  }

  const archiveId = stableLegacyId(schemaVersion, updatedAt, legacyOwnership, acquisitions);
  const backup: OwnershipMigrationBackup = {
    id: archiveId,
    sourceSchemaVersion: schemaVersion,
    migratedAt: new Date().toISOString(),
    ownershipRecords: legacyOwnership.map((item) => ({ ...item })),
    acquisitionRecords: acquisitions.map((item) => ({ ...item })),
    ambiguousDuplicateOnlyCardIds: [...duplicateOnlyIds].sort(),
    conflictingHoloCardIds: [...holoConflicts].sort(),
  };
  const backups = existingBackups.some((item) => item.id === archiveId) ? existingBackups : [...existingBackups, backup];
  const { acquisitions: _retiredAcquisitions, ...withoutAcquisitions } = catalog;
  return { catalog: { ...withoutAcquisitions, ownership: migratedOwnership }, backups };
}

export function migrateVault(value: unknown): VaultData {
  if (!value || typeof value !== 'object') throw new Error('Backup must be a JSON object.');
  const source = value as Record<string, unknown>;
  const schemaVersion = Number(source.schemaVersion);
  if (schemaVersion === CURRENT_SCHEMA_VERSION) {
    if (validateVault(value)) return value;
    throw new Error(`Schema v${CURRENT_SCHEMA_VERSION} backup is invalid.`);
  }
  if (!Number.isInteger(schemaVersion) || schemaVersion < 0 || schemaVersion > CURRENT_SCHEMA_VERSION - 1 || !source.catalog || typeof source.catalog !== 'object') {
    throw new Error(`Unsupported or invalid backup schema version: ${String(source.schemaVersion)}.`);
  }

  const raw = source.catalog as Record<string, unknown>;
  const list = <T>(key: string): T[] => Array.isArray(raw[key]) ? raw[key] as T[] : [];
  let catalog: LegacyCatalog = {
    publishers: list<Publisher>('publishers'), franchises: list<Franchise>('franchises'),
    series: list<Series>('series'), sets: list<CardSet>('sets'), cards: list<CardDefinition>('cards'),
    variants: list<CardVariant>('variants'), ownership: list<LegacyOwnershipRecord>('ownership'),
    acquisitions: list<Record<string, unknown>>('acquisitions'),
  };

  if (schemaVersion <= 3) {
    catalog = {
      ...catalog,
      sets: catalog.sets.map((item) => ({ ...item, tracked: typeof item.tracked === 'boolean' ? item.tracked : true })),
      series: catalog.series.map((item) => ({ ...item, category: isCollectionCategory(item.category) ? item.category : 'cards' })),
    };
    catalog = consolidateSrgReleases(catalog as unknown as Catalog) as unknown as LegacyCatalog;
    catalog = separateFinalFantasyFullArtEntries(ensureSnlDvdCollection(catalog) as LegacyCatalog);
  } else if (schemaVersion === 4) {
    catalog = consolidateSrgReleases(catalog as unknown as Catalog) as unknown as LegacyCatalog;
    catalog = separateFinalFantasyFullArtEntries(ensureSnlDvdCollection(catalog) as LegacyCatalog);
  } else if (schemaVersion === 5) {
    catalog = separateFinalFantasyFullArtEntries(ensureSnlDvdCollection(catalog) as LegacyCatalog);
  } else {
    catalog = ensureSnlDvdCollection(catalog) as LegacyCatalog;
  }

  const timestamp = typeof source.updatedAt === 'string' ? source.updatedAt : new Date().toISOString();
  if (source.ownershipMigrationBackups !== undefined && !Array.isArray(source.ownershipMigrationBackups)) throw new Error('Migration failed: existing ownership migration backups are malformed.');
  const backups = Array.isArray(source.ownershipMigrationBackups) ? source.ownershipMigrationBackups as OwnershipMigrationBackup[] : [];
  for (const backup of backups) {
    if (!backup || typeof backup.id !== 'string' || !Number.isInteger(backup.sourceSchemaVersion) || typeof backup.migratedAt !== 'string'
      || !Array.isArray(backup.ownershipRecords) || !Array.isArray(backup.acquisitionRecords)
      || !Array.isArray(backup.ambiguousDuplicateOnlyCardIds) || !backup.ambiguousDuplicateOnlyCardIds.every((id) => typeof id === 'string')
      || !Array.isArray(backup.conflictingHoloCardIds) || !backup.conflictingHoloCardIds.every((id) => typeof id === 'string')) {
      throw new Error('Migration failed: an existing ownership migration backup is malformed.');
    }
  }
  const converted = convertLegacyOwnership(catalog, schemaVersion, timestamp, backups);
  const migrated: VaultData = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    updatedAt: timestamp,
    catalog: converted.catalog,
    ownershipMigrationBackups: converted.backups,
  };
  const errors = validateCatalog(migrated.catalog);
  if (errors.length) throw new Error(`Migration failed: ${errors.join(' ')}`);
  return migrated;
}

export type CardStatus = 'owned' | 'missing';
export function cardStatus(cardId: string, inventory: Ownership[]): CardStatus {
  return inventory.some((item) => item.cardId === cardId && item.owned) ? 'owned' : 'missing';
}
export function completion(cards: CardDefinition[], inventory: Ownership[]) {
  const owned = new Set(inventory.filter((item) => item.owned).map((item) => item.cardId));
  const requiredCards = cards.filter((card) => card.countsTowardSetCompletion !== false);
  const ownedCount = requiredCards.filter((card) => owned.has(card.id)).length;
  return { owned: ownedCount, total: requiredCards.length, percent: requiredCards.length ? Math.round(ownedCount / requiredCards.length * 100) : 0 };
}
export function setOwnedForCards(inventory: Ownership[], cards: CardDefinition[], owned: boolean, updatedAt = new Date().toISOString()): Ownership[] {
  const cardIds = new Set(cards.map((card) => card.id));
  const existing = new Set<string>();
  const result = inventory.map((record) => {
    if (!cardIds.has(record.cardId)) return record;
    existing.add(record.cardId);
    return { ...record, owned, updatedAt };
  });
  for (const card of cards) if (!existing.has(card.id)) result.push({ cardId: card.id, owned, updatedAt });
  return result;
}
export function superRareFullCompletion(cards: CardDefinition[], inventory: Ownership[], sets: CardSet[]) {
  const standard = completion(cards, inventory);
  const holoCards = cards.filter((card) => card.countsTowardSetCompletion !== false && isSrgHoloEligible(card, sets));
  const holoOwned = holoCards.filter((card) => isHoloOwned(card.id, inventory)).length;
  const total = standard.total + holoCards.length;
  const owned = standard.owned + holoOwned;
  return { owned, total, percent: total ? Math.round(owned / total * 100) : 0, holoOwned, holoTotal: holoCards.length };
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
  for (const key of ['publishers', 'franchises', 'series', 'sets', 'cards', 'variants'] as const) {
    const remoteById = new Map(remote.catalog[key].map((x) => [x.id, x]));
    for (const record of local.catalog[key]) if (remoteById.has(record.id) && JSON.stringify(record) !== JSON.stringify(remoteById.get(record.id))) conflicts.push(`${key.slice(0, -1)} ${record.id} differs between local and remote data.`);
  }
  const localInventory = new Map(local.catalog.ownership.map((x) => [x.cardId, x]));
  const remoteInventory = new Map(remote.catalog.ownership.map((x) => [x.cardId, x]));
  for (const [id, record] of localInventory) if (remoteInventory.has(id) && JSON.stringify(record) !== JSON.stringify(remoteInventory.get(id))) conflicts.push(`Ownership for ${id} differs between local and remote data.`);
  return conflicts;
}

export type CardFilterFacets = { character?: string; sport?: string; holo?: 'all' | 'owned' | 'missing' };
export function filterCards(cards: CardDefinition[], inventory: Ownership[], filter: CardStatus | 'all', query = '', facets: CardFilterFacets = {}, sets: CardSet[] = []): CardDefinition[] {
  const normalized = query.trim().toLowerCase();
  return cards.filter((card) => (filter === 'all' || cardStatus(card.id, inventory) === filter)
    && (!normalized || `${card.name} ${card.number} ${card.character ?? ''} ${card.sport ?? ''} ${card.rarity ?? ''} ${card.category ?? ''} ${card.releaseName ?? ''} ${card.releaseNumber ?? ''} ${card.bonusLabel ?? ''}`.toLowerCase().includes(normalized))
    && (!facets.character || card.character === facets.character)
    && (!facets.sport || card.sport === facets.sport)
    && (!facets.holo || facets.holo === 'all' || (isSrgHoloEligible(card, sets) && (isHoloOwned(card.id, inventory) ? 'owned' : 'missing') === facets.holo)));
}

export type InventoryImportValidation = { updates: Ownership[]; errors: string[]; ambiguousDuplicateOnlyCardIds: string[]; legacyRecords: LegacyOwnershipRecord[] };
export function validateInventoryRows(rows: Record<string, string>[], cards: CardDefinition[], variants: CardVariant[] = []): InventoryImportValidation {
  const errors: string[] = []; const known = new Set(cards.map((card) => card.id));
  const aggregates = new Map<string, { owned: boolean; holo?: boolean; updatedAt: string; personal: number; duplicates: number; legacy: LegacyOwnershipRecord[] }>();
  const cardsById = new Map(cards.map((card) => [card.id, card]));
  const variantsById = new Map(variants.map((variant) => [variant.id, variant]));
  const canonicalFormat = rows.some((row) => row.owned?.trim().toLowerCase() === 'true' || row.owned?.trim().toLowerCase() === 'false');
  rows.forEach((row, index) => {
    const line = index + 2;
    if (!known.has(row.card_id)) errors.push(`Row ${line} references unknown card ID ${row.card_id}.`);
    const variant = row.variant_id ? variantsById.get(row.variant_id) : undefined;
    if (row.variant_id && variants.length && !variant) errors.push(`Row ${line} references unknown image/version ID ${row.variant_id}.`);
    const targetCardId = !canonicalFormat && variant?.treatment === 'full-art' && known.has(variant.cardId) ? variant.cardId : row.card_id;
    const existing = aggregates.get(targetCardId) ?? { owned: false, updatedAt: '', personal: 0, duplicates: 0, legacy: [] };
    const card = cardsById.get(row.card_id);
    const eligibleHoloCard = !!card && isSrgHoloEligible(card, [{ id: SRG_SET_ID, seriesId: SRG_SERIES_ID, name: 'Nintendo Switch releases', tracked: true }]);
    const holoValue = row.holo?.trim().toLowerCase();
    if (holoValue && holoValue !== 'true' && holoValue !== 'false' && holoValue !== '1' && holoValue !== '0') errors.push(`Row ${line} has invalid Holo value; use true or false.`);
    else if (holoValue && cardsById.has(row.card_id)) {
      if (!eligibleHoloCard) errors.push(`Row ${line} includes Holo ownership for an item that is not Super Rare Games card #5.`);
      else existing.holo = holoValue === 'true' || holoValue === '1';
    }
    if (canonicalFormat) {
      const value = row.owned?.trim().toLowerCase();
      if (value !== 'true' && value !== 'false') errors.push(`Row ${line} has invalid Owned value; use true or false.`);
      else existing.owned = value === 'true';
    } else {
      let personal = 0;
      try {
        personal = legacyQuantity(row.personal ?? row.owned, 'Personal');
        const duplicates = legacyQuantity(row.duplicates ?? row.dupes, 'duplicate');
        existing.personal += personal;
        existing.duplicates += duplicates;
        existing.owned ||= personal > 0;
      } catch {
        errors.push(`Row ${line} has an invalid legacy ownership quantity.`);
      }
      existing.legacy.push({ ...row, cardId: row.card_id });
      if (typeof row.variant_id === 'string' && /(^|[:/.-])holo($|[:/.-])/i.test(row.variant_id)) {
        if (!eligibleHoloCard) errors.push(`Row ${line} includes Holo ownership for an item that is not Super Rare Games card #5.`);
        else if (!holoValue) existing.holo = personal > 0;
      }
      if (row.updated_at) existing.updatedAt = row.updated_at;
    }
    aggregates.set(targetCardId, existing);
  });
  if (canonicalFormat && new Set(rows.map((row) => row.card_id)).size !== rows.length) errors.push('CSV contains duplicate card rows.');
  const updates = [...aggregates.entries()].map(([cardId, record]) => ({
    cardId,
    owned: record.owned,
    ...(record.holo === undefined ? {} : { variantOwnership: { [SRG_HOLO_VARIANT_ID]: record.holo } }),
    updatedAt: record.updatedAt || new Date().toISOString(),
  }));
  const ambiguousDuplicateOnlyCardIds = [...aggregates.entries()].filter(([, record]) => record.owned === false && record.personal === 0 && record.duplicates > 0).map(([cardId]) => cardId);
  const legacyRecords = [...aggregates.values()].flatMap((record) => record.legacy);
  return { updates, errors, ambiguousDuplicateOnlyCardIds, legacyRecords };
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
  if (!headers.includes('personal') && !headers.includes('owned')) errors.push('CSV is missing required “owned” column.');
  return { rows, errors };
}
