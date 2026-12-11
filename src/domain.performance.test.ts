import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { filterCards, type CardDefinition, type Ownership } from './domain';

describe('synthetic large-catalog performance smoke', () => {
  it('filters a representative 5,800-card collection without losing ownership matches', () => {
    const count = 5800;
    const cards: CardDefinition[] = Array.from({ length: count }, (_, index) => ({
      id: `synthetic:union-arena:${index}`,
      setId: 'synthetic:set',
      number: String(index + 1).padStart(4, '0'),
      name: `Synthetic Card ${index + 1}`,
    }));
    const ownership: Ownership[] = cards.map((card, index) => ({ cardId: card.id, owned: index % 2 === 0, updatedAt: '2026-12-07T00:00:00.000Z' }));
    const times: number[] = [];
    let result: CardDefinition[] = [];
    for (let run = 0; run < 5; run += 1) {
      const start = performance.now();
      result = filterCards(cards, ownership, 'owned');
      times.push(performance.now() - start);
    }
    expect(result).toHaveLength(count / 2);
    console.log(`SYNTHETIC_5800_CARD_OWNED_FILTER_MS=${times.map((time) => time.toFixed(2)).join(',')}`);
  });

  it('profiles snapshot preparation at the combined-catalog scale without real inventory data', () => {
    const count = 16466;
    const cards: CardDefinition[] = Array.from({ length: count }, (_, index) => ({
      id: `synthetic:combined:${index + 1}`,
      setId: `synthetic:set:${Math.floor(index / 100)}`,
      number: String(index + 1),
      name: `Synthetic collectible ${index + 1}`,
    }));
    const ownership: Ownership[] = cards.map((card, index) => ({
      cardId: card.id,
      owned: index % 2 === 0,
      updatedAt: '2026-12-07T00:00:00.000Z',
    }));
    const vaultSnapshot = { schemaVersion: 1, catalog: { cards, ownership } };
    const serializeStart = performance.now();
    const serialized = JSON.stringify(vaultSnapshot);
    const serializeMs = performance.now() - serializeStart;
    const filterStart = performance.now();
    const ownedCards = filterCards(cards, ownership, 'owned');
    const filterMs = performance.now() - filterStart;

    expect(ownedCards).toHaveLength(Math.ceil(count / 2));
    expect(JSON.parse(serialized).catalog.cards).toHaveLength(count);
    console.log(`SYNTHETIC_16466_CARD_SNAPSHOT_BYTES=${new TextEncoder().encode(serialized).byteLength}`);
    console.log(`SYNTHETIC_16466_CARD_SERIALIZE_MS=${serializeMs.toFixed(2)}`);
    console.log(`SYNTHETIC_16466_CARD_OWNED_FILTER_MS=${filterMs.toFixed(2)}`);
  });
});
