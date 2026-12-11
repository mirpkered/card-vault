import { validateCatalog, type CardVariant, type Series, type VaultData } from './domain';

const SOURCE = 'TCGdex English card database';
const API_BASE_URL = 'https://api.tcgdex.net/v2/en';
const SERIES: Series = {
  id: 'series:pokemon-tcg-english', name: 'Pokémon TCG', category: 'cards',
  releaseYear: 1999, collectionType: 'English numbered expansion checklist',
};

const SET_SPECS = [
  { apiId: 'base1', id: 'set:pokemon-tcg:base-set', name: 'Base Set', cardCount: 102, releaseDate: '1999-01-09', checklistUrl: 'https://pktcg.app/series/base-set/' },
  { apiId: 'base2', id: 'set:pokemon-tcg:jungle', name: 'Jungle', cardCount: 64, releaseDate: '1999-06-16', checklistUrl: 'https://pktcg.app/series/jungle/' },
  { apiId: 'base3', id: 'set:pokemon-tcg:fossil', name: 'Fossil', cardCount: 62, releaseDate: '1999-10-10', checklistUrl: 'https://pktcg.app/series/fossil/' },
] as const;

export type PokemonCatalogSet = {
  apiId: string;
  id: string;
  name: string;
  cardCount: number;
  releaseDate: string;
  checklistUrl: string;
  sourceUrl: string;
  trackedByDefault: boolean;
};

export type PokemonCatalogCard = {
  apiId: string;
  id: string;
  setId: string;
  number: string;
  name: string;
  rarity: string;
  imageUrl: string | null;
  sourceUrl: string;
};

export type PokemonCatalogUpdate = {
  schemaVersion: 1;
  source: typeof SOURCE;
  cataloguedAt: string;
  apiBaseUrl: typeof API_BASE_URL;
  series: Series;
  sets: PokemonCatalogSet[];
  cards: PokemonCatalogCard[];
  imageRightsNote: string;
};

export type PokemonCatalogUpdatePlan = {
  setsToAdd: number;
  cardsToAdd: number;
  imagesToAdd: number;
  conflicts: string[];
  hasChanges: boolean;
};

export function pokemonCardId(setId: string, number: string) {
  const localNumber = number.split('/', 1)[0];
  return `card:${setId}:${localNumber.padStart(3, '0')}`;
}

function sameRecord(actual: unknown, expected: unknown) {
  return JSON.stringify(actual) === JSON.stringify(expected);
}

function isSafeUrl(value: string, hostname: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === hostname;
  } catch { return false; }
}

export function parsePokemonCatalogUpdate(value: unknown): PokemonCatalogUpdate {
  if (!value || typeof value !== 'object') throw new Error('Pokémon catalog update must be a JSON object.');
  const update = value as Partial<PokemonCatalogUpdate>;
  const expectedSets = SET_SPECS.map((set) => ({
    ...set,
    sourceUrl: `${API_BASE_URL}/sets/${set.apiId}`,
    trackedByDefault: true,
  }));
  const expectedCards = SET_SPECS.reduce((sum, set) => sum + set.cardCount, 0);
  if (update.schemaVersion !== 1 || update.source !== SOURCE || update.apiBaseUrl !== API_BASE_URL
    || !Number.isFinite(Date.parse(update.cataloguedAt ?? '')) || !sameRecord(update.series, SERIES)
    || !Array.isArray(update.sets) || !sameRecord(update.sets, expectedSets)
    || !Array.isArray(update.cards) || update.cards.length !== expectedCards
    || typeof update.imageRightsNote !== 'string' || !update.imageRightsNote.includes('not a license')) {
    throw new Error('Pokémon catalog has an unsupported source or incomplete set metadata.');
  }

  const setsById = new Map<string, (typeof expectedSets)[number]>(expectedSets.map((set) => [set.id, set]));
  const apiIds = new Set<string>();
  const cardIds = new Set<string>();
  const numbers = new Set<string>();
  const countsBySet = new Map<string, number>();
  for (const card of update.cards) {
    const set = card && setsById.get(card.setId);
    const match = typeof card?.number === 'string' ? card.number.match(/^(\d+)\/(\d+)$/) : null;
    const number = match ? Number(match[1]) : 0;
    if (!card || !set || !match || Number(match[2]) !== set.cardCount || number < 1 || number > set.cardCount
      || card.id !== pokemonCardId(set.id, card.number) || card.apiId !== `${set.apiId}-${number}`
      || typeof card.name !== 'string' || !card.name.trim() || card.name !== card.name.trim()
      || typeof card.rarity !== 'string' || !card.rarity.trim()
      || (card.imageUrl !== null && (!isSafeUrl(card.imageUrl, 'assets.tcgdex.net')
        || card.imageUrl !== `https://assets.tcgdex.net/en/base/${set.apiId}/${number}/high.webp`))
      || card.sourceUrl !== `${API_BASE_URL}/cards/${set.apiId}-${number}`) {
      throw new Error(`Pokémon catalog contains invalid card identity or source at ${card?.id ?? '(unknown)'}.`);
    }
    const setNumber = `${set.id}:${number}`;
    if (apiIds.has(card.apiId) || cardIds.has(card.id) || numbers.has(setNumber)) {
      throw new Error(`Pokémon catalog repeats card ${card.id}.`);
    }
    apiIds.add(card.apiId);
    cardIds.add(card.id);
    numbers.add(setNumber);
    countsBySet.set(set.id, (countsBySet.get(set.id) ?? 0) + 1);
  }

  for (const set of expectedSets) {
    if (countsBySet.get(set.id) !== set.cardCount) throw new Error(`${set.name} is missing catalog entries.`);
    for (let number = 1; number <= set.cardCount; number++) {
      if (!numbers.has(`${set.id}:${number}`)) throw new Error(`${set.name} is missing card ${number}/${set.cardCount}.`);
    }
  }
  return update as PokemonCatalogUpdate;
}

export function planPokemonCatalogUpdate(vault: VaultData, update: PokemonCatalogUpdate): PokemonCatalogUpdatePlan {
  const conflicts: string[] = [];
  const currentSeries = vault.catalog.series.find((series) => series.id === SERIES.id);
  if (currentSeries && !sameRecord(currentSeries, SERIES)) conflicts.push('The Pokémon TCG collection ID already has different collection details.');

  const setsById = new Map(vault.catalog.sets.map((set) => [set.id, set]));
  const cardsById = new Map(vault.catalog.cards.map((card) => [card.id, card]));
  const variantsById = new Map(vault.catalog.variants.map((variant) => [variant.id, variant]));
  let setsToAdd = 0;
  let cardsToAdd = 0;
  let imagesToAdd = 0;

  for (const sourceSet of update.sets) {
    const currentSet = setsById.get(sourceSet.id);
    if (!currentSet) setsToAdd++;
    else if (currentSet.seriesId !== SERIES.id || currentSet.name !== sourceSet.name
      || currentSet.expectedCardCount !== sourceSet.cardCount) {
      conflicts.push(`${sourceSet.name} already exists with different set details.`);
    }
  }

  for (const entry of update.cards) {
    const current = cardsById.get(entry.id);
    if (!current) cardsToAdd++;
    else if (current.setId !== entry.setId || current.number !== entry.number) {
      conflicts.push(`Card ${entry.id} already belongs to a different set or number.`);
    }
    if (!entry.imageUrl) continue;
    const variantId = `${entry.id}:tcgdex`;
    const variant = variantsById.get(variantId);
    if (!variant) imagesToAdd++;
    else if (variant.cardId !== entry.id) conflicts.push(`Image record ${variantId} belongs to a different card.`);
    else if (!variant.imageUrls.some((image) => image.url === entry.imageUrl)) imagesToAdd++;
  }

  return {
    setsToAdd, cardsToAdd, imagesToAdd, conflicts,
    hasChanges: !currentSeries || setsToAdd + cardsToAdd + imagesToAdd > 0,
  };
}

export function applyPokemonCatalogUpdate(vault: VaultData, update: PokemonCatalogUpdate): VaultData {
  const plan = planPokemonCatalogUpdate(vault, update);
  if (plan.conflicts.length) throw new Error(`Pokémon catalog update paused for review: ${plan.conflicts.join(' ')}`);

  const series = new Map(vault.catalog.series.map((item) => [item.id, item]));
  const sets = new Map(vault.catalog.sets.map((item) => [item.id, item]));
  const cards = new Map(vault.catalog.cards.map((item) => [item.id, item]));
  const variants = new Map(vault.catalog.variants.map((item) => [item.id, item]));
  series.set(SERIES.id, currentOrDefault(series.get(SERIES.id), SERIES));

  for (const entry of update.sets) {
    const current = sets.get(entry.id);
    sets.set(entry.id, {
      ...(current ?? {}), id: entry.id, seriesId: SERIES.id, name: entry.name,
      expectedCardCount: entry.cardCount, releaseDate: entry.releaseDate,
      sourceUrl: entry.sourceUrl, sourceVerification: 'review',
      tracked: current?.tracked ?? entry.trackedByDefault,
    });
  }

  const verifiedAt = update.cataloguedAt;
  for (const entry of update.cards) {
    const current = cards.get(entry.id);
    const sourceNote = `TCGdex English card ID ${entry.apiId}. This record tracks the numbered checklist card; edition and print-run variations are not separate ownership entries.`;
    cards.set(entry.id, current ? {
      ...current,
      name: current.name.trim() ? current.name : entry.name,
      rarity: current.rarity || entry.rarity,
      sourceNote: current.sourceNote || sourceNote,
      sourceUrls: current.sourceUrls?.length ? current.sourceUrls : [entry.sourceUrl],
    } : {
      id: entry.id, setId: entry.setId, number: entry.number, name: entry.name, rarity: entry.rarity,
      sourceNote, sourceUrls: [entry.sourceUrl],
    });

    if (!entry.imageUrl) continue;
    const variantId = `${entry.id}:tcgdex`;
    const currentVariant = variants.get(variantId);
    const imageUrls = [...(currentVariant?.imageUrls ?? [])];
    if (!imageUrls.some((image) => image.url === entry.imageUrl)) {
      imageUrls.push({ url: entry.imageUrl, source: 'verified-remote', verifiedAt });
    }
    variants.set(variantId, {
      id: variantId, cardId: entry.id, name: currentVariant?.name ?? 'Card scan', imageUrls,
      imageNote: 'Remote card scan from TCGdex. The database license does not grant image rights.',
    } satisfies CardVariant);
  }

  const result: VaultData = {
    ...vault,
    updatedAt: new Date().toISOString(),
    catalog: {
      ...vault.catalog,
      series: [...series.values()], sets: [...sets.values()], cards: [...cards.values()], variants: [...variants.values()],
      // Catalog updates never add, remove, or change private ownership records.
      ownership: vault.catalog.ownership,
    },
  };
  const errors = validateCatalog(result.catalog);
  if (errors.length) throw new Error(`Pokémon catalog failed vault validation: ${errors.join(' ')}`);
  return result;
}

function currentOrDefault<T>(current: T | undefined, fallback: T): T {
  return current ?? fallback;
}
