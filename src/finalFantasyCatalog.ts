import {
  fullArtBonusCard,
  fullArtBonusCardId,
  validateCatalog,
  type CardVariant,
  type CardSet,
  type Franchise,
  type Publisher,
  type Series,
  type VaultData,
} from './domain';

export type FinalFantasyCatalogSet = {
  id: string;
  seriesId: 'series:final-fantasy-tcg';
  name: string;
  cardCount: number;
  rarityScheme: string[];
  rarityCounts: Record<string, number>;
  trackedByDefault: boolean;
};
export type FinalFantasyVariantTreatment = 'normal' | 'foil' | 'full-art' | 'special';
export type FinalFantasyCatalogVariant = {
  treatment: FinalFantasyVariantTreatment;
  name: string;
  imageUrls: string[];
  imageNote?: string;
};
export type FinalFantasyCatalogCard = {
  id?: string;
  setId: string;
  number: string;
  name: string;
  rarity?: string;
  imageUrls: string[];
  variants: FinalFantasyCatalogVariant[];
  sourceUrls?: string[];
  sourceNote?: string;
};
export type FinalFantasyCatalogUpdate = {
  schemaVersion: 4;
  source: 'Square Enix official Card Browser';
  cataloguedAt: string;
  browserUrl: string;
  sourceCardCount: number;
  supplementalSourceUrls: string[];
  sets: FinalFantasyCatalogSet[];
  cards: FinalFantasyCatalogCard[];
};

export type FinalFantasyCatalogUpdatePlan = {
  recordsToAdd: number;
  setsToAdd: number;
  cardsToAdd: number;
  cardDetailsToFill: number;
  variantRecordsToAdd: number;
  variantDetailsToUpdate: number;
  imagesToAdd: number;
  conflicts: string[];
  hasChanges: boolean;
};

const SOURCE = 'Square Enix official Card Browser';
const BROWSER_URL = 'https://fftcg.square-enix-games.com/na/card-browser';
const SERIES_ID = 'series:final-fantasy-tcg';
const SET_NAMES = [
  'Opus I', 'Opus II', 'Opus III', 'Opus IV', 'Opus V', 'Opus VI', 'Opus VII',
  'Opus VIII', 'Opus IX', 'Opus X', 'Opus XI', 'Opus XII', 'Opus XIII', 'Opus XIV',
  'Crystal Dominion', 'Emissaries of Light', "Rebellion's Call", 'Resurgence of Power',
  'From Nightmares', 'Dawn of Heroes', 'Beyond Destiny', 'Hidden Hope', 'Hidden Trials',
  'Hidden Legends', 'Tears of the Planet', 'Gunslinger in the Abyss', 'Journey of Discovery',
  'Dreamlike Oceans', 'Blissful Eternity', 'Memories of Life', 'Boss Deck Chaos',
  'Boss Deck FFVII', 'Dissidia Collection Set', 'Legacy Collection',
];

const FINAL_FANTASY_SET_ORDER = new Map<string, number>(
  SET_NAMES.map((name, index) => [setId(name), index < 14 ? index : index + 100] as const),
);

function romanValue(value: string): number {
  const values: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  let total = 0;
  for (let index = 0; index < value.length; index++) {
    const current = values[value[index].toUpperCase()] ?? 0;
    const next = values[value[index + 1]?.toUpperCase()] ?? 0;
    total += current < next ? -current : current;
  }
  return total;
}

/** Sort FFTCG set-picker entries by the official catalog order, including future Opus releases. */
export function sortFinalFantasySets<T extends Pick<CardSet, 'id' | 'name'>>(sets: T[]): T[] {
  const order = (set: T): number => {
    const known = FINAL_FANTASY_SET_ORDER.get(set.id);
    if (known !== undefined) return known;
    const opus = /^Opus ([IVXLCDM]+)$/i.exec(set.name);
    if (opus) return romanValue(opus[1]) - 1;
    return SET_NAMES.length + 1000;
  };
  return sets.map((set, index) => ({ set, index, order: order(set) }))
    .sort((left, right) => left.order - right.order
      || (left.order >= SET_NAMES.length + 1000 ? left.set.name.localeCompare(right.set.name) : 0)
      || left.index - right.index)
    .map(({ set }) => set);
}

function slugify(value: string) {
  return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
function cardId(setId: string, number: string) { return `${setId}:${number}`; }
function catalogCardId(entry: FinalFantasyCatalogCard) { return entry.id ?? cardId(entry.setId, entry.number); }
function setId(name: string) { return `set:final-fantasy-tcg:${slugify(name)}`; }
function sameRecord(actual: unknown, expected: unknown) { return JSON.stringify(actual) === JSON.stringify(expected); }

function imageSource(url: string, cataloguedAt: string) {
  return { url, source: 'verified-remote' as const, verifiedAt: cataloguedAt };
}

export function finalFantasyVariantId(cardDefinitionId: string, treatment: FinalFantasyVariantTreatment, name?: string) {
  const suffix = treatment === 'special' && name ? `special:${slugify(name)}` : treatment;
  return `${cardDefinitionId}:fftcg:${suffix}`;
}

function imageFileName(url: string) { return new URL(url).pathname.split('/').pop() ?? ''; }

function isFullArtImage(url: string) {
  return /(?:_FL(?:_eg)?(?:_[0-9]+)?|_eg_FL(?:_[0-9]+)?|-fl(?:-eg)?)(?:\.(?:jpg|jpeg|png))$/i.test(imageFileName(url));
}

function deriveVariants(setName: string, cardNumber: string, imageUrls: string[]): FinalFantasyCatalogVariant[] {
  const normalImages = imageUrls.filter((url) => !isFullArtImage(url) && !/(?:_premium|_SP|_SS2|_ho)(?:_|\.|$)/i.test(imageFileName(url)));
  const primaryCode = cardNumber.split('/')[0];
  const primaryFile = primaryCode.toLowerCase();
  const normalUrl = normalImages.find((url) => {
    const file = imageFileName(url).toLowerCase();
    return file === `${primaryFile}_eg.jpg` || file === `${primaryFile}-eg.jpg` || file === `${primaryFile}.png`;
  }) ?? normalImages[0] ?? imageUrls[0];
  const premiumImages = imageUrls.filter((url) => /_premium(?:_eg)?\.(?:jpg|jpeg|png)$/i.test(imageFileName(url)) || /_eg_premium\.(?:jpg|jpeg|png)$/i.test(imageFileName(url)) || /_ho\.(?:jpg|jpeg|png)$/i.test(imageFileName(url)));
  const fullArtImages = imageUrls.filter(isFullArtImage);
  const isNoirTreatment = setName === 'Memories of Life' && cardNumber === '7-034L';
  const specialImages = imageUrls.filter((url) => /_(?:SP|SS2)(?:_|\.|$)/i.test(imageFileName(url)));
  return [
    { treatment: 'normal', name: 'Normal', imageUrls: [normalUrl] },
    {
      treatment: 'foil', name: 'Foil', imageUrls: premiumImages.length ? premiumImages : [normalUrl],
      ...(!premiumImages.length ? { imageNote: 'The foil finish is not visible in Square Enix’s available catalog image.' } : {}),
    },
    ...(fullArtImages.length && !isNoirTreatment ? [{ treatment: 'full-art' as const, name: 'Full Art', imageUrls: fullArtImages }] : []),
    ...(isNoirTreatment ? [{ treatment: 'special' as const, name: 'Noir', imageUrls: fullArtImages }] : []),
    ...(specialImages.length ? [{ treatment: 'special' as const, name: 'Special', imageUrls: specialImages }] : []),
  ];
}

function imageVariantRecord(cardId: string, variant: FinalFantasyCatalogVariant, cataloguedAt: string, ownerCardId = cardId): CardVariant {
  return {
    id: finalFantasyVariantId(cardId, variant.treatment, variant.name),
    cardId: ownerCardId,
    name: variant.name,
    treatment: variant.treatment,
    imageUrls: variant.imageUrls.map((url) => imageSource(url, cataloguedAt)),
    ...(variant.imageNote ? { imageNote: variant.imageNote } : {}),
  };
}

function starterSetName(number: string, sets: readonly Pick<FinalFantasyCatalogSet, 'name'>[] = SET_NAMES.map((name) => ({ name }))): string | null {
  const match = /^(\d{1,2})-\d{3}S$/.exec(number);
  if (!match) return null;
  return sets[Number(match[1]) - 1]?.name ?? null;
}

function romanNumber(value: string) {
  if (!/^(?=.)M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/i.test(value)) return 0;
  const values: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  let total = 0;
  for (let index = 0; index < value.length; index++) {
    const current = values[value[index].toUpperCase()];
    const next = values[value[index + 1]?.toUpperCase() ?? ''] ?? 0;
    total += current < next ? -current : current;
  }
  return total;
}

function validCatalogSetOrder(names: string[]) {
  const knownNumbered = SET_NAMES.slice(0, 30);
  const knownOther = SET_NAMES.slice(30);
  const additionalOpus = names.filter((name) => !SET_NAMES.includes(name));
  const additionalNumbers = additionalOpus.map((name) => {
    const match = /^Opus ([IVXLCDM]+)$/i.exec(name);
    return match ? romanNumber(match[1]) : 0;
  });
  const expectedOrder = [...knownNumbered, ...additionalOpus, ...knownOther];
  return JSON.stringify(names) === JSON.stringify(expectedOrder)
    && additionalNumbers.every((number, index) => number === 31 + index);
}

function isOfficialSourceUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && (
      (url.hostname === 'fftcg.square-enix-games.com' && (url.pathname === '/na/card-browser'
        || url.pathname === '/en/news/new-booster-and-starter-sets-rebellion-s-call-and-golbez-vs-cecil'
        || url.pathname === '/en/news/new-product-information-starter-set-2025-vol-1-vol-2'))
      || (url.hostname === 'www.square-enix-shop.com' && url.pathname === '/jp/ff-tcg/products/starter.html')
    );
  } catch { return false; }
}

export function parseFinalFantasyCatalogUpdate(value: unknown): FinalFantasyCatalogUpdate {
  if (!value || typeof value !== 'object') throw new Error('Final Fantasy catalog update must be a JSON object.');
  const update = value as Partial<FinalFantasyCatalogUpdate>;
  if (update.schemaVersion !== 4 || update.source !== SOURCE || update.browserUrl !== BROWSER_URL
    || !Number.isFinite(Date.parse(update.cataloguedAt ?? ''))
    || !Number.isInteger(update.sourceCardCount) || (update.sourceCardCount ?? 0) < 1
    || !Array.isArray(update.supplementalSourceUrls) || !update.supplementalSourceUrls.every((url) => typeof url === 'string' && isOfficialSourceUrl(url))
    || !Array.isArray(update.sets) || !Array.isArray(update.cards)) {
    throw new Error('Final Fantasy catalog update has an unsupported format or source.');
  }
  if (!validCatalogSetOrder(update.sets.map((set) => set?.name ?? ''))) {
    throw new Error('Final Fantasy catalog must contain the full official set list in source order.');
  }

  const entriesBySet = new Map<string, FinalFantasyCatalogCard[]>();
  const setNames = new Map<string, string>();
  const allCardIds = new Set<string>();
  for (const set of update.sets) {
    if (!set || set.id !== setId(set.name) || set.seriesId !== SERIES_ID
      || !Number.isInteger(set.cardCount) || set.cardCount < 1
      || !Array.isArray(set.rarityScheme) || !set.rarityScheme.every((rarity) => typeof rarity === 'string' && !!rarity)
      || !set.rarityCounts || typeof set.rarityCounts !== 'object'
      || typeof set.trackedByDefault !== 'boolean'
      || set.trackedByDefault !== (set.name === 'Memories of Life')) {
      throw new Error(`Final Fantasy set ${set?.name ?? '(unknown)'} failed validation.`);
    }
    entriesBySet.set(set.id, []);
    setNames.set(set.id, set.name);
  }

  for (const card of update.cards) {
    const entries = entriesBySet.get(card?.setId);
    const expectedId = card && typeof card.number === 'string' && typeof card.setId === 'string' ? cardId(card.setId, card.number) : '';
    const stableMigratedStarterId = card && starterSetName(card.number, update.sets) === 'Beyond Destiny'
      ? cardId(setId('Dissidia Collection Set'), card.number)
      : '';
    if (!entries || typeof card.number !== 'string' || !card.number.trim() || card.number !== card.number.trim()
      || (card.id !== undefined && (typeof card.id !== 'string' || (card.id !== expectedId && card.id !== stableMigratedStarterId)))
      || typeof card.name !== 'string' || (card.name !== card.name.trim()) || (card.rarity !== undefined && (typeof card.rarity !== 'string' || !card.rarity.trim() || card.rarity !== card.rarity.trim()))
      || (card.sourceUrls !== undefined && (!Array.isArray(card.sourceUrls) || !card.sourceUrls.every((url) => typeof url === 'string' && isOfficialSourceUrl(url))))
      || (card.sourceNote !== undefined && typeof card.sourceNote !== 'string')
      || (!card.name.trim() || !card.rarity) && !card.sourceNote
      || !Array.isArray(card.imageUrls) || card.imageUrls.length < 1 || new Set(card.imageUrls).size !== card.imageUrls.length
      || !card.imageUrls.every((url) => typeof url === 'string' && isOfficialImageUrl(url))
      || !Array.isArray(card.variants)) {
      throw new Error('Final Fantasy catalog contains a card with invalid identity, details, or image source.');
    }
    const id = catalogCardId(card);
    if (allCardIds.has(id)) throw new Error(`Final Fantasy catalog repeats card identity ${id}.`);
    allCardIds.add(id);
    const expectedSet = starterSetName(card.number, update.sets);
    if (expectedSet && update.sets.find((set) => set.id === card.setId)?.name !== expectedSet) {
      throw new Error(`Starter card ${card.number} must belong to ${expectedSet}.`);
    }
    const expectedVariants = deriveVariants(setNames.get(card.setId)!, card.number, card.imageUrls);
    if (!sameRecord(card.variants, expectedVariants)) throw new Error(`Final Fantasy card ${card.number} has variant details that do not match its official image files.`);
    if (new Set(expectedVariants.map((variant) => finalFantasyVariantId(id, variant.treatment, variant.name))).size !== expectedVariants.length) throw new Error(`Final Fantasy card ${card.number} repeats a version identity.`);
    entries.push(card);
  }
  for (const set of update.sets) {
    const entries = entriesBySet.get(set.id)!;
    if (entries.length !== set.cardCount) throw new Error(`Set ${set.name} is incomplete; expected ${set.cardCount} card definitions.`);
    if (new Set(entries.map((card) => card.number)).size !== entries.length) throw new Error(`Set ${set.name} repeats a card code.`);
    const rarityCounts: Record<string, number> = {};
    for (const card of entries) if (card.rarity) rarityCounts[card.rarity] = (rarityCounts[card.rarity] ?? 0) + 1;
    if (!sameRecord(set.rarityScheme, Object.keys(rarityCounts)) || !sameRecord(set.rarityCounts, rarityCounts)) {
      throw new Error(`Set ${set.name} has rarity totals that do not match its card definitions.`);
    }
  }
  return update as FinalFantasyCatalogUpdate;
}

function isOfficialImageUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && (
      (url.hostname === 'fftcg.cdn.sewest.net' && (url.pathname.startsWith('/images/cards/full/') || /^\/\d{4}-\d{2}\//.test(url.pathname)))
      || (url.hostname === 'www.square-enix-shop.com' && /^\/jp\/ff-tcg\/(?:card\/cimg\/large\/|news\/img\/)/.test(url.pathname))
    ) && /\.(?:jpg|jpeg|png)$/i.test(url.pathname);
  } catch { return false; }
}

export function planFinalFantasyCatalogUpdate(vault: VaultData, update: FinalFantasyCatalogUpdate): FinalFantasyCatalogUpdatePlan {
  const conflicts: string[] = [];
  let recordsToAdd = 0;
  let setsToAdd = 0;
  let cardsToAdd = 0;
  let cardDetailsToFill = 0;
  let variantRecordsToAdd = 0;
  let variantDetailsToUpdate = 0;
  let imagesToAdd = 0;
  const incomingCardSetById = new Map(update.cards.map((entry) => [catalogCardId(entry), entry.setId]));
  const incomingBonusSetById = new Map(update.cards.filter((entry) => entry.variants.some((variant) => variant.treatment === 'full-art'))
    .map((entry) => [fullArtBonusCardId(catalogCardId(entry)), entry.setId]));
  const publisher: Publisher = { id: 'publisher:square-enix', name: 'Square Enix' };
  const franchise: Franchise = { id: 'franchise:final-fantasy', publisherId: publisher.id, name: 'Final Fantasy' };
  const series: Series = { id: SERIES_ID, franchiseId: franchise.id, name: 'Final Fantasy TCG', category: 'cards' };
  const checkParent = (records: { id: string }[], expected: { id: string }, label: string) => {
    const existing = records.find((record) => record.id === expected.id);
    if (!existing) recordsToAdd++;
    else if (!sameRecord(existing, expected)) conflicts.push(`${label} ${expected.id} already exists with different details.`);
  };
  checkParent(vault.catalog.publishers, publisher, 'Publisher');
  checkParent(vault.catalog.franchises, franchise, 'Franchise');
  checkParent(vault.catalog.series, series, 'Series');

  const existingSets = new Map(vault.catalog.sets.map((item) => [item.id, item]));
  const existingCards = new Map(vault.catalog.cards.map((item) => [item.id, item]));
  const existingVariants = new Map(vault.catalog.variants.map((item) => [item.id, item]));
  for (const sourceSet of update.sets) {
    const existingSet = existingSets.get(sourceSet.id);
    if (!existingSet) { recordsToAdd++; setsToAdd++; }
    else if (existingSet.seriesId !== SERIES_ID || existingSet.name !== sourceSet.name) {
      conflicts.push(`Set ${sourceSet.id} already exists with different identity details.`);
    }

    const entries = update.cards.filter((entry) => entry.setId === sourceSet.id);
    const localCards = vault.catalog.cards.filter((card) => card.setId === sourceSet.id);
    const removedFromSource = localCards.filter((card) => card.countsTowardSetCompletion !== false && !incomingCardSetById.has(card.id));
    const removedBonusFromSource = localCards.filter((card) => card.countsTowardSetCompletion === false && !incomingBonusSetById.has(card.id));
    if (removedFromSource.length) conflicts.push(`Set ${sourceSet.name} has ${removedFromSource.length} local card record(s) missing from the official catalog; review before applying.`);
    if (removedBonusFromSource.length) conflicts.push(`Set ${sourceSet.name} has ${removedBonusFromSource.length} local Full Art bonus record(s) missing from the official catalog; review before applying.`);
    for (const entry of entries) {
      const id = catalogCardId(entry);
      const current = existingCards.get(id);
      if (!current) cardsToAdd++;
      else if (current.setId !== sourceSet.id && starterSetName(entry.number, update.sets) !== sourceSet.name) conflicts.push(`Card ${id} belongs to a different set.`);
      else if ((!current.name.trim() && !!entry.name.trim()) || (!current.rarity && !!entry.rarity)) cardDetailsToFill++;
      for (const sourceVariant of entry.variants) {
        const ownerCardId = sourceVariant.treatment === 'full-art' ? fullArtBonusCardId(id) : id;
        if (sourceVariant.treatment === 'full-art') {
          const existingBonus = existingCards.get(ownerCardId);
          if (!existingBonus) cardsToAdd++;
          else if ((existingBonus.setId !== sourceSet.id && starterSetName(entry.number, update.sets) !== sourceSet.name) || existingBonus.relatedCardId !== id || existingBonus.countsTowardSetCompletion !== false) conflicts.push(`Full Art record ${ownerCardId} is attached to a different card identity.`);
        }
        const expectedVariant = imageVariantRecord(id, sourceVariant, update.cataloguedAt, ownerCardId);
        const existing = existingVariants.get(expectedVariant.id);
        if (!existing) {
          variantRecordsToAdd++;
          imagesToAdd += expectedVariant.imageUrls.length;
        } else if (existing.cardId !== ownerCardId) conflicts.push(`Official ${sourceVariant.name} version for ${entry.number} belongs to a different card.`);
        else {
          imagesToAdd += expectedVariant.imageUrls.filter((source) => !existing.imageUrls.some((current) => current.url === source.url)).length;
          if (existing.name !== expectedVariant.name || existing.treatment !== expectedVariant.treatment || existing.imageNote !== expectedVariant.imageNote) variantDetailsToUpdate++;
        }
      }
    }
  }
  return { recordsToAdd, setsToAdd, cardsToAdd, cardDetailsToFill, variantRecordsToAdd, variantDetailsToUpdate, imagesToAdd, conflicts, hasChanges: recordsToAdd + cardsToAdd + cardDetailsToFill + variantRecordsToAdd + variantDetailsToUpdate + imagesToAdd > 0 || update.sets.some((sourceSet) => {
    const current = existingSets.get(sourceSet.id);
    return current?.expectedCardCount !== sourceSet.cardCount || !sameRecord(current?.rarityScheme ?? [], sourceSet.rarityScheme);
  }) };
}

export function applyFinalFantasyCatalogUpdate(vault: VaultData, update: FinalFantasyCatalogUpdate): VaultData {
  const plan = planFinalFantasyCatalogUpdate(vault, update);
  if (plan.conflicts.length) throw new Error('Final Fantasy catalog update paused for review: ' + plan.conflicts.join(' '));

  const publisher: Publisher = { id: 'publisher:square-enix', name: 'Square Enix' };
  const franchise: Franchise = { id: 'franchise:final-fantasy', publisherId: publisher.id, name: 'Final Fantasy' };
  const series: Series = { id: SERIES_ID, franchiseId: franchise.id, name: 'Final Fantasy TCG', category: 'cards' };
  const publishers = new Map(vault.catalog.publishers.map((item) => [item.id, item]));
  const franchises = new Map(vault.catalog.franchises.map((item) => [item.id, item]));
  const seriesRecords = new Map(vault.catalog.series.map((item) => [item.id, item]));
  const sets = new Map(vault.catalog.sets.map((item) => [item.id, item]));
  const cards = new Map(vault.catalog.cards.map((item) => [item.id, item]));
  const variants = new Map(vault.catalog.variants.map((item) => [item.id, item]));
  publishers.set(publisher.id, publishers.get(publisher.id) ?? publisher);
  franchises.set(franchise.id, franchises.get(franchise.id) ?? franchise);
  seriesRecords.set(series.id, seriesRecords.get(series.id) ?? series);

  for (const sourceSet of update.sets) {
    const existing = sets.get(sourceSet.id);
    const tracked = existing?.tracked ?? sourceSet.trackedByDefault;
    sets.set(sourceSet.id, {
      ...(existing ?? {}),
      id: sourceSet.id,
      seriesId: SERIES_ID,
      name: sourceSet.name,
      expectedCardCount: sourceSet.cardCount,
      rarityScheme: [...sourceSet.rarityScheme],
      tracked,
    });
  }

  for (const entry of update.cards) {
    const id = catalogCardId(entry);
    const currentCard = cards.get(id);
    if (!currentCard) {
      cards.set(id, { id, setId: entry.setId, number: entry.number, name: entry.name, rarity: entry.rarity, sourceUrls: entry.sourceUrls, sourceNote: entry.sourceNote });
    } else {
      cards.set(id, {
        ...currentCard,
        setId: entry.setId,
        ...(currentCard.name.trim() ? {} : { name: entry.name }),
        ...(currentCard.rarity || !entry.rarity ? {} : { rarity: entry.rarity }),
        ...(entry.sourceUrls?.length ? { sourceUrls: [...new Set([...(currentCard.sourceUrls ?? []), ...entry.sourceUrls])] } : {}),
        ...(currentCard.sourceNote || !entry.sourceNote ? {} : { sourceNote: entry.sourceNote }),
      });
    }
    for (const sourceVariant of entry.variants) {
      const ownerCardId = sourceVariant.treatment === 'full-art' ? fullArtBonusCardId(id) : id;
      if (sourceVariant.treatment === 'full-art') {
        const baseCard = cards.get(id)!;
        const expectedBonus = fullArtBonusCard(baseCard, sourceVariant.name);
        const currentBonus = cards.get(ownerCardId);
        cards.set(ownerCardId, currentBonus ? {
          ...expectedBonus,
          ...currentBonus,
          id: ownerCardId,
          setId: baseCard.setId,
          countsTowardSetCompletion: false,
          relatedCardId: id,
          bonusLabel: currentBonus.bonusLabel ?? sourceVariant.name,
        } : expectedBonus);
      }
      const expectedVariant = imageVariantRecord(id, sourceVariant, update.cataloguedAt, ownerCardId);
      const currentVariant = variants.get(expectedVariant.id);
      const currentUrls = currentVariant?.imageUrls ?? [];
      const newUrls = expectedVariant.imageUrls.filter((source) => !currentUrls.some((current) => current.url === source.url));
      const mergedVariant: CardVariant = {
        ...expectedVariant,
        imageUrls: [...currentUrls, ...newUrls],
      };
      variants.set(expectedVariant.id, mergedVariant);
    }
  }

  const result: VaultData = {
    ...vault,
    updatedAt: new Date().toISOString(),
    catalog: {
      ...vault.catalog,
      publishers: [...publishers.values()],
      franchises: [...franchises.values()],
      series: [...seriesRecords.values()],
      sets: [...sets.values()],
      cards: [...cards.values()],
      variants: [...variants.values()],
      ownership: vault.catalog.ownership,
    },
  };
  const errors = validateCatalog(result.catalog);
  if (errors.length) throw new Error('Final Fantasy catalog update failed validation: ' + errors.join(' '));
  return result;
}
