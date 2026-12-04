import { validateCatalog, type CardDefinition, type CardSet, type CardVariant, type Franchise, type Publisher, type Series, type VaultData } from './domain';

export const MTG_FINAL_FANTASY_SERIES_ID = 'series:mtg-final-fantasy';
const MTG_PUBLISHER: Publisher = { id: 'publisher:wizards-of-the-coast', name: 'Wizards of the Coast' };
const MTG_FRANCHISE: Franchise = { id: 'franchise:magic-the-gathering', publisherId: MTG_PUBLISHER.id, name: 'Magic: The Gathering' };
const MTG_SERIES: Series = { id: MTG_FINAL_FANTASY_SERIES_ID, franchiseId: MTG_FRANCHISE.id, name: 'Magic: The Gathering — Final Fantasy', category: 'cards', releaseYear: 2025, platform: 'Magic: The Gathering', collectionType: 'Trading card game' };

export type MtgCatalogAudit = { code: string; apiCardCount: number; queryResultCount: number; importedCount: number; requiredCount: number; optionalCount: number; sourceCountDiscrepancy?: string };
export type MtgCatalogUpdate = {
  schemaVersion: 1;
  source: 'Scryfall API; Wizards of the Coast product and promotion pages';
  seriesId: typeof MTG_FINAL_FANTASY_SERIES_ID;
  sets: CardSet[];
  cards: CardDefinition[];
  variants: CardVariant[];
  audit: MtgCatalogAudit[];
  sourceUrls: string[];
  imageCoverage: { total: number; withImage: number; withoutImage: number; percent: number };
};
export type MtgCatalogUpdatePlan = { setsToAdd: number; cardsToAdd: number; cardsToUpdate: number; variantsToAdd: number; imagesToAdd: number; conflicts: string[]; hasChanges: boolean };

const SET_CODES = new Set(['FIN', 'FIC', 'FCA', 'PFIN', 'TFIN', 'TFIC', 'AFIN', 'AFIC', 'RFIN', 'WFIN', 'PMEI', 'PPRO', 'PW25', 'SLD']);
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> { return !!value && typeof value === 'object' && !Array.isArray(value); }
function sameRecord(a: unknown, b: unknown) { return JSON.stringify(a) === JSON.stringify(b); }
function safeHttps(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
}
function validImageSource(value: unknown): value is CardVariant['imageUrls'][number] {
  if (!isRecord(value) || !safeHttps(value.url) || value.source !== 'verified-remote' || (value.face !== undefined && value.face !== 'front' && value.face !== 'back')) return false;
  try { return new URL(value.url).hostname === 'cards.scryfall.io'; } catch { return false; }
}

export function parseMtgCatalogUpdate(value: unknown): MtgCatalogUpdate {
  if (!isRecord(value) || value.schemaVersion !== 1 || value.source !== 'Scryfall API; Wizards of the Coast product and promotion pages'
    || value.seriesId !== MTG_FINAL_FANTASY_SERIES_ID || !Array.isArray(value.sets) || !Array.isArray(value.cards)
    || !Array.isArray(value.variants) || !Array.isArray(value.audit) || !Array.isArray(value.sourceUrls)
    || !isRecord(value.imageCoverage)
    || !value.sourceUrls.every(safeHttps)) throw new Error('Magic: The Gathering — Final Fantasy catalog has an unsupported format.');

  const sets = value.sets as CardSet[];
  const cards = value.cards as CardDefinition[];
  const variants = value.variants as CardVariant[];
  const audit = value.audit as MtgCatalogAudit[];
  const imageCoverage = value.imageCoverage as MtgCatalogUpdate['imageCoverage'];
  if (!sets.length || new Set(sets.map((set) => set?.id)).size !== sets.length || !sets.some((set) => set.id === 'set:mtg-final-fantasy:fin')) {
    throw new Error('Magic: The Gathering — Final Fantasy catalog has missing or duplicate set identities.');
  }
  for (const set of sets) {
    if (!set || set.seriesId !== MTG_FINAL_FANTASY_SERIES_ID || typeof set.name !== 'string' || !set.name.trim()
      || typeof set.tracked !== 'boolean' || typeof set.expectedCardCount !== 'number' || !Number.isInteger(set.expectedCardCount)
      || typeof set.mtgSetCode !== 'string' || !/^[A-Z0-9]{3,5}$/.test(set.mtgSetCode) || !SET_CODES.has(set.mtgSetCode)
      || !safeHttps(set.sourceUrl) || (set.releaseDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(set.releaseDate))) {
      throw new Error(`Magic: The Gathering — Final Fantasy set ${set?.name ?? '(unknown)'} failed validation.`);
    }
  }
  const setIds = new Set(sets.map((set) => set.id));
  const cardIds = new Set<string>();
  const cardById = new Map<string, CardDefinition>();
  for (const card of cards) {
    const meta = card?.mtg;
    if (!card || !meta || !setIds.has(card.setId) || !card.id.startsWith('card:mtg-final-fantasy:')
      || !uuidPattern.test(meta.scryfallId) || card.id !== `card:mtg-final-fantasy:${meta.scryfallId}`
      || cardIds.has(card.id) || typeof card.number !== 'string' || !card.number.trim()
      || card.number !== meta.collectorNumber || typeof card.name !== 'string' || !card.name.trim()
      || meta.setCode !== sets.find((set) => set.id === card.setId)?.mtgSetCode
      || !SET_CODES.has(meta.setCode) || !safeHttps(meta.sourceUrl)
      || !Array.isArray(meta.colorIdentity) || !meta.colorIdentity.every((color) => typeof color === 'string' && /^[WUBRG]$/.test(color))
      || !Array.isArray(meta.finishes) || !meta.finishes.every((finish) => typeof finish === 'string')
      || !Array.isArray(meta.treatments) || !meta.treatments.every((treatment) => typeof treatment === 'string')
      || !Array.isArray(meta.games) || !meta.games.every((game) => typeof game === 'string') || !meta.games.includes('paper')
      || typeof meta.language !== 'string' || !meta.language
      || (meta.optional !== undefined && typeof meta.optional !== 'boolean')
      || (meta.optionalReason !== undefined && typeof meta.optionalReason !== 'string')
      || (meta.frontImageUrl !== undefined && !validImageSource({ url: meta.frontImageUrl, source: 'verified-remote' }))
      || (meta.backImageUrl !== undefined && !validImageSource({ url: meta.backImageUrl, source: 'verified-remote' }))) {
      throw new Error('Magic: The Gathering — Final Fantasy catalog contains a card with an invalid printing identity or metadata.');
    }
    cardIds.add(card.id); cardById.set(card.id, card);
  }
  const variantIds = new Set<string>();
  for (const variant of variants) {
    if (!variant || !cardById.has(variant.cardId) || variantIds.has(variant.id)
      || (variant.treatment !== 'normal' && variant.treatment !== 'foil')
      || !Array.isArray(variant.imageUrls) || !variant.imageUrls.length || !variant.imageUrls.every(validImageSource)) {
      throw new Error(`Magic: The Gathering — Final Fantasy catalog has an invalid image version ${variant?.id ?? '(unknown)'}.`);
    }
    variantIds.add(variant.id);
  }
  for (const card of cards) {
    const imageVersions = variants.filter((variant) => variant.cardId === card.id);
    if (imageVersions.some((variant) => variant.imageUrls.some((source) => source.face === 'back')) && !imageVersions.some((variant) => variant.imageUrls.some((source) => source.face === 'front'))) {
      throw new Error(`Double-faced printing ${card.id} has a reverse image without a front image.`);
    }
  }
  for (const set of sets) {
    const current = cards.filter((card) => card.setId === set.id);
    if (!current.length || new Set(current.map((card) => card.mtg!.scryfallId)).size !== current.length) throw new Error(`Set ${set.name} has no cards or duplicate Scryfall printing IDs.`);
    const required = current.filter((card) => card.countsTowardSetCompletion !== false).length;
    if (required !== set.expectedCardCount) throw new Error(`Set ${set.name} declares ${set.expectedCardCount} required cards but has ${required}.`);
    const numbers = current.map((card) => card.number);
    if (new Set(numbers).size !== numbers.length && set.mtgSetCode !== 'FIN') throw new Error(`Set ${set.name} repeats an official collector number.`);
  }
  for (const item of audit) if (!item || !SET_CODES.has(item.code) || ![item.apiCardCount, item.queryResultCount, item.importedCount, item.requiredCount, item.optionalCount].every((n) => Number.isInteger(n) && n >= 0)) {
    throw new Error('Magic: The Gathering — Final Fantasy source audit contains invalid counts.');
  }
  const cardsWithImages = cards.filter((card) => !!card.mtg?.frontImageUrl).length;
  if (![imageCoverage.total, imageCoverage.withImage, imageCoverage.withoutImage, imageCoverage.percent].every((number) => typeof number === 'number' && Number.isFinite(number))
    || imageCoverage.total !== cards.length || imageCoverage.withImage !== cardsWithImages || imageCoverage.withoutImage !== cards.length - cardsWithImages
    || imageCoverage.percent !== Math.round(cardsWithImages * 1000 / cards.length) / 10) {
    throw new Error('Magic: The Gathering — Final Fantasy image coverage report does not match the catalog.');
  }
  return value as unknown as MtgCatalogUpdate;
}

export function planMtgCatalogUpdate(vault: VaultData, update: MtgCatalogUpdate): MtgCatalogUpdatePlan {
  const conflicts: string[] = [];
  const currentSets = new Map(vault.catalog.sets.map((set) => [set.id, set]));
  const currentCards = new Map(vault.catalog.cards.map((card) => [card.id, card]));
  const currentVariants = new Map(vault.catalog.variants.map((variant) => [variant.id, variant]));
  let setsToAdd = 0; let cardsToAdd = 0; let cardsToUpdate = 0; let variantsToAdd = 0; let imagesToAdd = 0;
  for (const set of update.sets) {
    const old = currentSets.get(set.id);
    if (!old) setsToAdd++;
    else if (old.seriesId !== set.seriesId || old.mtgSetCode !== set.mtgSetCode) conflicts.push(`Set ${set.id} already exists with a different MTG identity.`);
  }
  for (const card of update.cards) {
    const old = currentCards.get(card.id);
    if (!old) cardsToAdd++;
    else if (old.setId !== card.setId || old.number !== card.number || old.mtg?.scryfallId !== card.mtg?.scryfallId) conflicts.push(`Card ${card.id} already exists with a different printing identity.`);
    else if (!sameRecord(old.mtg, card.mtg) || old.name !== card.name || old.rarity !== card.rarity || old.countsTowardSetCompletion !== card.countsTowardSetCompletion) cardsToUpdate++;
  }
  for (const variant of update.variants) {
    const old = currentVariants.get(variant.id);
    if (!old) { variantsToAdd++; imagesToAdd += variant.imageUrls.length; }
    else if (old.cardId !== variant.cardId) conflicts.push(`Image version ${variant.id} belongs to another printing.`);
    else imagesToAdd += variant.imageUrls.filter((source) => !old.imageUrls.some((existing) => existing.url === source.url && existing.face === source.face)).length;
  }
  const hasChanges = setsToAdd + cardsToAdd + cardsToUpdate + variantsToAdd + imagesToAdd > 0 || update.sets.some((set) => {
    const old = currentSets.get(set.id);
    return old && (old.name !== set.name || old.expectedCardCount !== set.expectedCardCount || old.releaseDate !== set.releaseDate || old.sourceUrl !== set.sourceUrl);
  });
  return { setsToAdd, cardsToAdd, cardsToUpdate, variantsToAdd, imagesToAdd, conflicts, hasChanges };
}

export function applyMtgCatalogUpdate(vault: VaultData, update: MtgCatalogUpdate): VaultData {
  const plan = planMtgCatalogUpdate(vault, update);
  if (plan.conflicts.length) throw new Error('Magic: The Gathering — Final Fantasy catalog update paused for review: ' + plan.conflicts.join(' '));
  const publishers = new Map(vault.catalog.publishers.map((item) => [item.id, item]));
  const franchises = new Map(vault.catalog.franchises.map((item) => [item.id, item]));
  const seriesRecords = new Map(vault.catalog.series.map((item) => [item.id, item]));
  const sets = new Map(vault.catalog.sets.map((item) => [item.id, item]));
  const cards = new Map(vault.catalog.cards.map((item) => [item.id, item]));
  const variants = new Map(vault.catalog.variants.map((item) => [item.id, item]));
  publishers.set(MTG_PUBLISHER.id, publishers.get(MTG_PUBLISHER.id) ?? MTG_PUBLISHER);
  franchises.set(MTG_FRANCHISE.id, franchises.get(MTG_FRANCHISE.id) ?? MTG_FRANCHISE);
  seriesRecords.set(MTG_SERIES.id, seriesRecords.get(MTG_SERIES.id) ?? MTG_SERIES);

  for (const sourceSet of update.sets) {
    const old = sets.get(sourceSet.id);
    sets.set(sourceSet.id, { ...sourceSet, ...(old ?? {}), id: sourceSet.id, seriesId: sourceSet.seriesId,
      name: sourceSet.name, mtgSetCode: sourceSet.mtgSetCode, expectedCardCount: sourceSet.expectedCardCount,
      releaseDate: sourceSet.releaseDate, sourceUrl: sourceSet.sourceUrl, tracked: old?.tracked ?? sourceSet.tracked });
  }
  for (const sourceCard of update.cards) {
    const old = cards.get(sourceCard.id);
    cards.set(sourceCard.id, { ...sourceCard, ...(old ?? {}), id: sourceCard.id, setId: sourceCard.setId,
      number: sourceCard.number, name: sourceCard.name, rarity: sourceCard.rarity,
      countsTowardSetCompletion: sourceCard.countsTowardSetCompletion, mtg: sourceCard.mtg });
  }
  for (const sourceVariant of update.variants) {
    const old = variants.get(sourceVariant.id);
    const imageUrls = [...(old?.imageUrls ?? [])];
    for (const source of sourceVariant.imageUrls) if (!imageUrls.some((current) => current.url === source.url && current.face === source.face)) imageUrls.push(source);
    variants.set(sourceVariant.id, { ...sourceVariant, ...(old ?? {}), id: sourceVariant.id, cardId: sourceVariant.cardId,
      name: sourceVariant.name, treatment: sourceVariant.treatment, imageNote: sourceVariant.imageNote, imageUrls });
  }
  const next: VaultData = { ...vault, updatedAt: new Date().toISOString(), catalog: { ...vault.catalog,
    publishers: [...publishers.values()], franchises: [...franchises.values()], series: [...seriesRecords.values()], sets: [...sets.values()],
    cards: [...cards.values()], variants: [...variants.values()], ownership: vault.catalog.ownership } };
  const errors = validateCatalog(next.catalog);
  if (errors.length) throw new Error('Magic: The Gathering — Final Fantasy catalog failed validation: ' + errors.join(' '));
  return next;
}
