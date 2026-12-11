import { describe, expect, it, vi } from 'vitest';
import { emptyCatalog, type CardDefinition } from './domain';
import { cachePricingResults, computePricingSummary, emptyPricingCache, fetchScryfallPrices, formatUsdMinor, parsePricingCache, priceToMinorUnits, pricingNeedsRefresh, scryfallCardsForPricing, type PrintingPrice, SCRYFALL_COLLECTION_ENDPOINT } from './pricing';

function mtgCard(id: string, scryfallId: string, setId = 'set:mtg-final-fantasy:fin'): CardDefinition {
  return { id, setId, number: id, name: id, mtg: { scryfallId, setCode: 'FIN', setName: 'Final Fantasy', collectorNumber: id, language: 'en', finishes: ['nonfoil', 'foil'], treatments: [], productAssociations: [], colorIdentity: [], games: [], sourceUrl: `https://scryfall.com/card/fin/${id}` } };
}

describe('pricing data isolation and matching', () => {
  it('parses exact decimal prices into integer minor units', () => {
    expect(priceToMinorUnits('0.00')).toBe(0);
    expect(priceToMinorUnits('12')).toBe(1200);
    expect(priceToMinorUnits('123.4')).toBe(12340);
    expect(priceToMinorUnits('4.259')).toBeUndefined();
    expect(priceToMinorUnits('-1.00')).toBeUndefined();
    expect(formatUsdMinor(12345)).toBe('$123.45');
  });

  it('fetches and validates by exact Scryfall printing ID and records finishes separately', async () => {
    const card = mtgCard('fin-001', '95318d85-4a08-47ac-a43d-ea83c0bea81c');
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe(SCRYFALL_COLLECTION_ENDPOINT);
      expect(init?.method).toBe('POST');
      expect(JSON.parse(String(init?.body))).toEqual({ identifiers: [{ id: card.mtg!.scryfallId }] });
      return new Response(JSON.stringify({
        data: [{ id: card.mtg!.scryfallId, prices: { usd: '1.25', usd_foil: '3.40', usd_etched: null } }],
        not_found: [],
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    const prices = await fetchScryfallPrices([card], fetcher, () => new Date('2026-12-06T10:00:00.000Z'));
    expect(prices).toEqual([expect.objectContaining({ cardId: card.id, scryfallId: card.mtg!.scryfallId, status: 'available', amountByFinishMinor: { nonfoil: 125, foil: 340 }, fetchedAt: '2026-12-06T10:00:00.000Z' })]);
  });

  it('does not accept provider records for the wrong or duplicate printing', async () => {
    const card = mtgCard('fin-001', '95318d85-4a08-47ac-a43d-ea83c0bea81c');
    const wrongResponse = async () => new Response(JSON.stringify({ data: [{ id: 'wrong', prices: {} }], not_found: [] }), { status: 200 });
    await expect(fetchScryfallPrices([card], wrongResponse as typeof fetch)).rejects.toThrow(/unexpected|duplicate/);
    const duplicateResponse = async () => new Response(JSON.stringify({ data: [{ id: card.mtg!.scryfallId, prices: {} }, { id: card.mtg!.scryfallId, prices: {} }], not_found: [] }), { status: 200 });
    await expect(fetchScryfallPrices([card], duplicateResponse as typeof fetch)).rejects.toThrow(/unexpected|duplicate/);
  });

  it('does not replace a prior cache after a failed provider refresh', () => {
    const old: PrintingPrice = { cardId: 'fin-001', scryfallId: 'id', providerId: 'scryfall', currency: 'USD', priceType: 'daily-reference', sourceUrl: 'https://scryfall.com/card/fin/1', fetchedAt: '2026-12-05T00:00:00.000Z', status: 'available', amountByFinishMinor: { nonfoil: 125 } };
    const cache = cachePricingResults({ ...emptyPricingCache(), lastSuccessfulRefreshAt: old.fetchedAt, prices: [old] }, [], '2026-12-06T00:00:00.000Z', false);
    expect(cache.lastAttemptAt).toBe('2026-12-06T00:00:00.000Z');
    expect(cache.lastSuccessfulRefreshAt).toBe(old.fetchedAt);
    expect(cache.prices).toEqual([old]);
  });

  it('keeps collection valuation scoped, separates required from optional, and uses a nonfoil reference where available', () => {
    const catalog = emptyCatalog();
    catalog.series.push({ id: 'series:mtg-final-fantasy', name: 'MTG Final Fantasy' }, { id: 'series:elsewhere', name: 'Other' });
    catalog.sets.push({ id: 'set:mtg-final-fantasy:fin', seriesId: 'series:mtg-final-fantasy', name: 'FIN', tracked: true }, { id: 'set:mtg-final-fantasy:bonus', seriesId: 'series:mtg-final-fantasy', name: 'Bonus', tracked: true }, { id: 'set:other', seriesId: 'series:elsewhere', name: 'Other', tracked: true });
    const owned = mtgCard('owned', 'id-owned');
    const missing = mtgCard('missing', 'id-missing');
    const optional = { ...mtgCard('optional', 'id-optional', 'set:mtg-final-fantasy:bonus'), countsTowardSetCompletion: false };
    const unrelated = { ...mtgCard('unrelated', 'id-unrelated', 'set:other') };
    catalog.cards.push(owned, missing, optional, unrelated);
    catalog.ownership.push({ cardId: owned.id, owned: true, updatedAt: 'now' });
    const prices: PrintingPrice[] = [owned, missing, optional, unrelated].map((card) => ({ cardId: card.id, scryfallId: card.mtg!.scryfallId, providerId: 'scryfall', currency: 'USD', priceType: 'daily-reference', sourceUrl: card.mtg!.sourceUrl, fetchedAt: '2026-12-06T00:00:00.000Z', status: 'available', amountByFinishMinor: { nonfoil: card.id === 'owned' ? 100 : 200, foil: 500 } }));
    expect(computePricingSummary(catalog, { ...emptyPricingCache(), prices }, 'series:mtg-final-fantasy')).toMatchObject({ ownedValueMinor: 100, ownedPriced: 1, ownedEligible: 1, requiredMissingCostMinor: 200, requiredMissingPriced: 1, requiredMissingEligible: 1, optionalMissingCostMinor: 200, optionalMissingEligible: 1 });
  });

  it('uses the saved owned finish for valuation and does not substitute a different finish', () => {
    const catalog = emptyCatalog();
    catalog.series.push({ id: 'series:mtg-final-fantasy', name: 'MTG Final Fantasy' });
    catalog.sets.push({ id: 'set:mtg-final-fantasy:fin', seriesId: 'series:mtg-final-fantasy', name: 'FIN', tracked: true });
    const foilCard = mtgCard('foil-owned', 'id-foil');
    const normalCard = mtgCard('normal-owned', 'id-normal');
    const missingFoilValue = mtgCard('foil-price-missing', 'id-foil-missing');
    catalog.cards.push(foilCard, normalCard, missingFoilValue);
    catalog.ownership.push(
      { cardId: foilCard.id, owned: true, ownedFinish: 'foil', updatedAt: 'now' },
      { cardId: normalCard.id, owned: true, ownedFinish: 'normal', updatedAt: 'now' },
      { cardId: missingFoilValue.id, owned: true, ownedFinish: 'foil', updatedAt: 'now' },
    );
    const prices: PrintingPrice[] = [foilCard, normalCard, missingFoilValue].map((card) => ({ cardId: card.id, scryfallId: card.mtg!.scryfallId, providerId: 'scryfall', currency: 'USD', priceType: 'daily-reference', sourceUrl: card.mtg!.sourceUrl, fetchedAt: '2026-12-06T00:00:00.000Z', status: 'available', amountByFinishMinor: card.id === missingFoilValue.id ? { nonfoil: 250 } : { nonfoil: 100, foil: 500 } }));

    expect(computePricingSummary(catalog, { ...emptyPricingCache(), prices }, 'series:mtg-final-fantasy')).toMatchObject({
      ownedValueMinor: 600,
      ownedPriced: 2,
      ownedEligible: 3,
    });
  });

  it('requests prices only for tracked sets and deduplicates provider printing IDs', () => {
    const catalog = emptyCatalog();
    catalog.sets.push(
      { id: 'set:mtg-final-fantasy:fin', seriesId: 'series:mtg-final-fantasy', name: 'FIN', tracked: true },
      { id: 'set:mtg-final-fantasy:fic', seriesId: 'series:mtg-final-fantasy', name: 'FIC', tracked: false },
    );
    const visible = mtgCard('visible', 'same-printing');
    const hidden = mtgCard('hidden', 'hidden-printing', 'set:mtg-final-fantasy:fic');
    const repeated = { ...mtgCard('repeat-id', 'same-printing'), setId: 'set:mtg-final-fantasy:fin' };
    catalog.cards.push(visible, hidden, repeated);
    expect(scryfallCardsForPricing(catalog).map((card) => card.id)).toEqual(['visible']);
  });

  it('rejects malformed cache values without affecting the app vault', () => {
    expect(parsePricingCache({ schemaVersion: 99, prices: [{ cardId: 'bad' }] })).toEqual(emptyPricingCache());
  });

  it('migrates the earlier estimate label to an accurate daily reference without losing cached values', () => {
    const migrated = parsePricingCache({
      schemaVersion: 1, lastAttemptAt: '2026-12-06T00:00:00.000Z', lastSuccessfulRefreshAt: '2026-12-06T00:00:00.000Z',
      prices: [{ cardId: 'fin-001', scryfallId: 'id', providerId: 'scryfall', currency: 'USD', priceType: 'market-estimate', sourceUrl: 'https://scryfall.com/card/fin/1', fetchedAt: '2026-12-06T00:00:00.000Z', status: 'available', amountByFinishMinor: { nonfoil: 125, foil: 250 } }],
    });
    expect(migrated.schemaVersion).toBe(2);
    expect(migrated.prices[0]).toMatchObject({ priceType: 'daily-reference', amountByFinishMinor: { nonfoil: 125, foil: 250 } });
  });

  it('refreshes once per day based on a successful refresh, not a failed attempt', () => {
    const cache = emptyPricingCache();
    expect(pricingNeedsRefresh(cache, Date.parse('2026-12-06T00:00:00.000Z'))).toBe(true);
    const failed = cachePricingResults(cache, [], '2026-12-06T00:00:00.000Z', false);
    expect(pricingNeedsRefresh(failed, Date.parse('2026-12-06T00:01:00.000Z'))).toBe(true);
    const success = cachePricingResults(cache, [], '2026-12-06T00:00:00.000Z', true);
    expect(pricingNeedsRefresh(success, Date.parse('2026-12-06T12:00:00.000Z'))).toBe(false);
    expect(pricingNeedsRefresh(success, Date.parse('2026-12-07T00:00:00.000Z'))).toBe(true);
  });
});
