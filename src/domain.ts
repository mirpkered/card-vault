import { initialSrgReleaseSeeds, type SrgPlatformId, type SrgReleaseSeed } from './srgCatalogManifest';
import { legacySrgReleaseCorrection } from './srgLegacyReleaseCorrections';
export type { SrgPlatformId } from './srgCatalogManifest';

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
export type SrgCardStructure = { titleCard: boolean; numberedCards: string[]; holoNumbers: string[] };
export type CardSet = { id: string; seriesId: string; name: string; releaseNumber?: string; expectedCardCount?: number; rarityScheme?: string[]; tracked: boolean; archived?: boolean; sourceCompletionIndicator?: SourceCompletionIndicator; sourceRow?: number; parentSetId?: string; platformId?: SrgPlatformId; setKind?: 'platform' | 'release'; cardStructure?: SrgCardStructure; releaseDate?: string; sourceUrl?: string; sourceVerification?: 'official' | 'manual' | 'review'; sourceArchiveSetId?: string; mtgSetCode?: string };
export type MtgCardMetadata = {
  scryfallId: string; oracleId?: string; setCode: string; setName: string; collectorNumber: string; scryfallCollectorNumber?: string;
  releaseDate?: string; typeLine?: string; colorIdentity: string[]; finishes: string[]; treatments: string[]; games: string[];
  artist?: string; language: string; sourceUrl: string; frontImageUrl?: string; backImageUrl?: string; faceNames?: string[];
  canonicalName?: string; alternateName?: string; associatedGames?: string[]; productAssociations?: string[]; promoTypes?: string[];
  serialized?: boolean; optional?: boolean; optionalReason?: string; illustrationId?: string;
};
export type CardDefinition = { id: string; setId: string; number: string; name: string; category?: string; character?: string; sport?: string; rarity?: string; slot?: 'title' | 'numbered'; sourceNote?: string; sourceUrls?: string[]; releaseName?: string; releaseNumber?: string; releaseSourceCompletionIndicator?: SourceCompletionIndicator; releaseSourceRow?: number; countsTowardSetCompletion?: boolean; relatedCardId?: string; bonusLabel?: string; mtg?: MtgCardMetadata };
export function decodeHtmlAmpersands(value: string): string {
  let decoded = value;
  for (let pass = 0; pass < 3; pass++) {
    const next = decoded.replace(/&amp;|&#0*38;|&#x0*26;/gi, '&');
    if (next === decoded) break;
    decoded = next;
  }
  return decoded;
}
export type CardVariant = {
  id: string;
  cardId: string;
  name: string;
  imageUrls: ImageSource[];
  treatment?: 'normal' | 'foil' | 'full-art' | 'special';
  imageNote?: string;
};
export type ImageSource = { url: string; source: 'verified-remote' | 'user-provided'; verifiedAt?: string; face?: 'front' | 'back' };
export const SRG_HOLO_VARIANT_ID = 'variant:super-rare-games:holo';
export type OwnershipFinish = 'normal' | 'foil';
export type Ownership = { cardId: string; owned: boolean; ownedFinish?: OwnershipFinish; variantOwnership?: Record<string, boolean>; updatedAt: string };
export type OwnershipLookup = { byId: Map<string, Ownership>; ownedIds: Set<string>; holoOwnedIds: Set<string> };
export function indexOwnership(inventory: Ownership[]): OwnershipLookup {
  const byId = new Map<string, Ownership>();
  const ownedIds = new Set<string>();
  const holoOwnedIds = new Set<string>();
  for (const item of inventory) {
    byId.set(item.cardId, item);
    if (item.owned) ownedIds.add(item.cardId);
    if (item.variantOwnership?.[SRG_HOLO_VARIANT_ID] === true) holoOwnedIds.add(item.cardId);
  }
  return { byId, ownedIds, holoOwnedIds };
}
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
export type MigrationWarningType = 'duplicate-only' | 'holo-conflict';
export type MigrationWarning = { id: string; backupId: string; type: MigrationWarningType; cardId: string; cardName: string; cardNumber: string; setName: string; seriesName: string; explanation: string };
export type SrgWorkbookReviewStatus = 'noticed' | 'reviewed' | 'reopened';
export type SrgWorkbookReviewDecision = {
  id: string;
  setId: string;
  releaseName: string;
  sourceRow: number;
  indicator: 'complete' | 'incomplete';
  status: SrgWorkbookReviewStatus;
  reviewedAt?: string;
  updatedAt: string;
  reviewedCardIds: string[];
};
export type CatalogMigrationBackup = {
  id: string;
  sourceSchemaVersion: number;
  migratedAt: string;
  reason: string;
  removedCards: CardDefinition[];
  removedVariants: CardVariant[];
  removedOwnership: Ownership[];
};
export type VaultData = { schemaVersion: number; updatedAt: string; catalog: Catalog; ownershipMigrationBackups: OwnershipMigrationBackup[]; catalogMigrationBackups: CatalogMigrationBackup[]; ownershipMigrationAcknowledgments: string[]; srgWorkbookReviewDecisions?: SrgWorkbookReviewDecision[]; srgCatalogLastCheckedAt?: string };

export const CURRENT_SCHEMA_VERSION = 11;
export const SRG_SERIES_ID = 'series:srg-switch';
export const SRG_SET_ID = 'set:srg-switch:nintendo-switch-releases';
export const SRG_SWITCH2_SET_ID = 'set:srg-switch:nintendo-switch-2';
export const SRG_DEFAULT_CARD_STRUCTURE: SrgCardStructure = { titleCard: true, numberedCards: ['1', '2', '3', '4', '5'], holoNumbers: ['5'] };
const SRG_NO_TITLE_SWITCH_RELEASES = new Set(['001', '002']);
export function srgCardStructureForRelease(platformId: SrgPlatformId, releaseNumber: string | undefined): SrgCardStructure {
  const normalized = normalizeSrgReleaseNumber(releaseNumber);
  return {
    ...SRG_DEFAULT_CARD_STRUCTURE,
    numberedCards: [...SRG_DEFAULT_CARD_STRUCTURE.numberedCards],
    holoNumbers: [...SRG_DEFAULT_CARD_STRUCTURE.holoNumbers],
    titleCard: !(platformId === 'nintendo-switch' && normalized && SRG_NO_TITLE_SWITCH_RELEASES.has(normalized)),
  };
}
export const SRG_PLATFORM_SET_IDS: Record<SrgPlatformId, string> = { 'nintendo-switch': SRG_SET_ID, 'nintendo-switch-2': SRG_SWITCH2_SET_ID };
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
      { id: SRG_SET_ID, seriesId: SRG_SERIES_ID, name: 'Nintendo Switch', tracked: true, platformId: 'nintendo-switch', setKind: 'platform' },
      { id: SRG_SWITCH2_SET_ID, seriesId: SRG_SERIES_ID, name: 'Nintendo Switch 2', tracked: true, platformId: 'nintendo-switch-2', setKind: 'platform' },
      { id: 'set:media:snl-dvds:collection', seriesId: 'series:media:snl-dvds', name: 'DVD collection', tracked: true },
    ], cards: [], variants: [], ownership: [],
  };
}
export function emptyVault(): VaultData {
  return { schemaVersion: CURRENT_SCHEMA_VERSION, updatedAt: new Date().toISOString(), catalog: starterCatalog(), ownershipMigrationBackups: [], catalogMigrationBackups: [], ownershipMigrationAcknowledgments: [], srgWorkbookReviewDecisions: [] };
}

/** A new local install starts with the verified current Super Rare Games release seeds. */
export function initialVault(): VaultData {
  const blank = emptyVault();
  return { ...blank, catalog: ensureSrgPlatformCatalog(blank.catalog) };
}

export type SrgReleaseInput = Omit<SrgReleaseSeed, 'sourceUrl'> & { sourceUrl?: string; sourceVerification?: 'official' | 'manual'; tracked?: boolean; existingSetId?: string };
export type SrgReleaseAddResult = { catalog: Catalog; set: CardSet; addedSet: boolean; cardsAdded: number; conflict?: string };

export function normalizeSrgReleaseNumber(value: string | undefined): string | undefined {
  if (!value?.trim()) return undefined;
  const match = value.trim().match(/(?:TC#|SW2#|#)?\s*(\d{1,3}(?:\s*\/\s*\d{1,3})?)/i);
  if (!match) return undefined;
  return match[1].split('/').map((part) => part.trim().padStart(3, '0')).join('/');
}

export function formatSrgReleaseLabel(set: Pick<CardSet, 'name' | 'releaseNumber'>): string {
  const number = normalizeSrgReleaseNumber(set.releaseNumber);
  return number ? `#${number} - ${set.name}` : set.name;
}

function srgSlug(value: string): string {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'release';
}

function normalizedSrgTitle(value: string): string {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function srgReleaseSetId(platformId: SrgPlatformId, releaseNumber: string, gameTitle: string): string {
  const number = normalizeSrgReleaseNumber(releaseNumber) ?? 'manual';
  const platformSlug = platformId === 'nintendo-switch' ? 'nintendo-switch' : 'nintendo-switch-2';
  const code = platformId === 'nintendo-switch' ? 'tc' : 'sw2';
  return `set:srg-switch:${platformSlug}:${code}-${number.replace('/', '-')}:${srgSlug(gameTitle)}`;
}

function releaseSlots(structure: SrgCardStructure): Omit<CardDefinition, 'id' | 'setId'>[] {
  return [
    ...(structure.titleCard ? [{ number: 'Title', slot: 'title' as const, name: 'Title Card', category: 'Title' }] : []),
    ...structure.numberedCards.map((number) => ({ number, slot: 'numbered' as const, name: `Card ${number}`, category: 'Numbered' })),
  ];
}

export function addSrgRelease(catalog: Catalog, input: SrgReleaseInput): SrgReleaseAddResult {
  if (!catalog.series.some((series) => series.id === SRG_SERIES_ID)) return { catalog, set: {} as CardSet, addedSet: false, cardsAdded: 0, conflict: 'The Super Rare Games collection is missing.' };
  const parentSetId = SRG_PLATFORM_SET_IDS[input.platformId];
  const canonicalNumber = normalizeSrgReleaseNumber(input.releaseNumber);
  if (!canonicalNumber || !input.gameTitle.trim()) return { catalog, set: {} as CardSet, addedSet: false, cardsAdded: 0, conflict: 'A release number and game title are required.' };
  const titleKey = normalizedSrgTitle(input.gameTitle);
  const existing = catalog.sets.find((set) => set.id === input.existingSetId && set.seriesId === SRG_SERIES_ID && set.parentSetId === parentSetId)
    ?? catalog.sets.find((set) => set.seriesId === SRG_SERIES_ID && set.parentSetId === parentSetId
      && normalizedSrgTitle(set.name) === titleKey
      && (!set.releaseNumber || normalizeSrgReleaseNumber(set.releaseNumber) === canonicalNumber));
  const id = existing?.id ?? srgReleaseSetId(input.platformId, canonicalNumber, input.gameTitle);
  const idCollision = catalog.sets.find((set) => set.id === id && set.id !== existing?.id && (!set.parentSetId || set.parentSetId !== parentSetId || normalizedSrgTitle(set.name) !== titleKey));
  if (idCollision) return { catalog, set: idCollision, addedSet: false, cardsAdded: 0, conflict: `Release ID ${id} is already used by another set.` };

  const previous = existing ?? catalog.sets.find((set) => set.id === id);
  const cardStructure = srgCardStructureForRelease(input.platformId, canonicalNumber);
  const set: CardSet = {
    ...(previous ?? {} as CardSet),
    id, seriesId: SRG_SERIES_ID, name: input.gameTitle.trim(), releaseNumber: canonicalNumber,
    tracked: previous?.tracked ?? input.tracked ?? true, parentSetId, platformId: input.platformId,
    setKind: 'release', cardStructure, expectedCardCount: releaseSlots(cardStructure).length,
    ...(input.releaseDate ? { releaseDate: input.releaseDate } : previous?.releaseDate ? { releaseDate: previous.releaseDate } : {}),
    ...(input.sourceUrl ? { sourceUrl: input.sourceUrl } : previous?.sourceUrl ? { sourceUrl: previous.sourceUrl } : {}),
    ...(input.sourceVerification ? { sourceVerification: input.sourceVerification } : previous?.sourceVerification ? { sourceVerification: previous.sourceVerification } : {}),
  };
  const groupCards = catalog.cards.filter((card) => card.setId === id);
  const byNumber = new Map(groupCards.map((card) => [card.number.trim().toLowerCase(), card]));
  const nextCards = [...catalog.cards];
  const nextOwnership = [...catalog.ownership];
  let cardsAdded = 0;
  for (const slot of releaseSlots(cardStructure)) {
    const key = slot.number.toLowerCase();
    let card = byNumber.get(key);
    if (!card) {
      card = { ...slot, id: `${id}:${slot.number === 'Title' ? 'title' : slot.number}`, setId: id, releaseName: set.name, releaseNumber: canonicalNumber, releaseSourceCompletionIndicator: 'unmarked' };
      if (nextCards.some((item) => item.id === card!.id)) return { catalog, set, addedSet: false, cardsAdded: 0, conflict: `Card ID ${card.id} is already used by another record.` };
      nextCards.push(card);
      cardsAdded++;
    } else {
      const index = nextCards.findIndex((item) => item.id === card!.id);
      nextCards[index] = { ...card, setId: id, releaseName: set.name, releaseNumber: canonicalNumber, slot: slot.slot };
    }
  }
  const sets = previous
    ? catalog.sets.map((item) => item.id === id ? set : item)
    : [...catalog.sets, set];
  const withParent = catalog.sets.some((item) => item.id === parentSetId)
    ? sets
    : [...sets, { id: parentSetId, seriesId: SRG_SERIES_ID, name: input.platformId === 'nintendo-switch' ? 'Nintendo Switch' : 'Nintendo Switch 2', tracked: true, platformId: input.platformId, setKind: 'platform' as const }];
  return { catalog: { ...catalog, sets: withParent, cards: nextCards, ownership: nextOwnership }, set, addedSet: !previous, cardsAdded };
}

function ensureSrgPlatformCatalog(source: Catalog): Catalog {
  if (!source.series.some((series) => series.id === SRG_SERIES_ID)) return source;
  let sets = [...source.sets];
  const ensurePlatform = (platformId: SrgPlatformId, id: string, name: string, trackedDefault: boolean) => {
    const existing = sets.find((set) => set.id === id);
    const platform: CardSet = { ...(existing ?? {} as CardSet), id, seriesId: SRG_SERIES_ID, name, tracked: existing?.tracked ?? trackedDefault, platformId, setKind: 'platform' };
    delete platform.parentSetId;
    delete platform.expectedCardCount;
    sets = existing ? sets.map((set) => set.id === id ? platform : set) : [...sets, platform];
  };
  const switchWasTracked = sets.find((set) => set.id === SRG_SET_ID)?.tracked ?? true;
  ensurePlatform('nintendo-switch', SRG_SET_ID, 'Nintendo Switch', switchWasTracked);
  ensurePlatform('nintendo-switch-2', SRG_SWITCH2_SET_ID, 'Nintendo Switch 2', true);

  const cards = [...source.cards];
  const archivedSources = sets.filter((set) => set.seriesId === SRG_SERIES_ID && set.archived === true && set.id !== SRG_SET_ID && set.id !== SRG_SWITCH2_SET_ID).sort((a, b) => b.id.length - a.id.length);
  const legacyGroups = new Map<string, { sourceSet?: CardSet; title: string; releaseNumber?: string; cards: CardDefinition[] }>();
  for (const card of cards) {
    if (card.setId !== SRG_SET_ID && card.setId !== SRG_SWITCH2_SET_ID) continue;
    const sourceSet = archivedSources.find((candidate) => card.id.startsWith(`${candidate.id}:`));
    const title = card.releaseName?.trim() || sourceSet?.name || 'Unlabeled Super Rare release';
    const groupKey = sourceSet?.id ?? `${card.setId}:${normalizedSrgTitle(title)}:${card.releaseNumber ?? ''}`;
    const group = legacyGroups.get(groupKey) ?? { sourceSet, title, releaseNumber: card.releaseNumber ?? sourceSet?.releaseNumber, cards: [] };
    group.cards.push(card);
    legacyGroups.set(groupKey, group);
  }
  const cardsById = new Map(cards.map((card) => [card.id, card]));
  const existingReleaseSets = sets.filter((set) => set.seriesId === SRG_SERIES_ID && set.setKind === 'release' && set.parentSetId);
  const createdChildren: CardSet[] = [];
  for (const group of legacyGroups.values()) {
    const platformId: SrgPlatformId = group.cards[0]?.setId === SRG_SWITCH2_SET_ID ? 'nintendo-switch-2' : 'nintendo-switch';
    const parentSetId = SRG_PLATFORM_SET_IDS[platformId];
    const knownChild = existingReleaseSets.find((set) => (group.sourceSet && set.sourceArchiveSetId === group.sourceSet.id)
      || (set.parentSetId === parentSetId && normalizedSrgTitle(set.name) === normalizedSrgTitle(group.title)
        && (!group.releaseNumber || !set.releaseNumber || normalizeSrgReleaseNumber(group.releaseNumber) === normalizeSrgReleaseNumber(set.releaseNumber))));
    const correction = group.sourceSet
      ? legacySrgReleaseCorrection(group.sourceSet.name) ?? legacySrgReleaseCorrection(group.title)
      : undefined;
    const applyCorrection = correction && knownChild?.sourceVerification !== 'manual' ? correction : undefined;
    const newId = knownChild?.id ?? `set:srg-switch:${platformId}:legacy:${srgSlug(group.sourceSet?.id ?? `${group.title}-${group.releaseNumber ?? ''}`)}`;
      const officialReleaseNumber = applyCorrection?.releaseNumber ?? group.releaseNumber ?? knownChild?.releaseNumber;
      const cardStructure = srgCardStructureForRelease(platformId, officialReleaseNumber);
      const child: CardSet = {
      ...(knownChild ?? {} as CardSet), id: newId, seriesId: SRG_SERIES_ID,
      name: applyCorrection?.verification === 'official' ? applyCorrection.officialTitle : knownChild?.name ?? group.title,
      ...(applyCorrection ? { releaseNumber: applyCorrection.releaseNumber } : group.releaseNumber ? { releaseNumber: normalizeSrgReleaseNumber(group.releaseNumber) ?? group.releaseNumber } : knownChild?.releaseNumber ? { releaseNumber: knownChild.releaseNumber } : {}),
      tracked: knownChild?.tracked ?? (sets.find((set) => set.id === parentSetId)?.tracked ?? true), parentSetId, platformId,
      setKind: 'release', cardStructure, expectedCardCount: releaseSlots(cardStructure).length,
      ...(group.sourceSet ? { sourceArchiveSetId: group.sourceSet.id } : knownChild?.sourceArchiveSetId ? { sourceArchiveSetId: knownChild.sourceArchiveSetId } : {}),
      ...(group.sourceSet?.sourceRow !== undefined ? { sourceRow: group.sourceSet.sourceRow } : knownChild?.sourceRow !== undefined ? { sourceRow: knownChild.sourceRow } : {}),
      ...(group.sourceSet?.sourceCompletionIndicator ? { sourceCompletionIndicator: group.sourceSet.sourceCompletionIndicator } : knownChild?.sourceCompletionIndicator ? { sourceCompletionIndicator: knownChild.sourceCompletionIndicator } : {}),
      ...(applyCorrection?.sourceUrl ? { sourceUrl: applyCorrection.sourceUrl } : knownChild?.sourceUrl ? { sourceUrl: knownChild.sourceUrl } : {}),
      ...(applyCorrection ? { sourceVerification: applyCorrection.verification } : correction && knownChild?.sourceVerification === 'manual' ? { sourceVerification: 'manual' as const } : group.sourceSet ? { sourceVerification: 'review' as const } : knownChild?.sourceVerification ? { sourceVerification: knownChild.sourceVerification } : {}),
      ...(knownChild?.releaseDate ? { releaseDate: knownChild.releaseDate } : {}),
    };
    const setIndex = sets.findIndex((set) => set.id === child.id);
    if (setIndex < 0) createdChildren.push(child);
    else sets[setIndex] = child;
    for (const oldCard of group.cards) {
      const current = cardsById.get(oldCard.id)!;
      const canonical = {
        ...current, setId: child.id,
        releaseName: applyCorrection?.verification === 'official' ? child.name : current.releaseName ?? child.name,
        ...(applyCorrection?.releaseNumber ?? current.releaseNumber ?? child.releaseNumber ? { releaseNumber: applyCorrection?.releaseNumber ?? current.releaseNumber ?? child.releaseNumber } : {}),
      };
      cardsById.set(current.id, canonical);
    }
  }
  sets = [...sets.filter((set) => !createdChildren.some((child) => child.id === set.id)), ...createdChildren];

  // Existing individual Switch sets are promoted to release children without changing IDs or status flags.
  for (const set of [...sets]) {
    if (set.seriesId !== SRG_SERIES_ID || set.id === SRG_SET_ID || set.id === SRG_SWITCH2_SET_ID || set.archived || set.setKind === 'release') continue;
    const setCards = cardsById ? [...cardsById.values()].filter((card) => card.setId === set.id) : [];
    if (!setCards.length) continue;
    const cardStructure = srgCardStructureForRelease('nintendo-switch', set.releaseNumber);
    const promoted: CardSet = { ...set, parentSetId: SRG_SET_ID, platformId: 'nintendo-switch', setKind: 'release', cardStructure, expectedCardCount: releaseSlots(cardStructure).length };
    sets = sets.map((candidate) => candidate.id === set.id ? promoted : candidate);
  }
  const rehomedCards = [...cardsById.values()];
  let result: Catalog = { ...source, sets, cards: rehomedCards };
  for (const seed of initialSrgReleaseSeeds) {
    const added = addSrgRelease(result, { ...seed, sourceVerification: 'official', tracked: true });
    if (added.conflict) throw new Error(`Super Rare Games catalog migration failed: ${added.conflict}`);
    result = added.catalog;
  }
  return result;
}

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
  const aggregate: CardSet = { ...(priorAggregate ?? {} as CardSet), id: SRG_SET_ID, seriesId: SRG_SERIES_ID, name: 'Nintendo Switch', tracked, platformId: 'nintendo-switch', setKind: 'platform' };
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

export type SrgWorkbookAuditEntry = {
  id: string;
  setId: string;
  name: string;
  releaseNumber?: string;
  platformId?: SrgPlatformId;
  indicator: SourceCompletionIndicator;
  sourceRow?: number;
  requiredCards: CardDefinition[];
  missingCards: CardDefinition[];
  mismatch: boolean;
  reviewDecision?: SrgWorkbookReviewDecision;
};
export type SrgWorkbookComparison = {
  actionableDiscrepancies: SrgWorkbookAuditEntry[];
  historicalDifferences: SrgWorkbookAuditEntry[];
  catalogAdditions: SrgWorkbookAuditEntry[];
  resolvedDiscrepancies: SrgWorkbookAuditEntry[];
};

export function srgWorkbookDiscrepancyId(setId: string, indicator: 'complete' | 'incomplete'): string {
  return `srg-workbook-marker:${setId}:${indicator}`;
}

/** Compare immutable workbook markers with live Boolean ownership, grouped by stable release-set ID. */
export function compareSrgWorkbook(catalog: Pick<Catalog, 'sets' | 'cards'>, inventory: Ownership[], decisions: SrgWorkbookReviewDecision[] = []): SrgWorkbookComparison {
  const releases = catalog.sets.filter((set) => set.seriesId === SRG_SERIES_ID && set.setKind === 'release' && !set.archived);
  const cardsBySet = new Map<string, CardDefinition[]>();
  for (const card of catalog.cards) {
    const group = cardsBySet.get(card.setId) ?? [];
    group.push(card);
    cardsBySet.set(card.setId, group);
  }
  const parentById = new Map(catalog.sets.map((set) => [set.id, set]));
  const decisionById = new Map(decisions.map((decision) => [decision.id, decision]));
  const ownedIds = new Set(inventory.filter((record) => record.owned).map((record) => record.cardId));
  const result: SrgWorkbookComparison = { actionableDiscrepancies: [], historicalDifferences: [], catalogAdditions: [], resolvedDiscrepancies: [] };

  for (const set of releases) {
    const allCards = cardsBySet.get(set.id) ?? [];
    const requiredCards = allCards.filter((card) => card.countsTowardSetCompletion !== false);
    const sourceCard = allCards.find((card) => card.releaseSourceCompletionIndicator !== undefined || card.releaseSourceRow !== undefined);
    const indicator = set.sourceCompletionIndicator ?? sourceCard?.releaseSourceCompletionIndicator ?? 'unmarked';
    const sourceRow = set.sourceRow ?? sourceCard?.releaseSourceRow;
    const marker = indicator === 'complete' || indicator === 'incomplete' ? indicator : undefined;
    const id = marker ? srgWorkbookDiscrepancyId(set.id, marker) : `srg-workbook-unmarked:${set.id}`;
    const missingCards = requiredCards.filter((card) => !ownedIds.has(card.id));
    const mismatch = indicator === 'complete' ? missingCards.length > 0 : indicator === 'incomplete' ? missingCards.length === 0 : false;
    const reviewDecision = marker ? decisionById.get(id) : undefined;
    const platformSet = set.parentSetId ? parentById.get(set.parentSetId) : undefined;
    const entry: SrgWorkbookAuditEntry = {
      id, setId: set.id, name: set.name, ...(set.releaseNumber ? { releaseNumber: set.releaseNumber } : {}),
      ...(set.platformId ?? platformSet?.platformId ? { platformId: set.platformId ?? platformSet?.platformId } : {}),
      indicator, ...(sourceRow !== undefined ? { sourceRow } : {}), requiredCards, missingCards, mismatch,
      ...(reviewDecision ? { reviewDecision } : {}),
    };

    if (mismatch && reviewDecision?.status !== 'reviewed') result.actionableDiscrepancies.push(entry);
    else if (reviewDecision) result.resolvedDiscrepancies.push(entry);
    else if (sourceRow !== undefined && indicator === 'unmarked') result.historicalDifferences.push(entry);
    else if (sourceRow === undefined) result.catalogAdditions.push(entry);
  }

  // Keep reviewed history visible even if its catalog entry has since been removed.
  for (const decision of decisions) {
    if (releases.some((set) => set.id === decision.setId)) continue;
    result.resolvedDiscrepancies.push({
      id: decision.id, setId: decision.setId, name: decision.releaseName, indicator: decision.indicator,
      sourceRow: decision.sourceRow, requiredCards: [], missingCards: [], mismatch: false, reviewDecision: decision,
    });
  }
  const bySourceRow = (left: SrgWorkbookAuditEntry, right: SrgWorkbookAuditEntry) => (left.sourceRow ?? Number.MAX_SAFE_INTEGER) - (right.sourceRow ?? Number.MAX_SAFE_INTEGER) || left.name.localeCompare(right.name);
  result.actionableDiscrepancies.sort(bySourceRow);
  result.historicalDifferences.sort(bySourceRow);
  result.resolvedDiscrepancies.sort(bySourceRow);
  result.catalogAdditions.sort((left, right) => (left.platformId ?? '').localeCompare(right.platformId ?? '') || (Number(left.releaseNumber) - Number(right.releaseNumber)) || left.name.localeCompare(right.name));
  return result;
}

/** Store an audit decision without touching the catalog, Owned state, or Holo state. */
export function updateSrgWorkbookReview(vault: VaultData, entry: SrgWorkbookAuditEntry, status: SrgWorkbookReviewStatus, updatedAt = new Date().toISOString()): VaultData {
  if ((entry.indicator !== 'complete' && entry.indicator !== 'incomplete') || entry.sourceRow === undefined) return vault;
  const id = srgWorkbookDiscrepancyId(entry.setId, entry.indicator);
  const current = (vault.srgWorkbookReviewDecisions ?? []).find((decision) => decision.id === id);
  if (status === 'noticed') return vault;
  const reviewedCardIds = status === 'reviewed'
    ? (entry.missingCards.length ? entry.missingCards.map((card) => card.id) : entry.requiredCards.map((card) => card.id))
    : current?.reviewedCardIds ?? [];
  const next: SrgWorkbookReviewDecision = {
    id, setId: entry.setId, releaseName: entry.name, sourceRow: entry.sourceRow,
    indicator: entry.indicator, status, ...(status === 'reviewed' ? { reviewedAt: updatedAt } : current?.reviewedAt ? { reviewedAt: current.reviewedAt } : {}),
    updatedAt, reviewedCardIds: [...new Set(reviewedCardIds)].sort(),
  };
  const decisions = mergeSrgWorkbookReviewDecisions(vault.srgWorkbookReviewDecisions ?? [], [next]);
  return { ...vault, updatedAt, srgWorkbookReviewDecisions: decisions };
}

/** Remember newly surfaced conflicts so a later ownership correction remains in the resolved audit. */
export function recordSrgWorkbookObservations(vault: VaultData, entries: SrgWorkbookAuditEntry[], observedAt = new Date().toISOString()): VaultData {
  const current = vault.srgWorkbookReviewDecisions ?? [];
  const known = new Set(current.map((decision) => decision.id));
  const additions = entries.filter((entry) => (entry.indicator === 'complete' || entry.indicator === 'incomplete')
    && entry.sourceRow !== undefined && !known.has(srgWorkbookDiscrepancyId(entry.setId, entry.indicator)))
    .map((entry): SrgWorkbookReviewDecision => ({
      id: srgWorkbookDiscrepancyId(entry.setId, entry.indicator as 'complete' | 'incomplete'),
      setId: entry.setId, releaseName: entry.name, sourceRow: entry.sourceRow!, indicator: entry.indicator as 'complete' | 'incomplete',
      status: 'noticed', updatedAt: observedAt, reviewedCardIds: entry.missingCards.map((card) => card.id).sort(),
    }));
  if (!additions.length) return vault;
  return { ...vault, updatedAt: observedAt, srgWorkbookReviewDecisions: mergeSrgWorkbookReviewDecisions(current, additions) };
}

/** Prefer explicit review/reopen actions over automatic observations, then merge by timestamp and stable ID. */
export function mergeSrgWorkbookReviewDecisions(...groups: SrgWorkbookReviewDecision[][]): SrgWorkbookReviewDecision[] {
  const merged = new Map<string, SrgWorkbookReviewDecision>();
  for (const decision of groups.flat()) {
    const previous = merged.get(decision.id);
    const previousIsExplicit = previous?.status === 'reviewed' || previous?.status === 'reopened';
    const decisionIsExplicit = decision.status === 'reviewed' || decision.status === 'reopened';
    if (!previous || (decisionIsExplicit && !previousIsExplicit)
      || (decisionIsExplicit === previousIsExplicit && Date.parse(decision.updatedAt) >= Date.parse(previous.updatedAt))) merged.set(decision.id, decision);
  }
  return [...merged.values()].sort((left, right) => left.id.localeCompare(right.id));
}

export function validateSrgWorkbookReviewDecisions(value: unknown): value is SrgWorkbookReviewDecision[] {
  if (!Array.isArray(value)) return false;
  return value.every((candidate) => !!candidate && typeof candidate === 'object'
    && typeof candidate.id === 'string' && typeof candidate.setId === 'string' && !!candidate.setId.trim()
    && (candidate.indicator === 'complete' || candidate.indicator === 'incomplete')
    && candidate.id === srgWorkbookDiscrepancyId(candidate.setId, candidate.indicator)
    && typeof candidate.releaseName === 'string' && !!candidate.releaseName.trim()
    && Number.isInteger(candidate.sourceRow) && candidate.sourceRow > 0
    && (candidate.status === 'noticed' || candidate.status === 'reviewed' || candidate.status === 'reopened')
    && (candidate.status === 'noticed' ? candidate.reviewedAt === undefined : typeof candidate.reviewedAt === 'string' && !Number.isNaN(Date.parse(candidate.reviewedAt)))
    && typeof candidate.updatedAt === 'string' && !Number.isNaN(Date.parse(candidate.updatedAt))
    && Array.isArray(candidate.reviewedCardIds) && candidate.reviewedCardIds.every((id: unknown) => typeof id === 'string')
    && new Set(candidate.reviewedCardIds).size === candidate.reviewedCardIds.length)
    && new Set(value.map((candidate) => candidate.id)).size === value.length;
}

export function isSrgHoloEligible(card: CardDefinition, sets: CardSet[]): boolean {
  const set = sets.find((item) => item.id === card.setId);
  const platformSet = set?.parentSetId ? sets.find((item) => item.id === set.parentSetId) : set;
  const supportsHolo = set?.cardStructure?.holoNumbers ?? (platformSet?.id === SRG_SET_ID || platformSet?.id === SRG_SWITCH2_SET_ID ? ['5'] : []);
  return !!set && set.seriesId === SRG_SERIES_ID
    && (platformSet?.id === SRG_SET_ID || platformSet?.id === SRG_SWITCH2_SET_ID)
    && card.slot === 'numbered'
    && supportsHolo.includes(card.number.trim());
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
  const setsById = new Map(catalog.sets.map((set) => [set.id, set]));
  for (const item of catalog.sets) {
    if (typeof item.tracked !== 'boolean') errors.push(`Set ${item.id} must record whether it is tracked.`);
    if (item.archived !== undefined && typeof item.archived !== 'boolean') errors.push(`Set ${item.id} has an invalid archive state.`);
    if (item.parentSetId && !has('sets', item.parentSetId)) errors.push(`Set ${item.id} references missing parent set ${item.parentSetId}.`);
    if (item.parentSetId && setsById.get(item.parentSetId)?.seriesId !== item.seriesId) errors.push(`Set ${item.id} and its parent must belong to the same collection.`);
    if (item.platformId !== undefined && !['nintendo-switch', 'nintendo-switch-2'].includes(item.platformId)) errors.push(`Set ${item.id} has an invalid Super Rare Games platform.`);
    if (item.releaseDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(item.releaseDate)) errors.push(`Set ${item.id} has an invalid release date.`);
    if (item.sourceUrl !== undefined) {
      try { if (new URL(item.sourceUrl).protocol !== 'https:') errors.push(`Set ${item.id} source URL must use HTTPS.`); }
      catch { errors.push(`Set ${item.id} has an invalid source URL.`); }
    }
    if (item.sourceVerification !== undefined && !['official', 'manual', 'review'].includes(item.sourceVerification)) errors.push(`Set ${item.id} has an invalid source verification state.`);
    if (item.mtgSetCode !== undefined && (typeof item.mtgSetCode !== 'string' || !/^[A-Z0-9]{3,5}$/.test(item.mtgSetCode))) errors.push(`Set ${item.id} has an invalid Magic set code.`);
    if (item.cardStructure !== undefined) {
      const structure = item.cardStructure;
      if (!structure || typeof structure.titleCard !== 'boolean' || !Array.isArray(structure.numberedCards) || !structure.numberedCards.every((n) => typeof n === 'string' && /^\d+$/.test(n))
        || !Array.isArray(structure.holoNumbers) || !structure.holoNumbers.every((n) => typeof n === 'string' && structure.numberedCards.includes(n))) errors.push(`Set ${item.id} has an invalid card structure.`);
    }
    if (item.setKind === 'release' && (!item.parentSetId || !item.platformId || typeof item.cardStructure?.titleCard !== 'boolean')) errors.push(`Super Rare release ${item.id} must belong to a platform and define its card structure.`);
    if (item.setKind !== undefined && item.setKind !== 'release' && item.setKind !== 'platform') errors.push(`Set ${item.id} has an invalid set kind.`);
    if (item.sourceArchiveSetId && !has('sets', item.sourceArchiveSetId)) errors.push(`Set ${item.id} references missing source set ${item.sourceArchiveSetId}.`);
  }
  for (const item of catalog.sets) if (item.expectedCardCount !== undefined && (requiredCardsBySet.get(item.id) ?? 0) !== item.expectedCardCount) errors.push(`Set ${item.id} must define exactly ${item.expectedCardCount} required cards.`);
  for (const item of catalog.cards) if (!has('sets', item.setId)) errors.push(`Card ${item.id} references missing set ${item.setId}.`);
  for (const set of catalog.sets.filter((item) => item.seriesId === SRG_SERIES_ID && item.setKind === 'release')) {
    const requiredNumbers = [...(set.cardStructure?.titleCard ? ['title'] : []), ...(set.cardStructure?.numberedCards ?? []).map((number) => number.toLowerCase())];
    const releaseCards = catalog.cards.filter((card) => card.setId === set.id && card.countsTowardSetCompletion !== false);
    const actualNumbers = releaseCards.map((card) => (card.slot === 'title' || card.number.toLowerCase() === 'title' ? 'title' : card.number.toLowerCase()));
    if (new Set(requiredNumbers).size !== requiredNumbers.length || new Set(actualNumbers).size !== actualNumbers.length
      || requiredNumbers.length !== actualNumbers.length || requiredNumbers.some((number) => !actualNumbers.includes(number))) {
      errors.push(`Super Rare release ${set.id} must contain exactly its declared card slots.`);
    }
  }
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
    if (item.ownedFinish !== undefined && item.ownedFinish !== 'normal' && item.ownedFinish !== 'foil') errors.push(`Ownership for ${item.cardId} has an unsupported owned finish.`);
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

const SRG_NO_TITLE_MIGRATION_ID = 'catalog-migration:srg-no-title-switch-releases:v1';

function applySrgNoTitleExceptions(
  catalog: Catalog,
  migrationBackups: CatalogMigrationBackup[],
  sourceSchemaVersion: number,
  migratedAt: string,
): { catalog: Catalog; migrationBackups: CatalogMigrationBackup[] } {
  const targetSets = new Set(catalog.sets.filter((set) => set.seriesId === SRG_SERIES_ID && set.platformId === 'nintendo-switch'
    && set.setKind === 'release' && ['001', '002'].includes(normalizeSrgReleaseNumber(set.releaseNumber) ?? '')).map((set) => set.id));
  if (!targetSets.size) return { catalog, migrationBackups };

  const removedCards = catalog.cards.filter((card) => targetSets.has(card.setId) && (card.slot === 'title' || card.number.trim().toLowerCase() === 'title'));
  const removedIds = new Set(removedCards.map((card) => card.id));
  const removedVariants = catalog.variants.filter((variant) => removedIds.has(variant.cardId));
  const removedOwnership = catalog.ownership.filter((record) => removedIds.has(record.cardId));
  const nextBackup = removedCards.length ? {
    id: SRG_NO_TITLE_MIGRATION_ID,
    sourceSchemaVersion,
    migratedAt,
    reason: 'Super Rare Games Nintendo Switch releases #001 and #002 have no Title Card; the removed definitions and ownership are retained for recovery.',
    removedCards,
    removedVariants,
    removedOwnership,
  } : undefined;
  let nextBackups = migrationBackups;
  if (nextBackup) {
    const existing = migrationBackups.find((backup) => backup.id === SRG_NO_TITLE_MIGRATION_ID);
    if (!existing) nextBackups = [...migrationBackups, nextBackup];
    else {
      const cardsById = new Map([...existing.removedCards, ...removedCards].map((card) => [card.id, card]));
      const variantsById = new Map([...existing.removedVariants, ...removedVariants].map((variant) => [variant.id, variant]));
      const ownershipById = new Map([...existing.removedOwnership, ...removedOwnership].map((record) => [record.cardId, record]));
      nextBackups = migrationBackups.map((backup) => backup.id === SRG_NO_TITLE_MIGRATION_ID
        ? { ...backup, removedCards: [...cardsById.values()], removedVariants: [...variantsById.values()], removedOwnership: [...ownershipById.values()] }
        : backup);
    }
  }
  const sets = catalog.sets.map((set) => targetSets.has(set.id)
    ? { ...set, cardStructure: srgCardStructureForRelease('nintendo-switch', set.releaseNumber), expectedCardCount: 5 }
    : set);
  return {
    catalog: {
      ...catalog,
      sets,
      cards: catalog.cards.filter((card) => !removedIds.has(card.id)),
      variants: catalog.variants.filter((variant) => !removedIds.has(variant.cardId)),
      ownership: catalog.ownership.filter((record) => !removedIds.has(record.cardId)),
    },
    migrationBackups: nextBackups,
  };
}

function validateCatalogMigrationBackups(value: unknown): value is CatalogMigrationBackup[] {
  return Array.isArray(value) && value.every((backup) => !!backup && typeof backup === 'object'
    && typeof backup.id === 'string' && Number.isInteger(backup.sourceSchemaVersion) && typeof backup.migratedAt === 'string'
    && typeof backup.reason === 'string' && Array.isArray(backup.removedCards) && Array.isArray(backup.removedVariants) && Array.isArray(backup.removedOwnership)
    && backup.removedCards.every((card: unknown) => !!card && typeof card === 'object' && typeof (card as CardDefinition).id === 'string' && typeof (card as CardDefinition).setId === 'string')
    && backup.removedVariants.every((variant: unknown) => !!variant && typeof variant === 'object' && typeof (variant as CardVariant).id === 'string' && typeof (variant as CardVariant).cardId === 'string')
    && backup.removedOwnership.every((record: unknown) => !!record && typeof record === 'object' && typeof (record as Ownership).cardId === 'string' && typeof (record as Ownership).owned === 'boolean'));
}

export function validateVault(value: unknown): value is VaultData {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as VaultData;
  const validSrgReviews = candidate.srgWorkbookReviewDecisions === undefined || validateSrgWorkbookReviewDecisions(candidate.srgWorkbookReviewDecisions);
  return candidate.schemaVersion === CURRENT_SCHEMA_VERSION && !!candidate.catalog && Array.isArray(candidate.ownershipMigrationBackups)
    && validateCatalogMigrationBackups(candidate.catalogMigrationBackups)
    && Array.isArray(candidate.ownershipMigrationAcknowledgments) && candidate.ownershipMigrationAcknowledgments.every((id) => typeof id === 'string')
    && new Set(candidate.ownershipMigrationAcknowledgments).size === candidate.ownershipMigrationAcknowledgments.length
    && validSrgReviews
    && (candidate.srgCatalogLastCheckedAt === undefined || (typeof candidate.srgCatalogLastCheckedAt === 'string' && !Number.isNaN(Date.parse(candidate.srgCatalogLastCheckedAt))))
    && validateCatalog(candidate.catalog).length === 0;
}

export function migrationWarningId(type: MigrationWarningType, cardId: string): string {
  return `ownership-migration:${type}:${cardId}`;
}

export function unresolvedMigrationWarnings(vault: VaultData): MigrationWarning[] {
  const acknowledged = new Set(vault.ownershipMigrationAcknowledgments);
  const cards = new Map(vault.catalog.cards.map((card) => [card.id, card]));
  const sets = new Map(vault.catalog.sets.map((set) => [set.id, set]));
  const series = new Map(vault.catalog.series.map((item) => [item.id, item]));
  const warnings = new Map<string, MigrationWarning>();
  for (const backup of vault.ownershipMigrationBackups) {
    const entries: [MigrationWarningType, string[]][] = [
      ['duplicate-only', backup.ambiguousDuplicateOnlyCardIds],
      ['holo-conflict', backup.conflictingHoloCardIds],
    ];
    for (const [type, ids] of entries) for (const cardId of ids) {
      const id = migrationWarningId(type, cardId);
      if (acknowledged.has(id) || warnings.has(id)) continue;
      const card = cards.get(cardId);
      const set = card ? sets.get(card.setId) : undefined;
      const collection = set ? series.get(set.seriesId) : undefined;
      warnings.set(id, {
        id, backupId: backup.id, type, cardId, cardName: card?.name ?? cardId,
        cardNumber: card?.number ?? '', setName: set?.name ?? 'Unknown set', seriesName: collection?.name ?? 'Unknown collection',
        explanation: type === 'duplicate-only' ? 'Older data recorded extra copies without a confirmed owned copy. This item remains Missing.' : 'Older records contained conflicting Holo values; the migrated value was retained for review.',
      });
    }
  }
  return [...warnings.values()];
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
    if (validateVault(value)) return { ...value, srgWorkbookReviewDecisions: mergeSrgWorkbookReviewDecisions(value.srgWorkbookReviewDecisions ?? []) };
    throw new Error(`Schema v${CURRENT_SCHEMA_VERSION} backup is invalid.`);
  }
  if (schemaVersion === 10) {
    if (!source.catalog || typeof source.catalog !== 'object' || Array.isArray(source.catalog)) throw new Error('Schema v10 backup is invalid.');
    const catalog = source.catalog as Catalog;
    const catalogErrors = validateCatalog(catalog);
    if (catalogErrors.length) throw new Error(`Schema v10 backup is invalid: ${catalogErrors.join(' ')}`);
    const ownershipBackups = source.ownershipMigrationBackups ?? [];
    const acknowledgments = source.ownershipMigrationAcknowledgments ?? [];
    const reviewDecisions = source.srgWorkbookReviewDecisions ?? [];
    const catalogBackups = source.catalogMigrationBackups ?? [];
    if (!Array.isArray(ownershipBackups) || !Array.isArray(acknowledgments) || !acknowledgments.every((id) => typeof id === 'string')
      || !validateSrgWorkbookReviewDecisions(reviewDecisions) || !validateCatalogMigrationBackups(catalogBackups)
      || (source.srgCatalogLastCheckedAt !== undefined && (typeof source.srgCatalogLastCheckedAt !== 'string' || Number.isNaN(Date.parse(source.srgCatalogLastCheckedAt))))) {
      throw new Error('Schema v10 backup is invalid: migration or review metadata is malformed.');
    }
    const migrated: VaultData = {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      updatedAt: typeof source.updatedAt === 'string' ? source.updatedAt : new Date().toISOString(),
      catalog,
      ownershipMigrationBackups: ownershipBackups as OwnershipMigrationBackup[],
      catalogMigrationBackups: catalogBackups as CatalogMigrationBackup[],
      ownershipMigrationAcknowledgments: [...new Set(acknowledgments as string[])],
      srgWorkbookReviewDecisions: mergeSrgWorkbookReviewDecisions(reviewDecisions as SrgWorkbookReviewDecision[]),
      ...(typeof source.srgCatalogLastCheckedAt === 'string' ? { srgCatalogLastCheckedAt: source.srgCatalogLastCheckedAt } : {}),
    };
    if (!validateVault(migrated)) throw new Error('Schema v10 backup could not be upgraded safely.');
    return migrated;
  }
  if (schemaVersion === 9) {
    if (!source.catalog || typeof source.catalog !== 'object' || Array.isArray(source.catalog)) throw new Error('Schema v9 backup is invalid.');
    const sourceCatalog = source.catalog as Catalog;
    const catalogErrors = validateCatalog(sourceCatalog);
    if (catalogErrors.length) throw new Error(`Schema v9 backup is invalid: ${catalogErrors.join(' ')}`);
    const ownershipBackups = source.ownershipMigrationBackups ?? [];
    const acknowledgments = source.ownershipMigrationAcknowledgments ?? [];
    const reviewDecisions = source.srgWorkbookReviewDecisions ?? [];
    const catalogBackups = source.catalogMigrationBackups ?? [];
    if (!Array.isArray(ownershipBackups) || !Array.isArray(acknowledgments) || !acknowledgments.every((id) => typeof id === 'string')
      || !validateSrgWorkbookReviewDecisions(reviewDecisions) || !validateCatalogMigrationBackups(catalogBackups)) {
      throw new Error('Schema v9 backup is invalid: migration or review metadata is malformed.');
    }
    const timestamp = new Date().toISOString();
    const corrected = applySrgNoTitleExceptions(sourceCatalog, catalogBackups, 9, timestamp);
    const migrated: VaultData = {
      schemaVersion: CURRENT_SCHEMA_VERSION, updatedAt: timestamp, catalog: corrected.catalog,
      ownershipMigrationBackups: ownershipBackups as OwnershipMigrationBackup[],
      catalogMigrationBackups: corrected.migrationBackups,
      ownershipMigrationAcknowledgments: [...new Set(acknowledgments as string[])],
      srgWorkbookReviewDecisions: mergeSrgWorkbookReviewDecisions(reviewDecisions as SrgWorkbookReviewDecision[]),
      ...(typeof source.srgCatalogLastCheckedAt === 'string' ? { srgCatalogLastCheckedAt: source.srgCatalogLastCheckedAt } : {}),
    };
    const errors = validateCatalog(migrated.catalog);
    if (errors.length) throw new Error(`Migration failed: ${errors.join(' ')}`);
    return migrated;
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
  if (source.ownershipMigrationAcknowledgments !== undefined && (!Array.isArray(source.ownershipMigrationAcknowledgments) || !source.ownershipMigrationAcknowledgments.every((id) => typeof id === 'string'))) throw new Error('Migration failed: ownership migration acknowledgments are malformed.');
  if (source.srgWorkbookReviewDecisions !== undefined && !validateSrgWorkbookReviewDecisions(source.srgWorkbookReviewDecisions)) throw new Error('Migration failed: Super Rare Games workbook review decisions are malformed.');
  if (source.srgCatalogLastCheckedAt !== undefined && (typeof source.srgCatalogLastCheckedAt !== 'string' || Number.isNaN(Date.parse(source.srgCatalogLastCheckedAt)))) throw new Error('Migration failed: Super Rare Games catalog check timestamp is malformed.');
  const backups = Array.isArray(source.ownershipMigrationBackups) ? source.ownershipMigrationBackups as OwnershipMigrationBackup[] : [];
  for (const backup of backups) {
    if (!backup || typeof backup.id !== 'string' || !Number.isInteger(backup.sourceSchemaVersion) || typeof backup.migratedAt !== 'string'
      || !Array.isArray(backup.ownershipRecords) || !Array.isArray(backup.acquisitionRecords)
      || !Array.isArray(backup.ambiguousDuplicateOnlyCardIds) || !backup.ambiguousDuplicateOnlyCardIds.every((id) => typeof id === 'string')
      || !Array.isArray(backup.conflictingHoloCardIds) || !backup.conflictingHoloCardIds.every((id) => typeof id === 'string')) {
      throw new Error('Migration failed: an existing ownership migration backup is malformed.');
    }
  }
  const catalogMigrationBackups = source.catalogMigrationBackups === undefined ? [] : source.catalogMigrationBackups;
  if (!validateCatalogMigrationBackups(catalogMigrationBackups)) throw new Error('Migration failed: catalog migration backup is malformed.');
  const converted = convertLegacyOwnership(catalog, schemaVersion, timestamp, backups);
  const platformCatalog = ensureSrgPlatformCatalog(converted.catalog);
  const catalogCorrection = applySrgNoTitleExceptions(platformCatalog, catalogMigrationBackups, schemaVersion, timestamp);
  const migrated: VaultData = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    updatedAt: timestamp,
    catalog: catalogCorrection.catalog,
    ownershipMigrationBackups: converted.backups,
    catalogMigrationBackups: catalogCorrection.migrationBackups,
    ownershipMigrationAcknowledgments: [...new Set((source.ownershipMigrationAcknowledgments as string[] | undefined) ?? [])],
    srgWorkbookReviewDecisions: mergeSrgWorkbookReviewDecisions((source.srgWorkbookReviewDecisions as SrgWorkbookReviewDecision[] | undefined) ?? []),
    ...(source.srgCatalogLastCheckedAt ? { srgCatalogLastCheckedAt: source.srgCatalogLastCheckedAt as string } : {}),
  };
  const errors = validateCatalog(migrated.catalog);
  if (errors.length) throw new Error(`Migration failed: ${errors.join(' ')}`);
  return migrated;
}

export type CardStatus = 'owned' | 'missing';
export function cardStatus(cardId: string, inventory: Ownership[]): CardStatus {
  return inventory.some((item) => item.cardId === cardId && item.owned) ? 'owned' : 'missing';
}
/** Create a shopping checklist from required Missing entries in the current collection or set view. */
export function buildMissingChecklist(cards: CardDefinition[], sets: CardSet[], inventory: Ownership[]): string {
  const { ownedIds, holoOwnedIds } = indexOwnership(inventory);
  const groups = new Map<string, { title: string; entries: string[] }>();
  for (const card of cards) {
    if (card.countsTowardSetCompletion === false) continue;
    const set = sets.find((candidate) => candidate.id === card.setId);
    if (!set) continue;
    let group = groups.get(set.id);
    if (!group) {
      group = { title: decodeHtmlAmpersands(set.seriesId === SRG_SERIES_ID ? formatSrgReleaseLabel(set) : set.name), entries: [] };
      groups.set(set.id, group);
    }
    if (!ownedIds.has(card.id)) {
      const cardName = decodeHtmlAmpersands(card.name);
      const label = card.number === 'Title' ? 'Title Card'
        : cardName === `Card ${card.number}` ? `Card #${card.number}`
          : `#${card.number} — ${cardName}`;
      group.entries.push(`[ ] ${label}`);
    }
    if (isSrgHoloEligible(card, sets) && !holoOwnedIds.has(card.id)) {
      group.entries.push(`[ ] Card #${card.number} Holo`);
    }
  }
  const sections = [...groups.values()].filter((group) => group.entries.length)
    .map((group) => `## ${group.title}\n${group.entries.join('\n')}`);
  return sections.length ? `Collect Everything! — Missing checklist\n\n${sections.join('\n\n')}\n` : '';
}
export function completionFromOwnedIds(cards: CardDefinition[], owned: ReadonlySet<string>) {
  let total = 0;
  let ownedCount = 0;
  for (const card of cards) {
    if (card.countsTowardSetCompletion === false) continue;
    total += 1;
    if (owned.has(card.id)) ownedCount += 1;
  }
  return { owned: ownedCount, total, percent: total ? Math.round(ownedCount / total * 100) : 0 };
}
export function completion(cards: CardDefinition[], inventory: Ownership[]) {
  return completionFromOwnedIds(cards, indexOwnership(inventory).ownedIds);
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
  const { ownedIds, holoOwnedIds } = indexOwnership(inventory);
  const standard = completionFromOwnedIds(cards, ownedIds);
  const holoCards = cards.filter((card) => card.countsTowardSetCompletion !== false && isSrgHoloEligible(card, sets));
  const holoOwned = holoCards.filter((card) => holoOwnedIds.has(card.id)).length;
  const total = standard.total + holoCards.length;
  const owned = standard.owned + holoOwned;
  return { owned, total, percent: total ? Math.round(owned / total * 100) : 0, holoOwned, holoTotal: holoCards.length };
}
export function getTrackedCards(catalog: Pick<Catalog, 'sets' | 'cards'>): CardDefinition[] {
  const sets = new Map(catalog.sets.map((set) => [set.id, set]));
  const included = (setId: string) => {
    let current = sets.get(setId);
    const visited = new Set<string>();
    while (current && !visited.has(current.id)) {
      if (!current.tracked || current.archived) return false;
      visited.add(current.id);
      current = current.parentSetId ? sets.get(current.parentSetId) : undefined;
    }
    return !!sets.get(setId);
  };
  return catalog.cards.filter((card) => included(card.setId));
}
export function getCardsInSet(catalog: Pick<Catalog, 'sets' | 'cards'>, selectedSetId: string, trackedOnly = true): CardDefinition[] {
  const setsById = new Map(catalog.sets.map((set) => [set.id, set]));
  const selected = setsById.get(selectedSetId);
  if (!selected) return [];
  const belongs = (set: CardSet) => {
    let current: CardSet | undefined = set;
    const visited = new Set<string>();
    while (current && !visited.has(current.id)) {
      if (current.id === selectedSetId) return true;
      visited.add(current.id);
      current = current.parentSetId ? setsById.get(current.parentSetId) : undefined;
    }
    return false;
  };
  return catalog.cards.filter((card) => {
    const set = setsById.get(card.setId);
    if (!set || !belongs(set)) return false;
    if (!trackedOnly) return true;
    let current: CardSet | undefined = set;
    const visited = new Set<string>();
    while (current && !visited.has(current.id)) {
      if (!current.tracked || current.archived) return false;
      visited.add(current.id);
      current = current.parentSetId ? setsById.get(current.parentSetId) : undefined;
    }
    return true;
  });
}
const cardNumberCollator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
export function sortCardsByNumber(cards: CardDefinition[]): CardDefinition[] {
  return [...cards].sort((left, right) => cardNumberCollator.compare(left.number, right.number) || left.id.localeCompare(right.id));
}
export function sortSrgReleaseSets(sets: CardSet[]): CardSet[] {
  const catalogOrder = new Map(sets.map((set, index) => [set.id, index]));
  return [...sets].sort((left, right) => {
    const leftNumber = normalizeSrgReleaseNumber(left.releaseNumber);
    const rightNumber = normalizeSrgReleaseNumber(right.releaseNumber);
    const byRelease = leftNumber && rightNumber ? cardNumberCollator.compare(leftNumber, rightNumber)
      : leftNumber ? -1
        : rightNumber ? 1
          : (left.sourceRow ?? Number.MAX_SAFE_INTEGER) - (right.sourceRow ?? Number.MAX_SAFE_INTEGER);
    return byRelease || (catalogOrder.get(left.id) ?? 0) - (catalogOrder.get(right.id) ?? 0);
  });
}
export function sortSrgCards(cards: CardDefinition[], sets: CardSet[]): CardDefinition[] {
  const setById = new Map(sets.map((set) => [set.id, set]));
  const setCatalogOrder = new Map(sets.map((set, index) => [set.id, index]));
  const slotOrder = (card: CardDefinition) => card.slot === 'title' || card.number.toLowerCase() === 'title' ? 0 : Number(card.number) || 99;
  return [...cards].sort((left, right) => {
    const leftSet = setById.get(left.setId);
    const rightSet = setById.get(right.setId);
    const leftNumber = normalizeSrgReleaseNumber(leftSet?.releaseNumber ?? left.releaseNumber ?? '999');
    const rightNumber = normalizeSrgReleaseNumber(rightSet?.releaseNumber ?? right.releaseNumber ?? '999');
    const byRelease = leftNumber && rightNumber ? cardNumberCollator.compare(leftNumber, rightNumber)
      : leftNumber ? (rightSet?.sourceRow === undefined ? -1 : 1)
        : rightNumber ? (leftSet?.sourceRow === undefined ? 1 : -1)
          : (leftSet?.sourceRow ?? left.releaseSourceRow ?? Number.MAX_SAFE_INTEGER) - (rightSet?.sourceRow ?? right.releaseSourceRow ?? Number.MAX_SAFE_INTEGER);
    const bySetOrder = (setCatalogOrder.get(left.setId) ?? Number.MAX_SAFE_INTEGER) - (setCatalogOrder.get(right.setId) ?? Number.MAX_SAFE_INTEGER);
    return byRelease
      || bySetOrder
      || slotOrder(left) - slotOrder(right)
      || left.id.localeCompare(right.id);
  });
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

export type MtgCardFilterFacets = { rarity?: string; colorIdentity?: string; treatment?: string; associatedGame?: string; productAssociation?: string };
export const MTG_COLORLESS_FILTER_VALUE = '__colorless__';
export type CardFilterFacets = { character?: string; sport?: string; holo?: 'all' | 'owned' | 'missing'; mtg?: MtgCardFilterFacets };
export function filterCards(cards: CardDefinition[], inventory: Ownership[], filter: CardStatus | 'all', query = '', facets: CardFilterFacets = {}, sets: CardSet[] = [], suppliedOwnershipLookup?: OwnershipLookup): CardDefinition[] {
  const normalized = query.trim().toLowerCase();
  const needsOwnership = filter !== 'all' || (!!facets.holo && facets.holo !== 'all');
  const ownershipLookup = needsOwnership ? suppliedOwnershipLookup ?? indexOwnership(inventory) : undefined;
  const ownedIds = filter === 'all' ? undefined : ownershipLookup?.ownedIds;
  const holoOwnedIds = facets.holo && facets.holo !== 'all' ? ownershipLookup?.holoOwnedIds : undefined;
  return cards.filter((card) => (filter === 'all' || (ownedIds?.has(card.id) ? 'owned' : 'missing') === filter)
    && (!normalized || decodeHtmlAmpersands(`${card.name} ${card.number} ${card.character ?? ''} ${card.sport ?? ''} ${card.rarity ?? ''} ${card.category ?? ''} ${card.releaseName ?? ''} ${card.releaseNumber ?? ''} ${card.bonusLabel ?? ''} ${card.mtg?.setCode ?? ''} ${card.mtg?.setName ?? ''} ${card.mtg?.collectorNumber ?? ''} ${card.mtg?.canonicalName ?? ''} ${card.mtg?.alternateName ?? ''} ${card.mtg?.typeLine ?? ''} ${card.mtg?.colorIdentity.join(' ') ?? ''} ${card.mtg?.treatments.join(' ') ?? ''} ${card.mtg?.associatedGames?.join(' ') ?? ''} ${card.mtg?.productAssociations?.join(' ') ?? ''}`).toLowerCase().includes(normalized))
    && (!facets.character || card.character === facets.character)
    && (!facets.sport || card.sport === facets.sport)
    && (!facets.mtg?.rarity || card.rarity === facets.mtg.rarity)
    && (!facets.mtg?.colorIdentity || (facets.mtg.colorIdentity === MTG_COLORLESS_FILTER_VALUE
      ? (card.mtg?.colorIdentity ?? []).length === 0
      : (card.mtg?.colorIdentity ?? []).join('') === facets.mtg.colorIdentity))
    && (!facets.mtg?.treatment || card.mtg?.treatments.includes(facets.mtg.treatment))
    && (!facets.mtg?.associatedGame || card.mtg?.associatedGames?.includes(facets.mtg.associatedGame))
    && (!facets.mtg?.productAssociation || card.mtg?.productAssociations?.includes(facets.mtg.productAssociation))
    && (!facets.holo || facets.holo === 'all' || (isSrgHoloEligible(card, sets) && (holoOwnedIds?.has(card.id) ? 'owned' : 'missing') === facets.holo)));
}

export type InventoryImportValidation = { updates: Ownership[]; errors: string[]; ambiguousDuplicateOnlyCardIds: string[]; legacyRecords: LegacyOwnershipRecord[] };
export function validateInventoryRows(rows: Record<string, string>[], cards: CardDefinition[], variants: CardVariant[] = [], sets: CardSet[] = []): InventoryImportValidation {
  const errors: string[] = []; const known = new Set(cards.map((card) => card.id));
  const aggregates = new Map<string, { owned: boolean; ownedFinish?: OwnershipFinish; holo?: boolean; updatedAt: string; personal: number; duplicates: number; legacy: LegacyOwnershipRecord[] }>();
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
    const finish = row.owned_finish?.trim().toLowerCase();
    if (finish && finish !== 'normal' && finish !== 'foil') errors.push(`Row ${line} has an invalid owned finish; use normal or foil.`);
    else if (finish === 'normal' || finish === 'foil') existing.ownedFinish = finish;
    const card = cardsById.get(row.card_id);
    const eligibilitySets = sets.length ? sets : [
      { id: SRG_SET_ID, seriesId: SRG_SERIES_ID, name: 'Nintendo Switch', tracked: true, platformId: 'nintendo-switch' as const, setKind: 'platform' as const },
      { id: SRG_SWITCH2_SET_ID, seriesId: SRG_SERIES_ID, name: 'Nintendo Switch 2', tracked: true, platformId: 'nintendo-switch-2' as const, setKind: 'platform' as const },
    ];
    const eligibleHoloCard = !!card && isSrgHoloEligible(card, eligibilitySets);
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
    ...(record.ownedFinish ? { ownedFinish: record.ownedFinish } : {}),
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
