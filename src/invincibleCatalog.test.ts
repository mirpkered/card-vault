import { describe, expect, it } from 'vitest';
import snapshot from '../public/invincible-catalog.json';
import { cardStatus, emptyVault, validateCatalog } from './domain';
import { applyInvincibleCatalogUpdate, invincibleCardId, parseInvincibleCatalogUpdate, planInvincibleCatalogUpdate } from './invincibleCatalog';

const update = parseInvincibleCatalogUpdate(snapshot);

describe('Invincible Keepsake catalog', () => {
  it('matches both official checklist sizes and sequential base numbers', () => {
    expect(update.sets.map((set) => [set.name, set.cardCount])).toEqual([['Season 1', 601], ['Season 2', 608]]);
    expect(update.cards).toHaveLength(1209);
    for (const set of update.sets) {
      const numbers = new Set(update.cards.filter((card) => card.setId === set.id).map((card) => card.number));
      expect(numbers.size).toBe(set.name === 'Season 1' ? 601 : 603);
      for (let number = 1; number <= 600; number++) expect(numbers.has(String(number))).toBe(true);
    }
    expect(update.cards.filter((card) => card.number === 'AUTO')).toHaveLength(6);
    expect(new Set(update.cards.map((card) => invincibleCardId(card.setId, card.number, card.name))).size).toBe(1209);
  });

  it('rejects duplicate identities and incomplete snapshots before an import can run', () => {
    expect(() => parseInvincibleCatalogUpdate({ ...snapshot, cards: [snapshot.cards[0], snapshot.cards[0]] })).toThrow(/repeats card identity/);
    expect(() => parseInvincibleCatalogUpdate({ ...snapshot, cards: snapshot.cards.slice(1) })).toThrow(/has \d+ rows; expected/);
  });

  it('adds every catalog card as Missing, preserves existing data, and is idempotent', () => {
    const vault = emptyVault();
    vault.catalog.series.push({ id: 'series:test-preservation', name: 'Preservation fixture', category: 'cards' });
    vault.catalog.sets.push({ id: 'set:test-preservation', seriesId: 'series:test-preservation', name: 'Fixture', tracked: true });
    const existing = { id: 'test:unrelated', setId: 'set:test-preservation', number: '1', name: 'Unrelated item' };
    vault.catalog.cards.push(existing);
    vault.catalog.ownership.push({ cardId: existing.id, owned: true, updatedAt: 'before-import' });

    const first = applyInvincibleCatalogUpdate(vault, update);
    expect(first.catalog.cards).toHaveLength(vault.catalog.cards.length + update.cards.length);
    expect(first.catalog.ownership).toEqual(vault.catalog.ownership);
    expect(cardStatus(invincibleCardId(update.cards[0].setId, update.cards[0].number, update.cards[0].name), first.catalog.ownership)).toBe('missing');
    expect(validateCatalog(first.catalog)).toEqual([]);

    const sample = update.cards[0];
    const sampleId = invincibleCardId(sample.setId, sample.number, sample.name);
    const edited = { ...first, catalog: { ...first.catalog, ownership: [...first.catalog.ownership, { cardId: sampleId, owned: true, updatedAt: 'user-edit' }], sets: first.catalog.sets.map((set) => set.id === sample.setId ? { ...set, tracked: false } : set) } };
    const repeated = applyInvincibleCatalogUpdate(edited, update);
    expect(planInvincibleCatalogUpdate(repeated, update)).toMatchObject({ hasChanges: false, cardsToAdd: 0, setsToAdd: 0, conflicts: [] });
    expect(repeated.catalog.ownership.find((item) => item.cardId === sampleId)).toMatchObject({ owned: true, updatedAt: 'user-edit' });
    expect(repeated.catalog.ownership.find((item) => item.cardId === existing.id)?.owned).toBe(true);
    expect(repeated.catalog.sets.find((set) => set.id === sample.setId)?.tracked).toBe(false);
  });
});
