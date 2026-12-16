import { describe, expect, it } from 'vitest';
import { emptyVault, validateVault } from './domain';
import { getSuperchargersFlatCategoryItems, withSuperchargersChecklist } from './skylandersSuperchargers';

function fixture() {
  const vault = emptyVault();
  const seriesId = 'series:misc:example';
  const gameId = 'set:misc:user-superchargers';
  vault.catalog.series.push({ id: seriesId, category: 'misc', name: 'Skylanders' });
  vault.catalog.sets.push({ id: gameId, seriesId, tracked: true, name: 'SuperChargers' });
  return { vault, seriesId, gameId };
}
describe('SuperChargers checklist', () => {
  it('is additive, idempotent and does not touch a game from another collection', () => {
    const { vault, gameId } = fixture();
    expect(withSuperchargersChecklist(vault, 'different-game')).toBe(vault);
    const expanded = withSuperchargersChecklist(vault, gameId);
    const children = expanded.catalog.sets.filter(set => set.parentSetId === gameId);
    expect(children.map(set => expanded.catalog.cards.filter(card => card.setId === set.id).length)).toEqual([20, 18, 36, 4]);
    expect(expanded.catalog.ownership).toBe(vault.catalog.ownership);
    expect(new Set(expanded.catalog.cards.map(card => card.id)).size).toBe(expanded.catalog.cards.length);
    expect(validateVault(expanded)).toBe(true);
    expect(withSuperchargersChecklist(expanded, gameId)).toBe(expanded);
  });
  it('shows exact flat matches without replacing existing records, artwork, or ownership', () => {
    const { vault, gameId } = fixture();
    const existing = { id: 'existing', setId: gameId, number: 'old', name: 'Dark Hot Streak' };
    const unknown = { id: 'unknown', setId: gameId, number: 'custom', name: 'My custom item' };
    const image = { id: 'existing:default', cardId: existing.id, name: 'Default', imageUrls: [{ url: 'https://example.com/toy.png', source: 'user-provided' as const }] };
    const owned = { cardId: existing.id, owned: true, updatedAt: '2026-12-16T12:00:00Z' };
    vault.catalog.cards.push(existing, unknown);
    vault.catalog.variants.push(image);
    vault.catalog.ownership.push(owned);
    const expanded = withSuperchargersChecklist(vault, gameId);
    expect(expanded.catalog.cards.filter(card => card.name === 'Dark Hot Streak')).toEqual([existing]);
    expect(expanded.catalog.cards.find(card => card.id === unknown.id)).toBe(unknown);
    expect(getSuperchargersFlatCategoryItems(expanded.catalog, gameId, gameId + ':superchargers-vehicles')).toEqual([existing]);
    expect(expanded.catalog.variants.at(-1)).toBe(image);
    expect(expanded.catalog.ownership.at(-1)).toBe(owned);
    expect(validateVault(expanded)).toBe(true);
  });
  it('leaves ambiguous duplicate names unclassified and does not add another copy', () => {
    const { vault, gameId } = fixture();
    for (const id of ['one', 'two']) vault.catalog.cards.push({ id, setId: gameId, number: id, name: 'Hot Streak' });
    const expanded = withSuperchargersChecklist(vault, gameId);
    expect(expanded.catalog.cards.filter(item => item.name === 'Hot Streak')).toHaveLength(2);
    expect(getSuperchargersFlatCategoryItems(expanded.catalog, gameId, gameId + ':superchargers-vehicles')).toEqual([]);
  });
});
