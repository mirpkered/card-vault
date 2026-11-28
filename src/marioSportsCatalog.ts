import { validateCatalog, type CardDefinition, type CardVariant, type Series, type VaultData } from './domain';

const SOURCE = 'Super Mario Wiki card image category + amiibo life card numbering';
const CATEGORY_URL = 'https://www.mariowiki.com/Category:Mario_Sports_Superstars_images';
const NUMBERING_URL = 'https://amiibo.life/amiibo/mario-sports-superstars';
const SET_ID = 'set:amiibo:mario-sports-superstars';
const SERIES_ID = 'series:amiibo-mario-sports-superstars-cards';
const CHARACTER_ORDER = [
  'Mario', 'Luigi', 'Peach', 'Daisy', 'Yoshi', 'Wario', 'Waluigi', 'Donkey Kong', 'Diddy Kong',
  'Bowser', 'Bowser Jr.', 'Boo', 'Baby Mario', 'Baby Luigi', 'Birdo', 'Rosalina', 'Metal Mario', 'Pink Gold Peach',
];
const SPORT_ORDER = ['Soccer', 'Baseball', 'Tennis', 'Golf', 'Horse Racing'];
const SET_NAME = 'Mario Sports Superstars';
const NUMBERING_NOTE = 'Official card number and character/sport assignment cross-checked against amiibo life and Super Mario Wiki.';
const PUBLISHER = { id: 'publisher:nintendo', name: 'Nintendo' } as const;
const FRANCHISE = { id: 'franchise:mario', publisherId: PUBLISHER.id, name: 'Mario' } as const;
const SERIES = {
  id: SERIES_ID, franchiseId: FRANCHISE.id, name: 'Mario Sports Superstars', category: 'cards' as const,
  releaseYear: 2017, platform: 'Nintendo 3DS', collectionType: 'Nintendo amiibo cards',
} as const;

export type MarioSportsCatalogCard = {
  number: string;
  character: string;
  sport: string;
  name: string;
  wikiFileName: string;
  imagePageUrl: string;
  imageUrl: string;
  imageMimeType: string;
  imageWidth: number;
  imageHeight: number;
  imageLicense: string;
  sha256: string;
};

export type MarioSportsCatalogUpdate = {
  schemaVersion: 1;
  source: typeof SOURCE;
  cataloguedAt: string;
  categoryUrl: typeof CATEGORY_URL;
  numberingSourceUrl: typeof NUMBERING_URL;
  publisher: typeof PUBLISHER;
  franchise: typeof FRANCHISE;
  series: typeof SERIES;
  set: { id: typeof SET_ID; seriesId: typeof SERIES_ID; name: typeof SET_NAME; cardCount: 90; trackedByDefault: true };
  characters: string[];
  sports: string[];
  cards: MarioSportsCatalogCard[];
  imageRights: string;
};

export type MarioSportsCatalogUpdatePlan = {
  setCount: number;
  cardsToAdd: number;
  imagesToAdd: number;
  ownershipToMarkOwned: number;
  metadataToUpdate: number;
  conflicts: string[];
  hasChanges: boolean;
};

export function marioSportsCardId(number: string) { return `card:${SET_ID}:${Number(number)}`; }
export function marioSportsImageVariantId(cardId: string) { return `${cardId}:mariowiki`; }

function sameRecord(actual: unknown, expected: unknown) { return JSON.stringify(actual) === JSON.stringify(expected); }
function normalizedCardNumber(number: string) {
  const numeric = Number(number);
  return Number.isInteger(numeric) && numeric >= 1 && numeric <= 90 ? String(numeric).padStart(3, '0') : null;
}
function isLegacyGeneratedName(name: string, character: string, sport: string) {
  return name === `${character} - ${sport}` || name === `${character} · ${sport}`;
}
function needsNumberingNote(note: string | undefined) {
  return !note || /index is not confirmed as printed card numbering/i.test(note);
}
function seriesMetadataMatches(series: Partial<Series> | undefined) {
  return !!series && series.franchiseId === SERIES.franchiseId && series.name === SERIES.name
    && series.category === SERIES.category && series.releaseYear === SERIES.releaseYear
    && series.platform === SERIES.platform && series.collectionType === SERIES.collectionType;
}
function isSafeImageUrl(value: string, hostname: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === hostname;
  } catch { return false; }
}

export function parseMarioSportsCatalogUpdate(value: unknown): MarioSportsCatalogUpdate {
  if (!value || typeof value !== 'object') throw new Error('Mario Sports Superstars catalog update must be a JSON object.');
  const update = value as Partial<MarioSportsCatalogUpdate>;
  if (update.schemaVersion !== 1 || update.source !== SOURCE
    || update.categoryUrl !== CATEGORY_URL || update.numberingSourceUrl !== NUMBERING_URL
    || !Number.isFinite(Date.parse(update.cataloguedAt ?? ''))
    || !sameRecord(update.publisher, PUBLISHER) || !sameRecord(update.franchise, FRANCHISE)
    || !sameRecord(update.series, SERIES)
    || !update.set || update.set.id !== SET_ID || update.set.seriesId !== SERIES_ID || update.set.name !== SET_NAME
    || update.set.cardCount !== 90 || update.set.trackedByDefault !== true
    || !Array.isArray(update.characters) || !sameRecord(update.characters, CHARACTER_ORDER)
    || !Array.isArray(update.sports) || !sameRecord(update.sports, SPORT_ORDER)
    || !Array.isArray(update.cards) || update.cards.length !== 90
    || typeof update.imageRights !== 'string' || !update.imageRights.includes('Fair use scan')) {
    throw new Error('Mario Sports Superstars catalog has an unsupported source or metadata structure.');
  }

  const combinations = new Set<string>();
  const hashes = new Set<string>();
  for (let index = 0; index < update.cards.length; index++) {
    const card = update.cards[index];
    const character = CHARACTER_ORDER[Math.floor(index / SPORT_ORDER.length)];
    const sport = SPORT_ORDER[index % SPORT_ORDER.length];
    const number = String(index + 1).padStart(3, '0');
    const fileStem = `MSS amiibo ${sport === 'Horse Racing' ? 'HorseRacing' : sport} ${character.replaceAll(' ', '').replaceAll('.', '')}`;
    const extension = card?.wikiFileName?.toLowerCase().endsWith('.jpg') ? '.jpg' : '.png';
    if (!card || card.number !== number || card.character !== character || card.sport !== sport
      || card.name !== `${character} · ${sport}` || !card.wikiFileName.startsWith(fileStem) || !card.wikiFileName.endsWith(extension)
      || !card.imagePageUrl.endsWith(`/File:${card.wikiFileName.replaceAll(' ', '_')}`)
      || !isSafeImageUrl(card.imagePageUrl, 'www.mariowiki.com') || !isSafeImageUrl(card.imageUrl, 'mario.wiki.gallery')
      || !['image/png', 'image/jpeg'].includes(card.imageMimeType)
      || (extension === '.jpg' ? card.imageMimeType !== 'image/jpeg' : card.imageMimeType !== 'image/png')
      || !Number.isInteger(card.imageWidth) || card.imageWidth < 1 || !Number.isInteger(card.imageHeight) || card.imageHeight < 1
      || !/fair use/i.test(card.imageLicense) || !/^[a-f0-9]{64}$/.test(card.sha256)) {
      throw new Error(`Mario Sports Superstars card ${number} has invalid identity, source, or image metadata.`);
    }
    const pair = `${card.character}\u0000${card.sport}`;
    if (combinations.has(pair)) throw new Error(`Mario Sports Superstars repeats ${card.character} · ${card.sport}.`);
    if (hashes.has(card.sha256)) throw new Error(`Mario Sports Superstars repeats an image file hash at card ${number}.`);
    combinations.add(pair);
    hashes.add(card.sha256);
  }
  return update as MarioSportsCatalogUpdate;
}

export function planMarioSportsCatalogUpdate(vault: VaultData, update: MarioSportsCatalogUpdate): MarioSportsCatalogUpdatePlan {
  const conflicts: string[] = [];
  const existingPublisher = vault.catalog.publishers.find((record) => record.id === PUBLISHER.id);
  if (existingPublisher && !sameRecord(existingPublisher, PUBLISHER)) conflicts.push(`Publisher ${PUBLISHER.id} already has different identity details.`);
  const existingFranchise = vault.catalog.franchises.find((record) => record.id === FRANCHISE.id);
  if (existingFranchise && !sameRecord(existingFranchise, FRANCHISE)) conflicts.push(`Franchise ${FRANCHISE.id} already has different identity details.`);
  const existingSeries = vault.catalog.series.find((record) => record.id === SERIES_ID);
  if (existingSeries) {
    const compatibleLegacyName = existingSeries.name === 'Mario Sports Superstars amiibo Cards';
    if (existingSeries.franchiseId !== SERIES.franchiseId || existingSeries.category !== 'cards'
      || (existingSeries.name !== SERIES.name && !compatibleLegacyName)) {
      conflicts.push(`Series ${SERIES_ID} already has different identity details.`);
    }
  }

  const existingSet = vault.catalog.sets.find((set) => set.id === update.set.id);
  if (existingSet && (existingSet.seriesId !== SERIES_ID || existingSet.name !== SET_NAME)) conflicts.push(`Set ${SET_ID} already has different identity details.`);
  const existingCards = new Map(vault.catalog.cards.map((card) => [card.id, card]));
  const existingVariants = new Map(vault.catalog.variants.map((variant) => [variant.id, variant]));
  const ownershipByCardId = new Set(vault.catalog.ownership.map((item) => item.cardId));
  const marioCardIds = new Set(vault.catalog.cards.filter((card) => card.setId === SET_ID).map((card) => card.id));
  const initializeConfirmedOwnership = !vault.catalog.ownership.some((item) => marioCardIds.has(item.cardId));
  const expectedCardIds = new Set(update.cards.map((entry) => marioSportsCardId(entry.number)));
  const extras = vault.catalog.cards.filter((card) => card.setId === SET_ID && !expectedCardIds.has(card.id));
  if (extras.length) conflicts.push(`The Mario Sports Superstars set has ${extras.length} local card record(s) outside the verified 001–090 catalog.`);

  let cardsToAdd = 0;
  let imagesToAdd = 0;
  let ownershipToMarkOwned = 0;
  let metadataToUpdate = 0;
  if (existingSeries && !seriesMetadataMatches(existingSeries)) metadataToUpdate++;
  for (const entry of update.cards) {
    const id = marioSportsCardId(entry.number);
    const current = existingCards.get(id);
    if (!current) cardsToAdd++;
    else if (current.setId !== SET_ID || normalizedCardNumber(current.number) !== entry.number
      || (current.character !== undefined && current.character !== entry.character)
      || (current.sport !== undefined && current.sport !== entry.sport)) {
      conflicts.push(`Card ${id} already has different identity details.`);
    }
    else if (current.number !== entry.number || current.character !== entry.character || current.sport !== entry.sport
      || isLegacyGeneratedName(current.name, entry.character, entry.sport) || needsNumberingNote(current.sourceNote)) metadataToUpdate++;

    const variantId = marioSportsImageVariantId(id);
    const existingVariant = existingVariants.get(variantId);
    if (!existingVariant) imagesToAdd++;
    else if (existingVariant.cardId !== id) conflicts.push(`Card image ${variantId} belongs to a different card.`);
    else if (!existingVariant.imageUrls.some((source) => source.url === entry.imageUrl)) imagesToAdd++;
    if (initializeConfirmedOwnership && !ownershipByCardId.has(id)) ownershipToMarkOwned++;
  }

  const setCount = existingSet ? 0 : 1;
  const hasChanges = setCount + cardsToAdd + imagesToAdd + ownershipToMarkOwned + metadataToUpdate > 0
    || existingSet?.expectedCardCount !== update.set.cardCount;
  return { setCount, cardsToAdd, imagesToAdd, ownershipToMarkOwned, metadataToUpdate, conflicts, hasChanges };
}

export function applyMarioSportsCatalogUpdate(vault: VaultData, update: MarioSportsCatalogUpdate): VaultData {
  const plan = planMarioSportsCatalogUpdate(vault, update);
  if (plan.conflicts.length) throw new Error(`Mario Sports Superstars update paused for review: ${plan.conflicts.join(' ')}`);

  const publishers = new Map(vault.catalog.publishers.map((item) => [item.id, item]));
  const franchises = new Map(vault.catalog.franchises.map((item) => [item.id, item]));
  const series = new Map(vault.catalog.series.map((item) => [item.id, item]));
  const sets = new Map(vault.catalog.sets.map((item) => [item.id, item]));
  const cards = new Map(vault.catalog.cards.map((item) => [item.id, item]));
  const variants = new Map(vault.catalog.variants.map((item) => [item.id, item]));
  const ownership = [...vault.catalog.ownership];
  publishers.set(PUBLISHER.id, publishers.get(PUBLISHER.id) ?? PUBLISHER);
  franchises.set(FRANCHISE.id, franchises.get(FRANCHISE.id) ?? FRANCHISE);
  series.set(SERIES.id, { ...(series.get(SERIES.id) ?? {}), ...SERIES });

  const currentSet = sets.get(SET_ID);
  sets.set(SET_ID, {
    ...(currentSet ?? {}), id: SET_ID, seriesId: SERIES_ID, name: SET_NAME,
    expectedCardCount: update.set.cardCount, tracked: currentSet?.tracked ?? update.set.trackedByDefault,
  });

  const existingOwnershipIds = new Set(ownership.map((item) => item.cardId));
  const marioCardIds = new Set(vault.catalog.cards.filter((card) => card.setId === SET_ID).map((card) => card.id));
  const initializeConfirmedOwnership = !vault.catalog.ownership.some((item) => marioCardIds.has(item.cardId));
  const updatedAt = new Date().toISOString();
  for (const entry of update.cards) {
    const id = marioSportsCardId(entry.number);
    const currentCard = cards.get(id);
    const expectedCard: CardDefinition = {
      id, setId: SET_ID, number: entry.number, name: entry.character,
      character: entry.character, sport: entry.sport, sourceNote: NUMBERING_NOTE,
    };
    const legacyNumber = currentCard ? normalizedCardNumber(currentCard.number) : null;
    const generatedName = currentCard ? isLegacyGeneratedName(currentCard.name, entry.character, entry.sport) : false;
    cards.set(id, currentCard ? {
      ...currentCard,
      number: legacyNumber === entry.number ? entry.number : currentCard.number,
      character: currentCard.character ?? entry.character,
      sport: currentCard.sport ?? entry.sport,
      name: currentCard.name.trim() && !generatedName ? currentCard.name : entry.character,
      sourceNote: needsNumberingNote(currentCard.sourceNote) ? NUMBERING_NOTE : currentCard.sourceNote,
    } : expectedCard);

    const variantId = marioSportsImageVariantId(id);
    const source = { url: entry.imageUrl, source: 'verified-remote' as const, verifiedAt: update.cataloguedAt };
    const currentVariant = variants.get(variantId);
    const imageUrls = [...(currentVariant?.imageUrls ?? [])];
    if (!imageUrls.some((image) => image.url === source.url)) imageUrls.push(source);
    variants.set(variantId, {
      id: variantId, cardId: id, name: currentVariant?.name ?? 'Card scan', imageUrls,
    } satisfies CardVariant);

    if (initializeConfirmedOwnership && !existingOwnershipIds.has(id)) {
      ownership.push({ cardId: id, owned: true, updatedAt });
      existingOwnershipIds.add(id);
    }
  }

  const result: VaultData = {
    ...vault,
    updatedAt,
    catalog: {
      ...vault.catalog,
      publishers: [...publishers.values()], franchises: [...franchises.values()], series: [...series.values()],
      sets: [...sets.values()], cards: [...cards.values()], variants: [...variants.values()], ownership,
    },
  };
  const errors = validateCatalog(result.catalog);
  if (errors.length) throw new Error(`Mario Sports Superstars catalog failed validation: ${errors.join(' ')}`);
  return result;
}
