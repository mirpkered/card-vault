import { describe, expect, it } from 'vitest';
import snapshot from '../public/mtg-final-fantasy-catalog.json';
import { cardStatus, completion, emptyVault, filterCards, migrateVault, MTG_COLORLESS_FILTER_VALUE, sortCardsByNumber, validateCatalog } from './domain';
import { applyMtgCatalogUpdate, parseMtgCatalogUpdate, planMtgCatalogUpdate } from './mtgCatalog';

const update = parseMtgCatalogUpdate(snapshot);

describe('Magic: The Gathering — Final Fantasy catalog', () => {
  it('contains the verified Final Fantasy product groups with stable printing identities', () => {
    expect(update.sets).toHaveLength(17);
    expect(update.cards).toHaveLength(1392);
    expect(update.cards.filter((card) => card.countsTowardSetCompletion !== false)).toHaveLength(1021);
    expect(update.cards.filter((card) => card.countsTowardSetCompletion === false)).toHaveLength(371);
    expect(new Set(update.cards.map((card) => card.id)).size).toBe(update.cards.length);
    expect(update.cards.every((card) => card.id === `card:mtg-final-fantasy:${card.mtg!.scryfallId}`)).toBe(true);
    expect(new Set(update.sets.map((set) => set.mtgSetCode))).toEqual(new Set([
      'FIN', 'FIC', 'FCA', 'PFIN', 'RFIN', 'WFIN', 'TFIN', 'TFIC', 'AFIN', 'AFIC', 'PMEI', 'PPRO', 'PW25', 'SLD',
    ]));
    expect(update.sets.find((set) => set.mtgSetCode === 'FIN')).toMatchObject({ expectedCardCount: 309, tracked: true });
    expect(update.sets.find((set) => set.mtgSetCode === 'FIC')).toMatchObject({ expectedCardCount: 400, tracked: false });
    expect(update.sets.find((set) => set.mtgSetCode === 'FCA')).toMatchObject({ expectedCardCount: 64, tracked: false });
    expect(update.sets.filter((set) => set.mtgSetCode !== 'FIN').every((set) => !set.tracked)).toBe(true);
  });

  it('contains only individual physical paper printings; sealed product names stay in source metadata', () => {
    expect(update.cards.every((card) => card.mtg?.games.includes('paper'))).toBe(true);
    expect(update.cards.every((card) => /^card:mtg-final-fantasy:[0-9a-f-]{36}$/i.test(card.id)
      && card.id === `card:mtg-final-fantasy:${card.mtg!.scryfallId}` && !!card.number && !!card.mtg!.sourceUrl)).toBe(true);
    expect(new Set(update.cards.map((card) => card.id)).size).toBe(update.cards.length);
    expect(update.cards.some((card) => /^(booster|collector|commander|starter|chocobo) (box|bundle|deck|kit)$/i.test(card.name))).toBe(false);
    expect(update.cards.filter((card) => card.mtg?.productAssociations?.includes('Chocobo Bundle'))).toHaveLength(30);
  });

  it('keeps normal and foil as image choices on one owned printing and supports double-faced cards', () => {
    const imageChoice = update.cards.find((card) => {
      const treatments = update.variants.filter((variant) => variant.cardId === card.id).map((variant) => variant.treatment);
      return treatments.includes('normal') && treatments.includes('foil');
    });
    expect(imageChoice).toBeDefined();
    expect(update.variants.filter((variant) => variant.cardId === imageChoice!.id)).toHaveLength(2);
    expect(update.cards.some((card) => card.mtg?.backImageUrl)).toBe(true);
    const doubleFaced = update.cards.find((card) => card.mtg?.backImageUrl)!;
    const faceSources = update.variants.filter((variant) => variant.cardId === doubleFaced.id).flatMap((variant) => variant.imageUrls);
    expect(faceSources.some((source) => source.face === 'front')).toBe(true);
    expect(faceSources.some((source) => source.face === 'back')).toBe(true);
    expect(update.imageCoverage).toMatchObject({ total: 1392, withImage: 1392, withoutImage: 0, percent: 100 });
    expect(update.cards.filter((card) => card.mtg?.setCode === 'FIN' && card.mtg.frontImageUrl === undefined)).toHaveLength(0);
    const adventure = update.cards.find((card) => card.mtg?.setCode === 'FIN' && card.number === '283');
    expect(adventure?.mtg?.frontImageUrl).toMatch(/^https:\/\/cards\.scryfall\.io\//);
    expect(adventure?.mtg?.backImageUrl).toBeUndefined();
  });

  it('tracks source count discrepancies without silently filling numbering gaps', () => {
    expect(update.audit.find((entry) => entry.code === 'FIN')?.sourceCountDiscrepancy).toMatch(/reports 598; English printing search returned 593/);
    expect(update.audit.find((entry) => entry.code === 'FCA')?.sourceCountDiscrepancy).toMatch(/reports 65; English printing search returned 64/);
    expect(update.cards.some((card) => card.mtg?.serialized)).toBe(true);
    expect(() => parseMtgCatalogUpdate({ ...snapshot, cards: [snapshot.cards[0], snapshot.cards[0]] })).toThrow(/invalid printing identity/);
    expect(() => parseMtgCatalogUpdate({ ...snapshot, cards: [{ ...snapshot.cards[0], mtg: { ...snapshot.cards[0].mtg, games: ['arena'] } }] })).toThrow(/invalid printing identity/);
  });

  it('identifies the documented Starter Kit, Chocobo Bundle, and Commander Game Edition printings', () => {
    const starterKit = update.cards.filter((card) => card.mtg?.productAssociations?.includes('Starter Kit'));
    expect(starterKit).toHaveLength(12);
    expect(starterKit.map((card) => card.number).sort((a, b) => Number(a) - Number(b))).toEqual(Array.from({ length: 12 }, (_, index) => String(index + 552)));
    expect(starterKit.every((card) => card.countsTowardSetCompletion === false && card.bonusLabel === 'Starter Kit')).toBe(true);
    expect(update.cards.filter((card) => card.mtg?.productAssociations?.includes('Chocobo Bundle'))).toHaveLength(30);
    expect(update.cards.find((card) => card.mtg?.scryfallId === '2903fbcf-1f10-4518-9f7f-6b61d9b6552d')?.mtg?.productAssociations)
      .toContain('FINAL FANTASY VII Commander Deck — Game Edition');
  });

  it('sorts collector numbers naturally while retaining alphabetic suffixes', () => {
    const ordered = sortCardsByNumber([
      { ...update.cards[0], number: '121a' },
      { ...update.cards[0], id: 'later', number: '100' },
      { ...update.cards[0], id: 'early', number: '12' },
      { ...update.cards[0], id: 'suffix', number: '12a' },
      { ...update.cards[0], id: 'single', number: '2' },
    ]);
    expect(ordered.map((card) => card.number)).toEqual(['2', '12', '12a', '100', '121a']);
  });

  it('composes Magic-specific filters with shared ownership and text search', () => {
    const source = update.cards[0];
    const cards = [
      { ...source, id: 'mtg-filter-1', number: '012a', name: 'Warrior of Light', rarity: 'mythic', mtg: { ...source.mtg!, colorIdentity: ['U'], treatments: ['Showcase'], associatedGames: ['Final Fantasy X'], productAssociations: ['Secret Lair: Game Over'] } },
      { ...source, id: 'mtg-filter-2', number: '012b', name: 'Warrior of Darkness', rarity: 'rare', mtg: { ...source.mtg!, colorIdentity: ['R'], treatments: ['Borderless'], associatedGames: ['Final Fantasy VII'], productAssociations: ['Chocobo Bundle'] } },
    ];
    const results = filterCards(cards, [{ cardId: cards[0].id, owned: true, updatedAt: 'now' }], 'owned', '012a', {
      mtg: { rarity: 'mythic', colorIdentity: 'U', treatment: 'Showcase', associatedGame: 'Final Fantasy X', productAssociation: 'Secret Lair: Game Over' },
    });
    expect(results.map((card) => card.id)).toEqual(['mtg-filter-1']);
    expect(filterCards(cards, [], 'missing', 'Warrior', { mtg: { rarity: 'rare' } })).toHaveLength(1);
  });

  it('filters colorless cards independently from the all-colors option', () => {
    const colorless = update.cards.find((card) => card.mtg?.colorIdentity.length === 0)!;
    const colored = update.cards.find((card) => card.mtg?.colorIdentity.join('') === 'U')!;
    expect(filterCards([colorless, colored], [], 'all', '', { mtg: { colorIdentity: MTG_COLORLESS_FILTER_VALUE } })).toEqual([colorless]);
    expect(filterCards([colorless, colored], [], 'all', '', { mtg: { colorIdentity: 'U' } })).toEqual([colored]);
  });

  it('counts only required entries for ordinary set completion', () => {
    const required = update.cards.find((card) => card.setId === 'set:mtg-final-fantasy:fin' && card.countsTowardSetCompletion !== false)!;
    const optional = update.cards.find((card) => card.setId === required.setId && card.countsTowardSetCompletion === false)!;
    expect(completion([required, optional], [
      { cardId: required.id, owned: true, updatedAt: 'now' },
      { cardId: optional.id, owned: true, updatedAt: 'now' },
    ])).toEqual({ owned: 1, total: 1, percent: 100 });
    expect(completion(update.cards.filter((card) => card.setId === required.setId), [])).toEqual({ owned: 0, total: 309, percent: 0 });
  });

  it('adds missing-only catalog entries idempotently and preserves user data, visibility, and images', () => {
    const vault = emptyVault();
    const unrelatedCard = { id: 'set:kayou-naruto-nrea02:preserved', setId: 'set:kayou-naruto-nrea02', number: 'preserved', name: 'Existing Naruto card' };
    vault.catalog.cards.push(unrelatedCard);
    vault.catalog.ownership.push({ cardId: unrelatedCard.id, owned: true, updatedAt: 'existing' });

    const firstImport = applyMtgCatalogUpdate(vault, update);
    expect(firstImport.catalog.ownership).toEqual(vault.catalog.ownership);
    const missingCard = update.cards[0];
    expect(cardStatus(missingCard.id, firstImport.catalog.ownership)).toBe('missing');
    expect(validateCatalog(firstImport.catalog)).toEqual([]);

    const version = update.variants.find((variant) => variant.cardId === missingCard.id)!;
    const preserved = migrateVault(JSON.parse(JSON.stringify({
      ...firstImport,
      catalog: {
        ...firstImport.catalog,
        sets: firstImport.catalog.sets.map((set) => set.id === missingCard.setId ? { ...set, tracked: false } : set),
        ownership: [...firstImport.catalog.ownership, { cardId: missingCard.id, owned: true, updatedAt: 'manual edit' }],
        variants: firstImport.catalog.variants.map((variant) => variant.id === version.id ? { ...variant, imageUrls: [...variant.imageUrls, { url: 'https://example.test/my-scan.jpg', source: 'user-provided' as const }] } : variant),
      },
    })));
    const refreshed = applyMtgCatalogUpdate(preserved, update);
    expect(refreshed.catalog.sets.find((set) => set.id === missingCard.setId)?.tracked).toBe(false);
    expect(refreshed.catalog.ownership.find((item) => item.cardId === missingCard.id)).toMatchObject({ owned: true, updatedAt: 'manual edit' });
    expect(refreshed.catalog.ownership.find((item) => item.cardId === unrelatedCard.id)?.owned).toBe(true);
    expect(refreshed.catalog.variants.find((item) => item.id === version.id)?.imageUrls).toContainEqual({ url: 'https://example.test/my-scan.jpg', source: 'user-provided' });
    expect(planMtgCatalogUpdate(refreshed, update).hasChanges).toBe(false);
    expect(validateCatalog(refreshed.catalog)).toEqual([]);
  });
});
