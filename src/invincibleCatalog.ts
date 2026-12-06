import { validateCatalog, type CardDefinition, type Franchise, type Publisher, type Series, type VaultData } from './domain';

export const INVINCIBLE_SERIES_ID = 'series:invincible-keepsake';
export const INVINCIBLE_SEASON_1_SET_ID = 'set:invincible-keepsake:season-1';
export const INVINCIBLE_SEASON_2_SET_ID = 'set:invincible-keepsake:season-2';

const SOURCE = 'Keepsake official Invincible card checklists';
const PUBLISHER: Publisher = { id: 'publisher:keepsake', name: 'Keepsake Cards' };
const FRANCHISE: Franchise = { id: 'franchise:invincible', publisherId: PUBLISHER.id, name: 'Invincible' };
const SERIES: Series = {
  id: INVINCIBLE_SERIES_ID,
  franchiseId: FRANCHISE.id,
  name: 'Invincible',
  category: 'cards',
  collectionType: 'Keepsake trading cards',
};

export type InvincibleCatalogSet = {
  id: string;
  name: string;
  cardCount: number;
  productUrl: string;
  checklistUrl: string;
  trackedByDefault: true;
};

export type InvincibleCatalogCard = {
  setId: string;
  number: string;
  name: string;
  cardType: string;
};

export type InvincibleCatalogUpdate = {
  schemaVersion: 1;
  source: typeof SOURCE;
  publisher: typeof PUBLISHER;
  franchise: typeof FRANCHISE;
  series: typeof SERIES;
  sets: InvincibleCatalogSet[];
  cards: InvincibleCatalogCard[];
  imageNote: string;
};

export type InvincibleCatalogUpdatePlan = {
  setsToAdd: number;
  cardsToAdd: number;
  conflicts: string[];
  hasChanges: boolean;
};

const EXPECTED_SETS: Omit<InvincibleCatalogSet, 'productUrl' | 'checklistUrl'>[] = [
  { id: INVINCIBLE_SEASON_1_SET_ID, name: 'Season 1', cardCount: 601, trackedByDefault: true },
  { id: INVINCIBLE_SEASON_2_SET_ID, name: 'Season 2', cardCount: 608, trackedByDefault: true },
];
const CARD_SOURCE_NOTE = 'Name, number, and card type are from Keepsake’s official checklist. Parallel print variations are not separate collectibles.';
const IMAGE_NOTE = 'The official checklists do not provide verified individual card-face images. Product images are not used as substitutes; missing images use the app placeholder.';

function sameRecord(actual: unknown, expected: unknown) { return JSON.stringify(actual) === JSON.stringify(expected); }

function slug(value: string) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'unnumbered';
}

export function invincibleCardId(setId: string, number: string, name: string): string {
  // The printed/checklist number is unique in both seasons except AUTO; those
  // six autograph entries need the signer/card name to form a stable ID.
  const suffix = number.toUpperCase() === 'AUTO' ? `:${slug(name)}` : '';
  return `card:${setId}:${slug(number)}${suffix}`;
}

function validHttpsUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
}

export function parseInvincibleCatalogUpdate(value: unknown): InvincibleCatalogUpdate {
  if (!value || typeof value !== 'object') throw new Error('Invincible catalog must be a JSON object.');
  const update = value as Partial<InvincibleCatalogUpdate>;
  if (update.schemaVersion !== 1 || update.source !== SOURCE
    || !sameRecord(update.publisher, PUBLISHER) || !sameRecord(update.franchise, FRANCHISE)
    || !sameRecord(update.series, SERIES) || !Array.isArray(update.sets) || !Array.isArray(update.cards)
    || update.sets.length !== EXPECTED_SETS.length || typeof update.imageNote !== 'string' || update.imageNote !== IMAGE_NOTE) {
    throw new Error('Invincible catalog has an unsupported source or format.');
  }

  const expectedById = new Map(EXPECTED_SETS.map((set) => [set.id, set]));
  const setsById = new Map<string, InvincibleCatalogSet>();
  for (const set of update.sets) {
    const expected = expectedById.get(set?.id ?? '');
    if (!expected || set?.name !== expected.name || set.cardCount !== expected.cardCount || set.trackedByDefault !== true
      || !validHttpsUrl(set.productUrl) || !validHttpsUrl(set.checklistUrl)
      || !set.productUrl.startsWith('https://keepsaketradingcards.com/products/'))
      throw new Error(`Invincible set ${set?.name ?? '(unknown)'} failed source validation.`);
    if (setsById.has(set.id)) throw new Error(`Invincible catalog repeats set ${set.id}.`);
    setsById.set(set.id, set);
  }
  if (EXPECTED_SETS.some((set) => !setsById.has(set.id))) throw new Error('Invincible catalog is missing a verified season.');

  const rowsBySet = new Map([...setsById.keys()].map((id) => [id, 0]));
  const identities = new Set<string>();
  const numbersBySet = new Map([...setsById.keys()].map((id) => [id, new Map<string, Set<string>>() ]));
  for (const card of update.cards) {
    if (!card || !rowsBySet.has(card.setId) || typeof card.number !== 'string' || !card.number.trim()
      || card.number !== card.number.trim() || typeof card.name !== 'string' || !card.name.trim()
      || typeof card.cardType !== 'string' || !card.cardType.trim()) {
      throw new Error('Invincible catalog contains a card with an invalid identity, name, or type.');
    }
    const id = invincibleCardId(card.setId, card.number, card.name);
    if (identities.has(id)) throw new Error(`Invincible catalog repeats card identity ${id}.`);
    identities.add(id);
    rowsBySet.set(card.setId, rowsBySet.get(card.setId)! + 1);
    const namesForNumber = numbersBySet.get(card.setId)!;
    const names = namesForNumber.get(card.number) ?? new Set<string>();
    if (names.has(card.name)) throw new Error(`Invincible set ${card.setId} repeats ${card.number} · ${card.name}.`);
    names.add(card.name);
    namesForNumber.set(card.number, names);
  }

  for (const [setId, set] of setsById) {
    if (rowsBySet.get(setId) !== set.cardCount) throw new Error(`Invincible set ${set.name} has ${rowsBySet.get(setId)} rows; expected ${set.cardCount}.`);
    const numberMap = numbersBySet.get(setId)!;
    const numericNumbers = new Set([...numberMap.keys()].filter((number) => /^\d+$/.test(number)));
    if (numericNumbers.size !== 600 || Array.from({ length: 600 }, (_, index) => String(index + 1)).some((number) => !numericNumbers.has(number))) {
      throw new Error(`Invincible set ${set.name} must contain every numbered checklist entry from 1 through 600.`);
    }
    const textNumbers = [...numberMap.keys()].filter((number) => !/^\d+$/.test(number)).sort();
    const expectedTextNumbers = (setId === INVINCIBLE_SEASON_1_SET_ID ? ['Comic #1'] : ['3D-1', 'AUTO', 'Comic #1']).sort();
    if (!sameRecord(textNumbers, expectedTextNumbers)) throw new Error(`Invincible set ${set.name} has unexpected nonnumeric card numbers.`);
    for (const [number, names] of numbersBySet.get(setId)!) {
      if (names.size > 1 && number !== 'AUTO') throw new Error(`Invincible set ${set.name} repeats unexpected card number ${number}.`);
    }
  }
  if (numbersBySet.get(INVINCIBLE_SEASON_2_SET_ID)!.get('AUTO')?.size !== 6) {
    throw new Error('Season 2 must contain all six separately named AUTO checklist entries.');
  }
  return update as InvincibleCatalogUpdate;
}

export function planInvincibleCatalogUpdate(vault: VaultData, update: InvincibleCatalogUpdate): InvincibleCatalogUpdatePlan {
  const conflicts: string[] = [];
  const checkParent = (records: { id: string }[], expected: { id: string }, label: string) => {
    const existing = records.find((record) => record.id === expected.id);
    if (existing && !sameRecord(existing, expected)) conflicts.push(`${label} ${expected.id} already exists with different identity details.`);
  };
  checkParent(vault.catalog.publishers, PUBLISHER, 'Publisher');
  checkParent(vault.catalog.franchises, FRANCHISE, 'Franchise');
  const existingSeries = vault.catalog.series.find((series) => series.id === SERIES.id);
  if (existingSeries && (existingSeries.franchiseId !== SERIES.franchiseId || existingSeries.category !== SERIES.category
    || existingSeries.name !== SERIES.name || existingSeries.collectionType !== SERIES.collectionType)) {
    conflicts.push(`Series ${SERIES.id} already exists with different identity details.`);
  }

  const sets = new Map(vault.catalog.sets.map((set) => [set.id, set]));
  const cards = new Map(vault.catalog.cards.map((card) => [card.id, card]));
  let setsToAdd = 0;
  let cardsToAdd = 0;
  for (const sourceSet of update.sets) {
    const currentSet = sets.get(sourceSet.id);
    if (!currentSet) setsToAdd++;
    else if (currentSet.seriesId !== SERIES.id || currentSet.name !== sourceSet.name) conflicts.push(`Set ${sourceSet.id} already exists with different identity details.`);
    const expectedIds = new Set(update.cards.filter((card) => card.setId === sourceSet.id).map((card) => invincibleCardId(card.setId, card.number, card.name)));
    const localCards = vault.catalog.cards.filter((card) => card.setId === sourceSet.id);
    if (localCards.some((card) => !expectedIds.has(card.id))) conflicts.push(`Set ${sourceSet.name} has local records missing from the official checklist; review before applying.`);
    for (const entry of update.cards.filter((card) => card.setId === sourceSet.id)) {
      const id = invincibleCardId(entry.setId, entry.number, entry.name);
      const current = cards.get(id);
      if (!current) cardsToAdd++;
      else if (current.setId !== sourceSet.id || current.number !== entry.number) conflicts.push(`Card ${id} already belongs to a different identity.`);
    }
  }
  return { setsToAdd, cardsToAdd, conflicts, hasChanges: setsToAdd + cardsToAdd > 0 };
}

export function applyInvincibleCatalogUpdate(vault: VaultData, update: InvincibleCatalogUpdate): VaultData {
  const plan = planInvincibleCatalogUpdate(vault, update);
  if (plan.conflicts.length) throw new Error(`Invincible catalog update paused for review: ${plan.conflicts.join(' ')}`);
  const publishers = new Map(vault.catalog.publishers.map((record) => [record.id, record]));
  const franchises = new Map(vault.catalog.franchises.map((record) => [record.id, record]));
  const series = new Map(vault.catalog.series.map((record) => [record.id, record]));
  const sets = new Map(vault.catalog.sets.map((record) => [record.id, record]));
  const cards = new Map(vault.catalog.cards.map((record) => [record.id, record]));
  publishers.set(PUBLISHER.id, publishers.get(PUBLISHER.id) ?? PUBLISHER);
  franchises.set(FRANCHISE.id, franchises.get(FRANCHISE.id) ?? FRANCHISE);
  series.set(SERIES.id, { ...(series.get(SERIES.id) ?? {}), ...SERIES });

  for (const sourceSet of update.sets) {
    const current = sets.get(sourceSet.id);
    sets.set(sourceSet.id, {
      ...(current ?? {}), id: sourceSet.id, seriesId: SERIES.id, name: sourceSet.name,
      expectedCardCount: sourceSet.cardCount, tracked: current?.tracked ?? sourceSet.trackedByDefault,
      sourceUrl: current?.sourceUrl ?? sourceSet.checklistUrl, sourceVerification: current?.sourceVerification ?? 'official',
    });
  }

  for (const entry of update.cards) {
    const id = invincibleCardId(entry.setId, entry.number, entry.name);
    const current = cards.get(id);
    const definition: CardDefinition = {
      id, setId: entry.setId, number: entry.number, name: entry.name,
      category: entry.cardType, sourceNote: CARD_SOURCE_NOTE,
    };
    cards.set(id, current ? {
      ...definition, ...current, id, setId: entry.setId, number: entry.number,
      name: current.name.trim() ? current.name : entry.name,
      category: current.category ?? entry.cardType,
      sourceNote: current.sourceNote ?? CARD_SOURCE_NOTE,
    } : definition);
  }

  const result: VaultData = {
    ...vault,
    updatedAt: new Date().toISOString(),
    catalog: {
      ...vault.catalog,
      publishers: [...publishers.values()], franchises: [...franchises.values()],
      series: [...series.values()], sets: [...sets.values()], cards: [...cards.values()],
      // No images were verified and no ownership rows are created by this import.
      variants: vault.catalog.variants,
      ownership: vault.catalog.ownership,
    },
  };
  const errors = validateCatalog(result.catalog);
  if (errors.length) throw new Error(`Invincible catalog update failed validation: ${errors.join(' ')}`);
  return result;
}
