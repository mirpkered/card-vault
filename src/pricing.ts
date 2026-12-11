import { getTrackedCards, type CardDefinition, type Catalog, type Ownership, type OwnershipFinish } from './domain';

export const PRICING_CACHE_SCHEMA = 2;
export const SCRYFALL_PROVIDER_ID = 'scryfall';
export const SCRYFALL_COLLECTION_ENDPOINT = 'https://api.scryfall.com/cards/collection';
export const SCRYFALL_BATCH_SIZE = 75;
export const SCRYFALL_MIN_REQUEST_INTERVAL_MS = 250;
export const DAILY_PRICE_REFRESH_MS = 24 * 60 * 60 * 1000;

export type PriceFinish = 'nonfoil' | 'foil' | 'etched';
export type PrintingPrice = {
  cardId: string;
  scryfallId: string;
  providerId: typeof SCRYFALL_PROVIDER_ID;
  currency: 'USD';
  priceType: 'daily-reference';
  sourceUrl: string;
  fetchedAt: string;
  status: 'available' | 'unavailable' | 'not-found';
  amountByFinishMinor?: Partial<Record<PriceFinish, number>>;
};
export type PricingCache = {
  schemaVersion: typeof PRICING_CACHE_SCHEMA;
  lastAttemptAt: string | null;
  lastSuccessfulRefreshAt: string | null;
  prices: PrintingPrice[];
};
export type PricingSummary = {
  ownedValueMinor: number;
  ownedPriced: number;
  ownedEligible: number;
  requiredMissingCostMinor: number;
  requiredMissingPriced: number;
  requiredMissingEligible: number;
  optionalMissingCostMinor: number;
  optionalMissingPriced: number;
  optionalMissingEligible: number;
};

export const emptyPricingCache = (): PricingCache => ({ schemaVersion: PRICING_CACHE_SCHEMA, lastAttemptAt: null, lastSuccessfulRefreshAt: null, prices: [] });

export function parsePricingCache(value: unknown): PricingCache {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return emptyPricingCache();
  const cache = value as Partial<Omit<PricingCache, 'schemaVersion'>> & { schemaVersion?: number };
  if ((cache.schemaVersion !== 1 && cache.schemaVersion !== PRICING_CACHE_SCHEMA) || !Array.isArray(cache.prices)
    || !(cache.lastAttemptAt === null || typeof cache.lastAttemptAt === 'string')
    || !(cache.lastSuccessfulRefreshAt === null || typeof cache.lastSuccessfulRefreshAt === 'string')) return emptyPricingCache();
  const prices: PrintingPrice[] = [];
  for (const raw of cache.prices) {
    if (!raw || typeof raw !== 'object' || typeof raw.cardId !== 'string' || typeof raw.scryfallId !== 'string'
      || raw.providerId !== SCRYFALL_PROVIDER_ID || raw.currency !== 'USD'
      || (raw.priceType !== 'daily-reference' && raw.priceType !== 'market-estimate')
      || typeof raw.sourceUrl !== 'string' || typeof raw.fetchedAt !== 'string'
      || !['available', 'unavailable', 'not-found'].includes(raw.status)) continue;
    const amountByFinishMinor: Partial<Record<PriceFinish, number>> = {};
    for (const finish of ['nonfoil', 'foil', 'etched'] as const) {
      const amount = raw.amountByFinishMinor?.[finish];
      if (Number.isSafeInteger(amount) && (amount as number) >= 0) amountByFinishMinor[finish] = amount as number;
    }
    prices.push({ ...raw, priceType: 'daily-reference', amountByFinishMinor } as PrintingPrice);
  }
  return { schemaVersion: PRICING_CACHE_SCHEMA, lastAttemptAt: cache.lastAttemptAt ?? null, lastSuccessfulRefreshAt: cache.lastSuccessfulRefreshAt ?? null, prices };
}

/** Parse decimal currency without using binary floating-point arithmetic. */
export function priceToMinorUnits(value: unknown): number | undefined {
  if (typeof value !== 'string' || !/^\d+(?:\.\d{1,2})?$/.test(value)) return undefined;
  const [whole, fraction = ''] = value.split('.');
  const cents = Number(whole) * 100 + Number((fraction + '00').slice(0, 2));
  return Number.isSafeInteger(cents) ? cents : undefined;
}

export function referencePriceMinor(price: PrintingPrice | undefined, ownedFinish?: OwnershipFinish): number | undefined {
  if (!price?.amountByFinishMinor) return undefined;
  if (ownedFinish === 'normal') return price.amountByFinishMinor.nonfoil;
  if (ownedFinish === 'foil') return price.amountByFinishMinor.foil;
  // Legacy owned records have no recorded finish; keep the prior reference convention.
  return price.amountByFinishMinor.nonfoil ?? price.amountByFinishMinor.foil ?? price.amountByFinishMinor.etched;
}

export function computePricingSummary(catalog: Catalog, cache: PricingCache, seriesId: string): PricingSummary {
  const sets = new Map(catalog.sets.map((set) => [set.id, set]));
  const items = getTrackedCards(catalog).filter((card) => sets.get(card.setId)?.seriesId === seriesId);
  return computePricingSummaryForCards(items, new Map(catalog.ownership.map((record) => [record.cardId, record])), cache);
}

export function computePricingSummaryForCards(items: CardDefinition[], ownership: ReadonlyMap<string, Ownership>, cache: PricingCache): PricingSummary {
  const prices = new Map(cache.prices.map((price) => [price.cardId, price]));
  const summary: PricingSummary = { ownedValueMinor: 0, ownedPriced: 0, ownedEligible: 0, requiredMissingCostMinor: 0, requiredMissingPriced: 0, requiredMissingEligible: 0, optionalMissingCostMinor: 0, optionalMissingPriced: 0, optionalMissingEligible: 0 };
  for (const card of items) {
    const record = ownership.get(card.id);
    const isOwned = record?.owned === true;
    const price = referencePriceMinor(prices.get(card.id), isOwned ? record?.ownedFinish : undefined);
    if (isOwned) {
      summary.ownedEligible += 1;
      if (price !== undefined) { summary.ownedValueMinor += price; summary.ownedPriced += 1; }
    } else if (card.countsTowardSetCompletion === false) {
      summary.optionalMissingEligible += 1;
      if (price !== undefined) { summary.optionalMissingCostMinor += price; summary.optionalMissingPriced += 1; }
    } else {
      summary.requiredMissingEligible += 1;
      if (price !== undefined) { summary.requiredMissingCostMinor += price; summary.requiredMissingPriced += 1; }
    }
  }
  return summary;
}

function chunks<T>(values: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < values.length; index += size) result.push(values.slice(index, index + size));
  return result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function buildPrintingPrice(card: CardDefinition, rawPrices: unknown, fetchedAt: string, status: PrintingPrice['status']): PrintingPrice {
  const amountByFinishMinor: Partial<Record<PriceFinish, number>> = {};
  if (isRecord(rawPrices)) {
    const fields: [PriceFinish, string][] = [['nonfoil', 'usd'], ['foil', 'usd_foil'], ['etched', 'usd_etched']];
    for (const [finish, key] of fields) {
      const amount = priceToMinorUnits(rawPrices[key]);
      if (amount !== undefined) amountByFinishMinor[finish] = amount;
    }
  }
  const available = Object.keys(amountByFinishMinor).length > 0;
  return {
    cardId: card.id, scryfallId: card.mtg!.scryfallId, providerId: SCRYFALL_PROVIDER_ID,
    currency: 'USD', priceType: 'daily-reference', sourceUrl: card.mtg!.sourceUrl,
    fetchedAt, status: status === 'not-found' ? 'not-found' : available ? 'available' : 'unavailable',
    ...(available ? { amountByFinishMinor } : {}),
  };
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export async function fetchScryfallPrices(
  cards: CardDefinition[],
  fetcher: typeof fetch = fetch,
  now: () => Date = () => new Date(),
): Promise<PrintingPrice[]> {
  const unique = new Map<string, CardDefinition>();
  for (const card of cards) if (card.mtg?.scryfallId) unique.set(card.mtg.scryfallId.toLowerCase(), card);
  const batches = chunks([...unique.values()], SCRYFALL_BATCH_SIZE);
  const results: PrintingPrice[] = [];
  for (let index = 0; index < batches.length; index += 1) {
    if (index > 0) await wait(SCRYFALL_MIN_REQUEST_INTERVAL_MS);
    const batch = batches[index];
    let response: Response;
    try {
      response = await fetcher(SCRYFALL_COLLECTION_ENDPOINT, {
        method: 'POST', cache: 'no-store',
        headers: { Accept: 'application/json' },
        body: JSON.stringify({ identifiers: batch.map((card) => ({ id: card.mtg!.scryfallId })) }),
      });
    } catch (error) {
      throw new Error(`Scryfall pricing request failed: ${error instanceof Error ? error.message : 'network error'}`, { cause: error });
    }
    if (!response.ok) throw new Error(`Scryfall pricing is temporarily unavailable (HTTP ${response.status}).`);
    let payload: unknown;
    try { payload = await response.json(); }
    catch { throw new Error('Scryfall returned an invalid pricing response.'); }
    if (!isRecord(payload) || !Array.isArray(payload.data) || !Array.isArray(payload.not_found)) throw new Error('Scryfall returned an incomplete pricing response.');
    const batchById = new Map(batch.map((card) => [card.mtg!.scryfallId.toLowerCase(), card]));
    const found: PrintingPrice[] = [];
    const returned = new Set<string>();
    for (const item of payload.data) {
      if (!isRecord(item) || typeof item.id !== 'string' || !isRecord(item.prices)) throw new Error('Scryfall returned a malformed card pricing record.');
      const id = item.id.toLowerCase();
      const card = batchById.get(id);
      if (!card || returned.has(id)) throw new Error('Scryfall returned an unexpected or duplicate printing identity.');
      returned.add(id);
      found.push(buildPrintingPrice(card, item.prices, now().toISOString(), 'available'));
    }
    for (const item of payload.not_found) {
      if (!isRecord(item) || typeof item.id !== 'string') throw new Error('Scryfall returned a malformed missing-printing record.');
      const id = item.id.toLowerCase();
      const card = batchById.get(id);
      if (!card || returned.has(id)) throw new Error('Scryfall returned an unexpected or duplicate missing-printing identity.');
      returned.add(id);
      found.push(buildPrintingPrice(card, null, now().toISOString(), 'not-found'));
    }
    if (returned.size !== batch.length) throw new Error('Scryfall omitted one or more requested printing identities.');
    results.push(...found);
  }
  return results;
}

export function mergePricingSnapshots(previous: PrintingPrice[], next: PrintingPrice[]): PrintingPrice[] {
  const byId = new Map(previous.map((price) => [price.cardId, price]));
  for (const price of next) byId.set(price.cardId, price);
  return [...byId.values()];
}

export function pricingNeedsRefresh(cache: PricingCache, now = Date.now()): boolean {
  const lastSuccess = cache.lastSuccessfulRefreshAt ? Date.parse(cache.lastSuccessfulRefreshAt) : 0;
  return !Number.isFinite(lastSuccess) || now - lastSuccess >= DAILY_PRICE_REFRESH_MS;
}

export function cachePricingResults(cache: PricingCache, prices: PrintingPrice[], refreshedAt: string, succeeded: boolean): PricingCache {
  return {
    schemaVersion: PRICING_CACHE_SCHEMA,
    lastAttemptAt: refreshedAt,
    lastSuccessfulRefreshAt: succeeded ? refreshedAt : cache.lastSuccessfulRefreshAt,
    prices: mergePricingSnapshots(cache.prices, prices),
  };
}

export function formatUsdMinor(amountMinor: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(amountMinor / 100);
}

export function scryfallCardsForPricing(catalog: Catalog): CardDefinition[] {
  const ids = new Set<string>();
  // Only request prices for sets the collector has chosen to include. This
  // avoids unnecessary provider traffic for hidden catalog sections.
  return getTrackedCards(catalog).filter((card) => {
    if (!card.mtg?.scryfallId || ids.has(card.mtg.scryfallId.toLowerCase())) return false;
    ids.add(card.mtg.scryfallId.toLowerCase());
    return true;
  });
}

export function isPricingSupportedSeries(seriesId: string): boolean {
  return seriesId === 'series:mtg-final-fantasy';
}

export function sumPricingFromOwned(catalog: Catalog, cache: PricingCache, seriesId: string): number {
  return computePricingSummary(catalog, cache, seriesId).ownedValueMinor;
}

export function ownedCardsForPricing(catalog: Catalog, seriesId: string): CardDefinition[] {
  const setById = new Map(catalog.sets.map((set) => [set.id, set]));
  const ownership = new Map(catalog.ownership.map((record) => [record.cardId, record]));
  return catalog.cards.filter((card) => setById.get(card.setId)?.seriesId === seriesId && ownership.get(card.id)?.owned === true);
}

export function requiredMissingCardsForPricing(catalog: Catalog, seriesId: string): CardDefinition[] {
  const setById = new Map(catalog.sets.map((set) => [set.id, set]));
  const ownership = new Map(catalog.ownership.map((record) => [record.cardId, record]));
  return catalog.cards.filter((card) => setById.get(card.setId)?.seriesId === seriesId && card.countsTowardSetCompletion !== false && ownership.get(card.id)?.owned !== true);
}
