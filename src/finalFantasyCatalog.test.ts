import { describe, expect, it } from 'vitest';
import { completion, emptyVault, fullArtBonusCardId } from './domain';
import catalogData from '../public/fftcg-catalog.json';
import previousMemoriesData from './fixtures/fftcg-memories-of-life-v1.json';
import {
  applyFinalFantasyCatalogUpdate,
  parseFinalFantasyCatalogUpdate,
  planFinalFantasyCatalogUpdate,
} from './finalFantasyCatalog';

describe('Final Fantasy TCG catalog import', () => {
  it('accepts every official browser set and all set-specific card definitions', () => {
    const update = parseFinalFantasyCatalogUpdate(catalogData);
    expect(update.schemaVersion).toBe(4);
    expect(update.sets).toHaveLength(34);
    expect(update.cards).toHaveLength(4422);
    expect(update.sourceCardCount).toBe(4391);
    expect(update.sets.find((set) => set.name === 'Memories of Life')?.cardCount).toBe(134);
    expect(update.cards.filter((card) => !card.name || !card.rarity)).toHaveLength(8);
    expect(update.cards.find((card) => card.number === '30-086C/6-106H')).toMatchObject({ name: 'Aymeric', rarity: 'C' });
    expect(update.sets.filter((set) => set.trackedByDefault).map((set) => set.name)).toEqual(['Memories of Life']);
    expect(update.cards.every((card) => card.imageUrls.length > 0)).toBe(true);
    expect(update.cards.every((card) => card.variants.some((variant) => variant.treatment === 'normal') && card.variants.some((variant) => variant.treatment === 'foil'))).toBe(true);
    const versionTotals = update.cards.flatMap((card) => card.variants).reduce<Record<string, number>>((counts, variant) => ({ ...counts, [variant.treatment]: (counts[variant.treatment] ?? 0) + 1 }), {});
    expect(versionTotals).toMatchObject({ normal: 4422, foil: 4422, 'full-art': 772 });
    const caius = update.cards.find((card) => card.setId.endsWith(':hidden-trials') && card.number === '23-002L')!;
    expect(caius.variants.map((variant) => [variant.treatment, variant.imageUrls[0]])).toEqual([
      ['normal', 'https://fftcg.cdn.sewest.net/images/cards/full/23-002L_eg.jpg'],
      ['foil', 'https://fftcg.cdn.sewest.net/images/cards/full/23-002L_eg_Premium.jpg'],
      ['full-art', 'https://fftcg.cdn.sewest.net/images/cards/full/23-002L_eg_FL.jpg'],
    ]);
    const memories = update.sets.find((set) => set.name === 'Memories of Life')!;
    expect(update.cards.filter((card) => card.setId === memories.id && card.variants.some((variant) => variant.treatment === 'full-art'))).toHaveLength(35);
    expect(update.cards.find((card) => card.setId === memories.id && card.number === '7-034L')?.variants).toContainEqual(expect.objectContaining({ treatment: 'special', name: 'Noir' }));
  });

  it('routes direct Starter codes by printed Opus prefix and reconciles the full Starter checklist', () => {
    const update = parseFinalFantasyCatalogUpdate(catalogData);
    const starterCards = update.cards.filter((card) => /^\d{1,2}-\d{3}S$/.test(card.number));
    const countBySet = new Map(update.sets.map((set) => [set.name, starterCards.filter((card) => card.setId === set.id).length]));
    expect(countBySet.get("Rebellion's Call")).toBe(10);
    expect(starterCards.filter((card) => card.setId.endsWith(':beyond-destiny') && card.number.startsWith('21-'))).toHaveLength(10);
    expect(starterCards.filter((card) => card.setId.endsWith(':journey-of-discovery') && card.number.startsWith('27-'))).toHaveLength(8);
    expect(starterCards).toHaveLength(184);
    expect(new Set(starterCards.map((card) => card.number)).size).toBe(starterCards.length);
    expect(starterCards.every((card) => update.sets.find((set) => set.id === card.setId)?.rarityScheme.includes('S'))).toBe(true);

    const opus17 = starterCards.filter((card) => card.setId.endsWith(':rebellion-s-call')).sort((a, b) => a.number.localeCompare(b.number));
    expect(opus17.map((card) => card.number)).toEqual(Array.from({ length: 10 }, (_, index) => `17-${String(index + 131).padStart(3, '0')}S`));
    expect(opus17.map((card) => card.name)).toEqual(['Kain', 'Zeromus', 'Scarmiglione', 'Baigan', 'Edge', 'Kain', 'Rydia', 'Rosa', 'Cecil', 'Golbez']);
    expect(opus17.filter((card) => card.variants.some((variant) => variant.treatment === 'full-art')).map((card) => card.number)).toEqual(['17-132S', '17-133S', '17-136S', '17-139S', '17-140S']);
    expect(update.cards.filter((card) => /^27-\d{3}S$/.test(card.number) && card.variants.some((variant) => variant.treatment === 'full-art')).map((card) => card.number)).toEqual(['27-123S', '27-124S']);
    const imported = applyFinalFantasyCatalogUpdate(emptyVault(), update);
    const opus17Definitions = imported.catalog.cards.filter((card) => card.setId.endsWith(':rebellion-s-call'));
    expect(completion(opus17Definitions, imported.catalog.ownership)).toEqual({ owned: 0, total: 141, percent: 0 });

    const oldOpus21Ids = ['21-125S', '21-126S', '21-127S', '21-128S', '21-129S', '21-130S', '21-131S', '21-132S', '21-133S', '21-134S'];
    expect(oldOpus21Ids.every((number) => update.cards.find((card) => card.number === number)?.id === `set:final-fantasy-tcg:dissidia-collection-set:${number}`)).toBe(true);
  });

  it('accepts and prefix-routes future official Opus releases without changing existing sets', () => {
    const current = parseFinalFantasyCatalogUpdate(catalogData);
    const futureSetId = 'set:final-fantasy-tcg:opus-xxxi';
    const imageUrl = 'https://fftcg.cdn.sewest.net/images/cards/full/31-001S_eg.jpg';
    const future = parseFinalFantasyCatalogUpdate({
      ...current,
      sets: [
        ...current.sets.slice(0, 30),
        { id: futureSetId, seriesId: 'series:final-fantasy-tcg', name: 'Opus XXXI', cardCount: 1, rarityScheme: ['S'], rarityCounts: { S: 1 }, trackedByDefault: false },
        ...current.sets.slice(30),
      ],
      cards: [
        ...current.cards,
        {
          setId: futureSetId, number: '31-001S', name: 'Future Starter', rarity: 'S', imageUrls: [imageUrl],
          variants: [
            { treatment: 'normal', name: 'Normal', imageUrls: [imageUrl] },
            { treatment: 'foil', name: 'Foil', imageUrls: [imageUrl], imageNote: 'The foil finish is not visible in Square Enix’s available catalog image.' },
          ],
        },
      ],
    });
    expect(future.sets[30].name).toBe('Opus XXXI');
    expect(future.cards.find((card) => card.number === '31-001S')?.setId).toBe(futureSetId);
    const imported = applyFinalFantasyCatalogUpdate(emptyVault(), future);
    expect(imported.catalog.cards.find((card) => card.number === '31-001S')?.setId).toBe(futureSetId);
    expect(imported.catalog.ownership).toEqual([]);
  });

  it('rejects a missing set, incomplete set, duplicate identity, or unapproved image URL', () => {
    const update = parseFinalFantasyCatalogUpdate(catalogData);
    expect(() => parseFinalFantasyCatalogUpdate({ ...update, sets: update.sets.slice(1) })).toThrow('full official set list');
    expect(() => parseFinalFantasyCatalogUpdate({ ...update, cards: update.cards.slice(1) })).toThrow('incomplete');
    const duplicate = [...update.cards];
    duplicate[1] = { ...duplicate[1], setId: duplicate[0].setId, number: duplicate[0].number };
    expect(() => parseFinalFantasyCatalogUpdate({ ...update, cards: duplicate })).toThrow('repeats card identity');
    expect(() => parseFinalFantasyCatalogUpdate({
      ...update,
      cards: update.cards.map((card, index) => index === 0 ? { ...card, imageUrls: ['https://example.com/card.jpg'] } : card),
    })).toThrow('invalid identity, details, or image source');
    expect(() => parseFinalFantasyCatalogUpdate({
      ...update,
      cards: update.cards.map((card, index) => index === 0 ? { ...card, variants: card.variants.slice(1) } : card),
    })).toThrow('variant details that do not match');
  });

  it('expands the earlier 118-card checklist without changing ownership or user images', () => {
    const update = parseFinalFantasyCatalogUpdate(catalogData);
    const old = previousMemoriesData as { release: { id: string; seriesId: string; name: string; releaseNumber: string; expectedCardCount: number; rarityScheme: string[] }; cards: { number: string; name: string; rarity: string; imageUrl: string }[]; cataloguedAt: string };
    const vault = emptyVault();
    vault.catalog.publishers.push({ id: 'publisher:square-enix', name: 'Square Enix' });
    vault.catalog.franchises.push({ id: 'franchise:final-fantasy', publisherId: 'publisher:square-enix', name: 'Final Fantasy' });
    vault.catalog.series.push({ id: old.release.seriesId, franchiseId: 'franchise:final-fantasy', name: 'Final Fantasy TCG', category: 'cards' });
    vault.catalog.sets.push({ ...old.release, tracked: true });
    for (const entry of old.cards) {
      const id = `${old.release.id}:${entry.number}`;
      vault.catalog.cards.push({ id, setId: old.release.id, number: entry.number, name: entry.name, rarity: entry.rarity });
      vault.catalog.variants.push({ id: `${id}:square-enix-official`, cardId: id, name: 'Official card image', imageUrls: [{ url: entry.imageUrl, source: 'verified-remote', verifiedAt: old.cataloguedAt }] });
    }
    const ownedCardId = `${old.release.id}:${old.cards[0].number}`;
    const ownership = { cardId: ownedCardId, owned: true, updatedAt: '2026-11-15T00:00:00.000Z' };
    const userImage = { id: ownedCardId + ':personal-photo', cardId: ownedCardId, name: 'Personal photo', imageUrls: [{ url: 'https://example.com/my-card.jpg', source: 'user-provided' as const }] };
    vault.catalog.ownership.push(ownership);
    vault.catalog.variants.push(userImage);

    const fullArtCount = update.cards.filter((entry) => entry.variants.some((variant) => variant.treatment === 'full-art')).length;
    expect(planFinalFantasyCatalogUpdate(vault, update)).toMatchObject({ setsToAdd: 33, cardsToAdd: update.cards.length - 118 + fullArtCount, conflicts: [], hasChanges: true });
    const imported = applyFinalFantasyCatalogUpdate(vault, update);
    const memories = update.sets.find((set) => set.name === 'Memories of Life')!;

    expect(imported.catalog.sets.filter((set) => set.seriesId === 'series:final-fantasy-tcg')).toHaveLength(34);
    expect(imported.catalog.sets.find((set) => set.id === memories.id)).toMatchObject({ expectedCardCount: 134, tracked: true });
    expect(imported.catalog.sets.filter((set) => set.seriesId === 'series:final-fantasy-tcg' && set.tracked).map((set) => set.name)).toEqual(['Memories of Life']);
    expect(imported.catalog.cards.filter((card) => card.setId === memories.id && card.countsTowardSetCompletion !== false)).toHaveLength(134);
    expect(imported.catalog.cards.filter((card) => card.setId === memories.id && card.countsTowardSetCompletion === false)).toHaveLength(35);
    expect(imported.catalog.ownership).toEqual([ownership]);
    expect(imported.catalog.variants).toContainEqual(userImage);
    const officialVariant = imported.catalog.variants.find((variant) => variant.id === `${ownedCardId}:square-enix-official`)!;
    expect(officialVariant.imageUrls.map((image) => image.url)).toEqual([old.cards[0].imageUrl]);
    const newNormal = imported.catalog.variants.find((variant) => variant.id === `${ownedCardId}:fftcg:normal`);
    expect(newNormal).toMatchObject({ name: 'Normal', treatment: 'normal' });
    expect(newNormal?.imageUrls.map((image) => image.url)).toEqual(update.cards.find((card) => card.setId === memories.id && card.number === old.cards[0].number)?.variants.find((variant) => variant.treatment === 'normal')?.imageUrls);
    expect(imported.catalog.variants.find((variant) => variant.id === `${ownedCardId}:fftcg:foil`)).toMatchObject({ name: 'Foil', treatment: 'foil' });
    expect(planFinalFantasyCatalogUpdate(vault, update).hasChanges).toBe(true);
  });

    it('creates Normal/Foil variants and a separate optional Full Art entry', () => {
    const update = parseFinalFantasyCatalogUpdate(catalogData);
    const imported = applyFinalFantasyCatalogUpdate(emptyVault(), update);
    const caius = update.cards.find((card) => card.setId.endsWith(':hidden-trials') && card.number === '23-002L')!;
    const cardId = `${caius.setId}:${caius.number}`;
    const fullArtCardId = fullArtBonusCardId(cardId);
    const fullArtVariantId = `${cardId}:fftcg:full-art`;
    imported.catalog.ownership.push(
      { cardId, owned: true, updatedAt: '2026-11-16' },
      { cardId: fullArtCardId, owned: true, updatedAt: '2026-11-16' },
    );
    expect(imported.catalog.ownership.filter((item) => item.cardId === cardId)).toHaveLength(1);
    expect(imported.catalog.ownership.find((item) => item.cardId === fullArtCardId)).toMatchObject({ owned: true });
    expect(imported.catalog.cards.filter((item) => item.id === cardId)).toHaveLength(1);
    expect(imported.catalog.cards.find((item) => item.id === fullArtCardId)).toMatchObject({ countsTowardSetCompletion: false, relatedCardId: cardId, bonusLabel: 'Full Art' });
    expect(imported.catalog.variants.find((variant) => variant.id === fullArtVariantId)).toMatchObject({ cardId: fullArtCardId, treatment: 'full-art' });
    expect(imported.catalog.ownership.filter((item) => item.owned)).toHaveLength(2);
    expect(completion(imported.catalog.cards.filter((item) => item.id === cardId || item.id === fullArtCardId), imported.catalog.ownership)).toEqual({ owned: 1, total: 1, percent: 100 });
    expect(completion([imported.catalog.cards.find((item) => item.id === fullArtCardId)!], [{ cardId: fullArtCardId, owned: true, updatedAt: '2026-11-16' }])).toEqual({ owned: 0, total: 0, percent: 0 });
  });

  it('keeps Boolean ownership unchanged when the catalog refresh adds artwork variants', () => {
    const update = parseFinalFantasyCatalogUpdate(catalogData);
    const imported = applyFinalFantasyCatalogUpdate(emptyVault(), update);
    const card = update.cards.find((entry) => entry.number === '23-002L' && entry.setId.endsWith(':hidden-trials'))!;
    const cardId = `${card.setId}:${card.number}`;
    imported.catalog.ownership.push({ cardId, owned: false, updatedAt: 'manual' });
    const refreshed = applyFinalFantasyCatalogUpdate(imported, update);
    expect(refreshed.catalog.ownership.find((item) => item.cardId === cardId)).toEqual({ cardId, owned: false, updatedAt: 'manual' });
  });

  it('moves the misfiled Opus 21 Starter records without changing their IDs or ownership', () => {
    const update = parseFinalFantasyCatalogUpdate(catalogData);
    const vault = emptyVault();
    const dissidiaId = 'set:final-fantasy-tcg:dissidia-collection-set';
    const beyondId = 'set:final-fantasy-tcg:beyond-destiny';
    const opus21 = update.cards.filter((card) => card.number.startsWith('21-') && card.number.endsWith('S'));
    vault.catalog.sets.push(
      { id: dissidiaId, seriesId: 'series:final-fantasy-tcg', name: 'Dissidia Collection Set', tracked: false, expectedCardCount: 11 },
      { id: beyondId, seriesId: 'series:final-fantasy-tcg', name: 'Beyond Destiny', tracked: true, expectedCardCount: 124 },
    );
    for (const entry of opus21) {
      const id = entry.id!;
      vault.catalog.cards.push({ id, setId: dissidiaId, number: entry.number, name: entry.name, rarity: 'S' });
      for (const treatment of ['normal', 'foil'] as const) {
        vault.catalog.variants.push({ id: `${id}:fftcg:${treatment}`, cardId: id, name: treatment === 'normal' ? 'Normal' : 'Foil', treatment, imageUrls: [] });
      }
      if (entry.number === '21-134S') {
        const bonusId = fullArtBonusCardId(id);
        vault.catalog.cards.push({ id: bonusId, setId: dissidiaId, number: entry.number, name: 'Bartz · Full Art', rarity: 'S', relatedCardId: id, countsTowardSetCompletion: false, bonusLabel: 'Full Art' });
        vault.catalog.variants.push({ id: `${id}:fftcg:full-art`, cardId: bonusId, name: 'Full Art', treatment: 'full-art', imageUrls: [] });
        vault.catalog.ownership.push({ cardId: bonusId, owned: true, updatedAt: 'physical-confirmation' });
      }
      if (entry.number === '21-125S') vault.catalog.ownership.push({ cardId: id, owned: true, updatedAt: 'physical-confirmation' });
    }
    const ownershipBefore = structuredClone(vault.catalog.ownership);
    expect(planFinalFantasyCatalogUpdate(vault, update).conflicts).toEqual([]);
    const refreshed = applyFinalFantasyCatalogUpdate(vault, update);
    expect(refreshed.catalog.ownership).toEqual(ownershipBefore);
    for (const entry of opus21) expect(refreshed.catalog.cards.find((card) => card.id === entry.id)?.setId).toBe(beyondId);
    const fullArtCardId = fullArtBonusCardId(opus21.find((entry) => entry.number === '21-134S')!.id!);
    expect(refreshed.catalog.cards.find((card) => card.id === fullArtCardId)?.setId).toBe(beyondId);
    expect(refreshed.catalog.variants.find((variant) => variant.id === `${opus21.find((entry) => entry.number === '21-134S')!.id}:fftcg:full-art`)?.cardId).toBe(fullArtCardId);
    expect(refreshed.catalog.sets.find((set) => set.id === dissidiaId)?.tracked).toBe(false);
    expect(refreshed.catalog.ownership.some((record) => record.cardId.includes('17-131S') || record.cardId.includes('27-122S'))).toBe(false);
  });

  it('preserves an explicit hidden-set choice and pauses when a parent identity conflicts', () => {
    const update = parseFinalFantasyCatalogUpdate(catalogData);
    const vault = emptyVault();
    vault.catalog.publishers.push({ id: 'publisher:square-enix', name: 'Different publisher' });
    const before = JSON.stringify(vault);
    expect(planFinalFantasyCatalogUpdate(vault, update).conflicts).toContain('Publisher publisher:square-enix already exists with different details.');
    expect(() => applyFinalFantasyCatalogUpdate(vault, update)).toThrow('paused for review');
    expect(JSON.stringify(vault)).toBe(before);

    const clean = emptyVault();
    const imported = applyFinalFantasyCatalogUpdate(clean, update);
    const opusOne = imported.catalog.sets.find((set) => set.name === 'Opus I')!;
    const hidden = { ...imported, catalog: { ...imported.catalog, sets: imported.catalog.sets.map((set) => set.id === opusOne.id ? { ...set, tracked: false } : set) } };
    expect(applyFinalFantasyCatalogUpdate(hidden, update).catalog.sets.find((set) => set.id === opusOne.id)?.tracked).toBe(false);
  });
});
