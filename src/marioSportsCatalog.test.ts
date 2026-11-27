import { describe, expect, it } from 'vitest';
import { completion, emptyVault, sortCardsByNumber, validateCatalog } from './domain';
import snapshot from '../public/mario-sports-superstars-catalog.json';
import {
  applyMarioSportsCatalogUpdate,
  marioSportsCardId,
  parseMarioSportsCatalogUpdate,
  planMarioSportsCatalogUpdate,
} from './marioSportsCatalog';

describe('Mario Sports Superstars catalog import', () => {
  it('validates all official numbers, characters, sports, combinations, image links, and dimensions', () => {
    const update = parseMarioSportsCatalogUpdate(snapshot);
    expect(update.cards).toHaveLength(90);
    expect(update.cards.map((card) => card.number)).toEqual(Array.from({ length: 90 }, (_, index) => String(index + 1).padStart(3, '0')));
    expect(new Set(update.cards.map((card) => card.character)).size).toBe(18);
    expect(new Set(update.cards.map((card) => card.sport)).size).toBe(5);
    expect(update.sports).toEqual(['Soccer', 'Baseball', 'Tennis', 'Golf', 'Horse Racing']);
    expect(update.characters).toHaveLength(18);
    expect(update.cards.filter((card) => card.sport === 'Soccer')).toHaveLength(18);
    for (const sport of update.sports) expect(update.cards.filter((card) => card.sport === sport)).toHaveLength(18);
    for (const character of update.characters) expect(update.cards.filter((card) => card.character === character)).toHaveLength(5);
    expect(new Set(update.cards.map((card) => `${card.character}\u0000${card.sport}`)).size).toBe(90);
    expect(new Set(update.cards.map((card) => card.sha256)).size).toBe(90);
    expect(update.cards.every((card) => card.imageUrl.startsWith('https://mario.wiki.gallery/images/'))).toBe(true);
    expect(update.cards.every((card) => card.imageLicense === 'Fair use scan')).toBe(true);
    expect(update.series).toMatchObject({ releaseYear: 2017, platform: 'Nintendo 3DS', collectionType: 'Nintendo amiibo cards' });
  });

  it('rejects incomplete, incorrectly numbered, remapped, or unapproved image sources', () => {
    const update = parseMarioSportsCatalogUpdate(snapshot);
    expect(() => parseMarioSportsCatalogUpdate({ ...update, cards: update.cards.slice(1) })).toThrow('metadata structure');
    expect(() => parseMarioSportsCatalogUpdate({ ...update, cards: update.cards.map((card, index) => index === 0 ? { ...card, number: '090' } : card) })).toThrow('identity');
    expect(() => parseMarioSportsCatalogUpdate({ ...update, cards: update.cards.map((card, index) => index === 0 ? { ...card, imageUrl: 'https://example.com/card.png' } : card) })).toThrow('identity');
    expect(() => parseMarioSportsCatalogUpdate({ ...update, cards: update.cards.map((card, index) => index === 0 ? { ...card, sha256: update.cards[1].sha256 } : card) })).toThrow('hash');
  });

  it('uses set-namespaced card IDs so card 001 cannot collide with a different set', () => {
    expect(marioSportsCardId('001')).toBe('card:set:amiibo:mario-sports-superstars:1');
    expect(marioSportsCardId('001')).not.toBe('set:kayou-naruto-nrea02:001');
  });

  it('reconciles the existing 90-card Mario catalog in place and preserves its set visibility', () => {
    const update = parseMarioSportsCatalogUpdate(snapshot);
    const vault = emptyVault();
    vault.catalog.series.push({
      id: 'series:amiibo-mario-sports-superstars-cards', franchiseId: 'franchise:mario',
      name: 'Mario Sports Superstars amiibo Cards', category: 'cards',
    });
    vault.catalog.sets.push({
      id: 'set:amiibo:mario-sports-superstars', seriesId: 'series:amiibo-mario-sports-superstars-cards',
      name: 'Mario Sports Superstars', expectedCardCount: 90, tracked: false,
    });
    vault.catalog.cards = update.cards.map((entry) => ({
      id: marioSportsCardId(entry.number), setId: 'set:amiibo:mario-sports-superstars',
      number: String(Number(entry.number)), name: `${entry.character} - ${entry.sport}`,
    }));

    expect(planMarioSportsCatalogUpdate(vault, update)).toMatchObject({
      setCount: 0, cardsToAdd: 0, imagesToAdd: 90, ownershipToSeed: 90, metadataToUpdate: 91, conflicts: [], hasChanges: true,
    });
    const imported = applyMarioSportsCatalogUpdate(vault, update);
    const cards = imported.catalog.cards.filter((card) => card.setId === update.set.id);
    expect(cards).toHaveLength(90);
    expect(cards[0]).toMatchObject({ id: marioSportsCardId('001'), number: '001', name: 'Mario', character: 'Mario', sport: 'Soccer' });
    expect(imported.catalog.sets.find((set) => set.id === update.set.id)?.tracked).toBe(false);
    expect(imported.catalog.series.find((series) => series.id === update.series.id)).toMatchObject({
      name: 'Mario Sports Superstars', releaseYear: 2017, platform: 'Nintendo 3DS', collectionType: 'Nintendo amiibo cards',
    });
    expect(imported.catalog.ownership.filter((item) => cards.some((card) => card.id === item.cardId))).toHaveLength(90);
    expect(completion(cards, imported.catalog.ownership)).toEqual({ owned: 90, total: 90, percent: 100 });
    expect(validateCatalog(imported.catalog)).toEqual([]);
  });

  it('adds one tracked set, 90 exact images, and all 90 confirmed owned quantities', () => {
    const update = parseMarioSportsCatalogUpdate(snapshot);
    const vault = emptyVault();
    expect(planMarioSportsCatalogUpdate(vault, update)).toMatchObject({ setCount: 1, cardsToAdd: 90, imagesToAdd: 90, ownershipToSeed: 90, conflicts: [], hasChanges: true });
    const imported = applyMarioSportsCatalogUpdate(vault, update);
    const cards = imported.catalog.cards.filter((card) => card.setId === update.set.id);
    expect(sortCardsByNumber([...cards].reverse()).map((card) => card.number)).toEqual(update.cards.map((card) => card.number));
    const ownership = imported.catalog.ownership.filter((item) => cards.some((card) => card.id === item.cardId));
    expect(cards).toHaveLength(90);
    expect(imported.catalog.variants.filter((variant) => cards.some((card) => card.id === variant.cardId))).toHaveLength(90);
    expect(imported.catalog.sets.find((set) => set.id === update.set.id)).toMatchObject({ tracked: true, expectedCardCount: 90 });
    expect(imported.catalog.publishers).toContainEqual(update.publisher);
    expect(imported.catalog.franchises).toContainEqual(update.franchise);
    expect(imported.catalog.series).toContainEqual(update.series);
    expect(ownership).toHaveLength(90);
    expect(ownership.every((item) => item.personal === 1 && item.duplicates === 0 && item.duplicatesKnown === false && item.incoming === 0)).toBe(true);
    expect(completion(cards, imported.catalog.ownership)).toEqual({ owned: 90, total: 90, percent: 100 });
    expect(validateCatalog(imported.catalog)).toEqual([]);
    expect(planMarioSportsCatalogUpdate(imported, update).hasChanges).toBe(false);
  });

  it('keeps manual zero or edited ownership, user images, and set visibility on repeated imports', () => {
    const update = parseMarioSportsCatalogUpdate(snapshot);
    const imported = applyMarioSportsCatalogUpdate(emptyVault(), update);
    imported.catalog.sets.find((set) => set.id === update.set.id)!.tracked = false;
    const manualMissing = imported.catalog.ownership.find((item) => item.cardId === marioSportsCardId('001'))!;
    manualMissing.personal = 0;
    manualMissing.duplicates = 0;
    manualMissing.duplicatesKnown = true;
    const changed = imported.catalog.ownership.find((item) => item.cardId === marioSportsCardId('002'))!;
    changed.personal = 3;
    changed.duplicates = 2;
    const personalImage = {
      id: `${marioSportsCardId('001')}:personal-photo`, cardId: marioSportsCardId('001'), name: 'My card photo',
      imageUrls: [{ url: 'https://example.test/my-card.jpg', source: 'user-provided' as const }],
    };
    imported.catalog.variants.push(personalImage);
    const second = applyMarioSportsCatalogUpdate(imported, update);
    expect(second.catalog.sets.find((set) => set.id === update.set.id)?.tracked).toBe(false);
    expect(second.catalog.ownership.find((item) => item.cardId === marioSportsCardId('001'))).toMatchObject({ personal: 0, duplicates: 0, duplicatesKnown: true });
    expect(second.catalog.ownership.find((item) => item.cardId === marioSportsCardId('002'))).toMatchObject({ personal: 3, duplicates: 2 });
    expect(second.catalog.variants).toContainEqual(personalImage);
    expect(second.catalog.ownership.filter((item) => item.cardId.startsWith(`card:${update.set.id}:`))).toHaveLength(90);
  });

  it('preserves an existing zero inventory row and seeds only cards without a row', () => {
    const update = parseMarioSportsCatalogUpdate(snapshot);
    const vault = emptyVault();
    const existing = { cardId: marioSportsCardId('001'), personal: 0, duplicates: 0, duplicatesKnown: true, incoming: 0, updatedAt: 'manual' };
    vault.catalog.ownership.push(existing);
    const imported = applyMarioSportsCatalogUpdate(vault, update);
    expect(imported.catalog.ownership).toHaveLength(90);
    expect(imported.catalog.ownership.find((item) => item.cardId === existing.cardId)).toEqual(existing);
    expect(imported.catalog.ownership.filter((item) => item.cardId !== existing.cardId).every((item) => item.personal === 1)).toBe(true);
  });
});
