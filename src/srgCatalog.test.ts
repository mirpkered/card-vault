import { describe, expect, it } from 'vitest';
import {
  addSrgRelease, buildMissingChecklist, cardStatus, completion, emptyVault, initialVault, isHoloOwned, isSrgHoloEligible, migrateVault, migrationWarningId,
  SRG_HOLO_VARIANT_ID, SRG_PLATFORM_SET_IDS, SRG_SERIES_ID, SRG_SET_ID, SRG_SWITCH2_SET_ID, srgCardStructureForRelease,
  sortSrgCards, sortSrgReleaseSets, superRareFullCompletion, unresolvedMigrationWarnings,
} from './domain';
import { addVerifiedSrgDiscoveryItem, fetchSrgOfficialCatalog, parseSrgShopifyProducts, planSrgDiscovery, srgCatalogGapWarnings, validateSrgDiscoveryResult } from './srgCatalog';
import { legacySrgReleaseCorrections } from './srgLegacyReleaseCorrections';

const product = (title: string, handle = 'example-card-pack') => ({ id: handle, title, handle, product_type: 'Trading Cards', body_html: '<p>Release Date: 12th March, 2026</p>' });

describe('official public product feed client', () => {
  it('reads both 250-item pages and parses newly listed individual cards', async () => {
    const requested: URL[] = [];
    const requestOptions: RequestInit[] = [];
    const fetcher: typeof fetch = async (input, init) => {
      const url = new URL(String(input));
      requested.push(url);
      requestOptions.push(init ?? {});
      const products = url.searchParams.get('page') === '2'
        ? [product('TC#164: KILL KNIGHT - Trading Card Booster Pack', 'tc-164-kill-knight')]
        : Array.from({ length: 250 }, (_, index) => ({ id: index, title: `Unrelated item ${index}`, handle: `unrelated-item-${index}`, product_type: 'Merch' }));
      return new Response(JSON.stringify({ products }), { status: 200, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } });
    };
    const result = await fetchSrgOfficialCatalog(fetcher, '2026-11-30T12:00:00.000Z');
    expect(requested.map((url) => url.searchParams.get('page'))).toEqual([null, '2']);
    expect(requestOptions.every((options) => options.mode === 'cors' && options.credentials === 'omit' && options.cache === 'no-store')).toBe(true);
    expect(result.releases).toHaveLength(1);
    expect(result.releases[0]).toMatchObject({ platformId: 'nintendo-switch', releaseNumber: '164', gameTitle: 'KILL KNIGHT', verificationStatus: 'verified' });
    expect(validateSrgDiscoveryResult(result)).toBe(true);
  });

  it('retries a rate-limited product request and gives a safe error after repeated network failure', async () => {
    let attempts = 0;
    const fetcher: typeof fetch = async () => {
      attempts++;
      if (attempts === 1) return new Response('rate limited', { status: 429, headers: { 'Retry-After': '0' } });
      return new Response(JSON.stringify({ products: [] }), { status: 200 });
    };
    const result = await fetchSrgOfficialCatalog(fetcher);
    expect(result.releases).toEqual([]);
    expect(attempts).toBe(2);

    attempts = 0;
    await expect(fetchSrgOfficialCatalog(async () => { attempts++; throw new Error('offline'); })).rejects.toThrow('Your collection was not changed.');
    expect(attempts).toBe(3);
  });
});

describe('Super Rare Games platform catalog', () => {
  it('starts new installs with 17 verified releases, six standard cards each, and no ownership', () => {
    const vault = initialVault();
    const releases = vault.catalog.sets.filter((set) => set.seriesId === SRG_SERIES_ID && set.setKind === 'release');
    expect(releases).toHaveLength(17);
    expect(releases.filter((set) => set.platformId === 'nintendo-switch')).toHaveLength(13);
    expect(releases.filter((set) => set.platformId === 'nintendo-switch-2')).toHaveLength(4);
    for (const release of releases) {
      const cards = vault.catalog.cards.filter((card) => card.setId === release.id);
      expect(cards.map((card) => card.number).sort()).toEqual(['1', '2', '3', '4', '5', 'Title'].sort());
      expect(release.expectedCardCount).toBe(6);
      expect(vault.catalog.ownership.some((record) => cards.some((card) => card.id === record.cardId && record.owned))).toBe(false);
      expect(release.cardStructure).toMatchObject({ titleCard: true, numberedCards: ['1', '2', '3', '4', '5'], holoNumbers: ['5'] });
    }
  });

  it('keeps Nintendo Switch and Switch 2 release numbers namespaced independently', () => {
    const base = emptyVault().catalog;
    const sw = addSrgRelease(base, { platformId: 'nintendo-switch', releaseNumber: '001', gameTitle: 'Shared Name' });
    const sw2 = addSrgRelease(sw.catalog, { platformId: 'nintendo-switch-2', releaseNumber: '001', gameTitle: 'Shared Name' });
    expect(sw.set.id).not.toBe(sw2.set.id);
    expect(sw.set.parentSetId).toBe(SRG_PLATFORM_SET_IDS['nintendo-switch']);
    expect(sw2.set.parentSetId).toBe(SRG_SWITCH2_SET_ID);
    for (const { catalog, set } of [sw, sw2]) {
      const cards = catalog.cards.filter((card) => card.setId === set.id);
      const shouldHaveTitle = set.platformId === 'nintendo-switch-2';
      expect(cards).toHaveLength(shouldHaveTitle ? 6 : 5);
      expect(cards.map((card) => card.number).sort()).toEqual(['1', '2', '3', '4', '5', ...(shouldHaveTitle ? ['Title'] : [])].sort());
      expect(cards.filter((card) => isSrgHoloEligible(card, catalog.sets)).map((card) => card.number)).toEqual(['5']);
      expect(catalog.ownership.some((record) => cards.some((card) => card.id === record.cardId))).toBe(false);
      expect(set.cardStructure).toMatchObject({ titleCard: shouldHaveTitle, numberedCards: ['1', '2', '3', '4', '5'], holoNumbers: ['5'] });
    }
  });

  it('omits Title Cards only from Nintendo Switch #001 and #002 and includes them in Switch 2 releases', () => {
    expect(srgCardStructureForRelease('nintendo-switch', '1').titleCard).toBe(false);
    expect(srgCardStructureForRelease('nintendo-switch', '002').titleCard).toBe(false);
    expect(srgCardStructureForRelease('nintendo-switch', '003').titleCard).toBe(true);
    expect(srgCardStructureForRelease('nintendo-switch-2', '001').titleCard).toBe(true);
    const first = addSrgRelease(emptyVault().catalog, { platformId: 'nintendo-switch', releaseNumber: '001', gameTitle: 'Human: Fall Flat' });
    const second = addSrgRelease(first.catalog, { platformId: 'nintendo-switch', releaseNumber: '002', gameTitle: 'The Flame in the Flood' });
    expect(first.catalog.cards.filter((card) => card.setId === first.set.id)).toHaveLength(5);
    expect(second.catalog.cards.filter((card) => card.setId === second.set.id)).toHaveLength(5);
    expect(first.set.expectedCardCount).toBe(5);
    expect(second.set.expectedCardCount).toBe(5);
  });

  it('uses five standard entries and one Holo variant for Switch releases #001 and #002', () => {
    for (const [releaseNumber, gameTitle] of [['001', 'Human: Fall Flat'], ['002', 'The Flame in the Flood']] as const) {
      const { catalog, set } = addSrgRelease(emptyVault().catalog, { platformId: 'nintendo-switch', releaseNumber, gameTitle });
      const cards = catalog.cards.filter((card) => card.setId === set.id);
      expect(cards.map((card) => card.number).sort()).toEqual(['1', '2', '3', '4', '5']);
      expect(completion(cards, catalog.ownership)).toEqual({ owned: 0, total: 5, percent: 0 });
      expect(superRareFullCompletion(cards, catalog.ownership, catalog.sets)).toMatchObject({ owned: 0, total: 6, percent: 0, holoOwned: 0, holoTotal: 1 });
      const checklist = buildMissingChecklist(cards, catalog.sets, catalog.ownership);
      expect(checklist).not.toContain('Title Card');
      expect(checklist).toContain('[ ] Card #5 Holo');
      for (const number of ['1', '2', '3', '4', '5']) expect(checklist).toContain(`Card #${number}`);

      const standardOwnership = cards.map((card) => ({ cardId: card.id, owned: true, updatedAt: 'test' }));
      expect(completion(cards, standardOwnership)).toEqual({ owned: 5, total: 5, percent: 100 });
      expect(superRareFullCompletion(cards, standardOwnership, catalog.sets)).toMatchObject({ owned: 5, total: 6, percent: 83, holoOwned: 0, holoTotal: 1 });
    }
  });

  it('migrates schema-v9 Title Cards out of the two confirmed exceptions while retaining recoverable records and other ownership', () => {
    const old = emptyVault() as unknown as { schemaVersion: number; updatedAt: string; catalog: any; ownershipMigrationBackups: any[]; ownershipMigrationAcknowledgments: string[] };
    old.schemaVersion = 9;
    for (const [platformId, releaseNumber, title] of [
      ['nintendo-switch', '001', 'Human: Fall Flat'],
      ['nintendo-switch', '002', 'The Flame in the Flood'],
      ['nintendo-switch', '003', 'A release with a Title Card'],
      ['nintendo-switch-2', '001', 'Switch 2 release'],
    ] as const) {
      const added = addSrgRelease(old.catalog, { platformId, releaseNumber, gameTitle: title });
      const release = added.catalog.sets.find((set: { id: string }) => set.id === added.set.id)!;
      const titleId = `${release.id}:title`;
      if (!added.catalog.cards.some((card: { id: string }) => card.id === titleId)) {
        added.catalog.cards.push({ id: titleId, setId: release.id, number: 'Title', slot: 'title', name: 'Title Card' });
      }
      release.cardStructure = { titleCard: true, numberedCards: ['1', '2', '3', '4', '5'], holoNumbers: ['5'] };
      release.expectedCardCount = 6;
      old.catalog = added.catalog;
      old.catalog.ownership.push({ cardId: titleId, owned: false, updatedAt: 'v9-title' });
      const card1 = old.catalog.cards.find((card: { setId: string; number: string }) => card.setId === release.id && card.number === '1');
      if (card1) old.catalog.ownership.push({ cardId: card1.id, owned: true, updatedAt: 'keep' });
      const card5 = old.catalog.cards.find((card: { setId: string; number: string }) => card.setId === release.id && card.number === '5');
      if (card5 && platformId === 'nintendo-switch') old.catalog.ownership.push({ cardId: card5.id, owned: false, variantOwnership: { [SRG_HOLO_VARIANT_ID]: true }, updatedAt: 'keep-holo' });
    }
    const migrated = migrateVault(JSON.parse(JSON.stringify(old)));
    expect(migrated.schemaVersion).toBe(10);
    for (const releaseNumber of ['001', '002']) {
      const release = migrated.catalog.sets.find((set) => set.platformId === 'nintendo-switch' && set.releaseNumber === releaseNumber)!;
      const cards = migrated.catalog.cards.filter((card) => card.setId === release.id);
      expect(release).toMatchObject({ expectedCardCount: 5, cardStructure: { titleCard: false } });
      expect(cards.map((card) => card.number)).not.toContain('Title');
      expect(cards).toHaveLength(5);
      expect(migrated.catalog.ownership.some((record) => record.cardId === `${release.id}:title`)).toBe(false);
    }
    const otherSwitch = migrated.catalog.sets.find((set) => set.platformId === 'nintendo-switch' && set.releaseNumber === '003')!;
    const switch2 = migrated.catalog.sets.find((set) => set.platformId === 'nintendo-switch-2' && set.releaseNumber === '001')!;
    expect(migrated.catalog.cards.some((card) => card.setId === otherSwitch.id && card.number === 'Title')).toBe(true);
    expect(migrated.catalog.cards.some((card) => card.setId === switch2.id && card.number === 'Title')).toBe(true);
    expect(migrated.catalog.ownership.find((record) => record.cardId === `${otherSwitch.id}:5`)?.variantOwnership?.[SRG_HOLO_VARIANT_ID]).toBe(true);
    expect(migrated.catalog.ownership.find((record) => record.cardId === `${otherSwitch.id}:1`)?.owned).toBe(true);
    expect(migrated.catalogMigrationBackups[0].removedCards.map((card) => card.id)).toEqual(expect.arrayContaining([
      'set:srg-switch:nintendo-switch:tc-001:human-fall-flat:title',
      'set:srg-switch:nintendo-switch:tc-002:the-flame-in-the-flood:title',
    ]));
    expect(migrateVault(JSON.parse(JSON.stringify(migrated)))).toEqual(migrated);
  });

  it('adds idempotently without resetting ownership, IDs, or Holo state', () => {
    const first = addSrgRelease(emptyVault().catalog, { platformId: 'nintendo-switch-2', releaseNumber: '004', gameTitle: 'Little Rocket Lab' });
    const card5 = first.catalog.cards.find((card) => card.setId === first.set.id && card.number === '5')!;
    const edited = { ...first.catalog, ownership: [{ cardId: card5.id, owned: false, variantOwnership: { [SRG_HOLO_VARIANT_ID]: true }, updatedAt: 'user edit' }] };
    const again = addSrgRelease(edited, { platformId: 'nintendo-switch-2', releaseNumber: '4', gameTitle: 'Little Rocket Lab' });
    expect(again.addedSet).toBe(false);
    expect(again.cardsAdded).toBe(0);
    expect(again.set.id).toBe(first.set.id);
    expect(again.catalog.ownership).toEqual(edited.ownership);
    expect(cardStatus(card5.id, again.catalog.ownership)).toBe('missing');
    expect(isHoloOwned(card5.id, again.catalog.ownership)).toBe(true);
  });

  it('sorts numbered releases by official number before unnumbered review records', () => {
    const sets = [
      { id: 'later', seriesId: SRG_SERIES_ID, name: 'Later legacy', sourceRow: 10, tracked: true },
      { id: 'new', seriesId: SRG_SERIES_ID, name: 'New', releaseNumber: '152', tracked: true },
      { id: 'earlier', seriesId: SRG_SERIES_ID, name: 'Earlier legacy', sourceRow: 3, tracked: true },
    ];
    expect(sortSrgReleaseSets(sets).map((set) => set.id)).toEqual(['new', 'earlier', 'later']);
  });

  it('reconciles every legacy release identity and preserves approved shared numbers', () => {
    expect(legacySrgReleaseCorrections).toHaveLength(154);
    expect(new Set(legacySrgReleaseCorrections.map((item) => item.sourceTitle)).size).toBe(154);
    const releaseNumbers = new Set(legacySrgReleaseCorrections.flatMap((item) => item.releaseNumber.split('/')));
    expect([...Array(151)].map((_, index) => String(index + 1).padStart(3, '0')).filter((number) => !releaseNumbers.has(number))).toEqual([]);
    expect(legacySrgReleaseCorrections.filter((item) => ['052', '093', '112'].includes(item.releaseNumber))).toHaveLength(6);
    expect(legacySrgReleaseCorrections.filter((item) => item.verification === 'review').map((item) => item.sourceTitle)).toEqual(['Dark Deity / Dark Deity II']);
  });

  it('applies official title corrections in place without changing IDs or ownership and flags combined Dark Deity', () => {
    const old = emptyVault() as unknown as { schemaVersion: number; updatedAt: string; catalog: any };
    old.schemaVersion = 7;
    const sourceTitles = ['Abzu', 'The Flower Collectors', "The Lion's Song", 'Happy Game', 'Pilgrims', 'Wargroove 1', 'Wargroove 2', 'Dark Deity / Dark Deity II'];
    const originalIds = new Map<string, string[]>();
    const ownedCardId = 'set:srg-switch:release-1:1';
    for (const [index, title] of sourceTitles.entries()) {
      const sourceId = `set:srg-switch:release-${index + 1}`;
      old.catalog.sets.push({ id: sourceId, seriesId: SRG_SERIES_ID, name: title, tracked: true, archived: true, sourceRow: index + 1 });
      const ids = ['Title', '1', '2', '3', '4', '5'].map((number) => {
        const id = `${sourceId}:${number.toLowerCase()}`;
        old.catalog.cards.push({ id, setId: SRG_SET_ID, number, name: number === 'Title' ? 'Title Card' : `Card ${number}`, slot: number === 'Title' ? 'title' : 'numbered', releaseName: title });
        return id;
      });
      originalIds.set(title, ids);
      if (title === 'Abzu') old.catalog.ownership.push({ cardId: `${sourceId}:1`, personal: 1, duplicates: 0, incoming: 0, updatedAt: 'confirmed' });
    }

    const migrated = migrateVault(JSON.parse(JSON.stringify(old)));
    const byOriginalTitle = new Map(migrated.catalog.sets.filter((set) => set.sourceArchiveSetId).map((set) => [old.catalog.sets.find((item: { id: string }) => item.id === set.sourceArchiveSetId)?.name, set]));
    const abzu = byOriginalTitle.get('Abzu')!;
    expect(abzu).toMatchObject({ name: 'ABZÛ', releaseNumber: '050', sourceVerification: 'official' });
    expect(migrated.catalog.cards.filter((card) => originalIds.get('Abzu')!.includes(card.id)).map((card) => card.id)).toEqual(originalIds.get('Abzu'));
    expect(migrated.catalog.ownership.find((item) => item.cardId === ownedCardId)?.owned).toBe(true);
    expect(byOriginalTitle.get('The Flower Collectors')?.releaseNumber).toBe('052');
    expect(byOriginalTitle.get("The Lion's Song")?.releaseNumber).toBe('052');
    expect(byOriginalTitle.get('Happy Game')?.releaseNumber).toBe('093');
    expect(byOriginalTitle.get('Pilgrims')?.releaseNumber).toBe('093');
    expect(byOriginalTitle.get('Wargroove 1')?.releaseNumber).toBe('112');
    expect(byOriginalTitle.get('Wargroove 2')?.releaseNumber).toBe('112');
    expect(byOriginalTitle.get('Dark Deity / Dark Deity II')).toMatchObject({ name: 'Dark Deity / Dark Deity II', releaseNumber: '147', sourceVerification: 'review' });
  });

  it('preserves catalog order for games that share an official release number', () => {
    const sets = [
      { id: 'zebra', seriesId: SRG_SERIES_ID, name: 'Zebra Game', releaseNumber: '093', tracked: true },
      { id: 'apple', seriesId: SRG_SERIES_ID, name: 'Apple Game', releaseNumber: '093', tracked: true },
    ];
    const cards = sets.flatMap((set) => [
      { id: `${set.id}:1`, setId: set.id, number: '1', name: 'Card 1' },
      { id: `${set.id}:title`, setId: set.id, number: 'Title', name: 'Title Card', slot: 'title' as const },
    ]);
    expect(sortSrgReleaseSets(sets).map((set) => set.id)).toEqual(['zebra', 'apple']);
    expect(sortSrgCards(cards, sets).map((card) => card.id)).toEqual(['zebra:title', 'zebra:1', 'apple:title', 'apple:1']);
  });
});

describe('official Super Rare Games product parsing and discovery', () => {
  it('recognizes individual products while excluding game merchandise and multi-card bundles', () => {
    const parsed = parseSrgShopifyProducts([
      product('TC#152: Out of Sight - Trading Card Booster Pack'),
      product('SW2 TC#04: Little Rocket Lab - Trading Card Pack'),
      product('MTC#48: Bundle - Trading Card Bundle'),
      product('SRG#152: Out of Sight (Switch)'),
    ], '2026-11-29T12:00:00.000Z');
    expect(parsed.releases).toHaveLength(2);
    expect(parsed.releases).toEqual(expect.arrayContaining([
      expect.objectContaining({ platformId: 'nintendo-switch', releaseNumber: '152', gameTitle: 'Out of Sight', releaseState: 'released' }),
      expect.objectContaining({ platformId: 'nintendo-switch-2', releaseNumber: '004', gameTitle: 'Little Rocket Lab', releaseState: 'released' }),
    ]));
  });

  it('splits verified shared-game products into separate sets with their actual numbering', () => {
    const parsed = parseSrgShopifyProducts([
      product('TC#112: Wargroove 1 + 2 - Trading Card Booster Pack', 'tc-112'),
      product('TC#107/108: Monster Camp and Monster Roadtrip - Trading Card Booster Pack', 'tc-107-108'),
      product('TC#93: Happy Game/Pilgrims - Trading Card Booster Pack', 'tc-93'),
    ]);
    expect(parsed.releases.filter((release) => release.productHandle === 'tc-112').map((release) => [release.gameTitle, release.releaseNumber])).toEqual([
      ['Wargroove 1', '112'], ['Wargroove 2', '112'],
    ]);
    expect(parsed.releases.filter((release) => release.productHandle === 'tc-107-108').map((release) => [release.gameTitle, release.releaseNumber])).toEqual([
      ['Monster Camp XXL', '107'], ['Monster Roadtrip XXL', '108'],
    ]);
    expect(parsed.releases.filter((release) => release.productHandle === 'tc-93').map((release) => [release.gameTitle, release.releaseNumber])).toEqual([
      ['Happy Game', '093'], ['Pilgrims', '093'],
    ]);
  });

  it('retains source order for separate games that share a release number', () => {
    const parsed = parseSrgShopifyProducts([
      product('TC#93: Zebra Game - Trading Card Booster Pack', 'tc-93-zebra'),
      product('TC#93: Apple Game - Trading Card Booster Pack', 'tc-93-apple'),
    ]);
    expect(parsed.releases.map((release) => release.gameTitle)).toEqual(['Zebra Game', 'Apple Game']);
  });

  it('holds unmapped multi-game listings for review instead of creating a compound set', () => {
    const catalog = emptyVault().catalog;
    const parsed = parseSrgShopifyProducts([
      product('TC#112: Zebra Game and Apple Game - Trading Card Booster Pack', 'tc-112-unmapped'),
      product('TC#107/108: Mystery Pair - Trading Card Booster Pack', 'tc-107-108-unmapped'),
    ]);
    expect(parsed.releases.every((release) => release.verificationStatus === 'review')).toBe(true);
    expect(planSrgDiscovery({ catalog }, parsed).every((item) => item.state === 'review')).toBe(true);
    const attempted = addVerifiedSrgDiscoveryItem(catalog, parsed.releases[0]);
    expect(attempted.conflict).toContain('appears to combine multiple games');
    expect(attempted.catalog.sets.filter((set) => set.setKind === 'release')).toEqual([]);
  });

  it('flags conflicting duplicate products instead of silently accepting the first page', () => {
    const parsed = parseSrgShopifyProducts([
      product('TC#152: Out of Sight - Trading Card Booster Pack', 'tc-152-out-of-sight'),
      product('TC#152: Out of Sight - Trading Card Booster Pack', 'alternate-tc-152-out-of-sight'),
    ]);
    expect(parsed.releases).toHaveLength(1);
    expect(parsed.releases[0]).toMatchObject({ verificationStatus: 'review' });
    expect(parsed.warnings.join(' ')).toContain('Conflicting duplicate listing');
  });

  it('does not misclassify ampersands inside verified single-game titles as double-game bundles', () => {
    const parsed = parseSrgShopifyProducts([
      product('TC#154: Toree & Friends Collection - Trading Card Booster Pack', 'tc-154-toree-friends'),
      product('TC#89: Spirit & The Mouse - Trading Card Booster Pack', 'tc-89-spirit-mouse'),
    ]);
    expect(parsed.releases).toHaveLength(2);
    expect(parsed.releases.every((release) => release.verificationStatus === 'verified')).toBe(true);
    expect(parsed.warnings).toEqual([]);
  });

  it('reports numbering gaps for review without inferring or adding releases', () => {
    const catalog = emptyVault().catalog;
    const parsed = parseSrgShopifyProducts([
      product('TC#001: First Game - Trading Card Booster Pack', 'tc-001'),
      product('TC#003: Third Game - Trading Card Booster Pack', 'tc-003'),
    ]);
    expect(srgCatalogGapWarnings(catalog, parsed.releases)).toEqual([
      'Nintendo Switch has possible release-number gaps to review: #002. No releases were inferred or added.',
    ]);
    expect(catalog.sets.some((set) => set.releaseNumber === '002')).toBe(false);
  });

  it('treats both official numbers in a shared-number release as present', () => {
    const catalog = emptyVault().catalog;
    const discovery = parseSrgShopifyProducts([
      product('TC#107/108: Monster Camp and Monster Roadtrip - Trading Card Booster Pack', 'tc-107-108'),
      product('TC#109: Next Game - Trading Card Booster Pack', 'tc-109'),
    ]);
    expect(srgCatalogGapWarnings(catalog, discovery.releases)).toEqual([]);
  });

  it('validates official URLs, canonical release numbers, and dates before application', () => {
    const parsed = parseSrgShopifyProducts([product('SW2 TC#04: Little Rocket Lab - Trading Card Pack', 'sw2-tc-04')], '2026-11-29T12:00:00.000Z');
    expect(validateSrgDiscoveryResult(parsed)).toBe(true);
    const unsafe = structuredClone(parsed);
    unsafe.releases[0].sourceUrl = 'https://attacker.example/products/sw2-tc-04';
    expect(validateSrgDiscoveryResult(unsafe)).toBe(false);
    const noncanonical = structuredClone(parsed);
    noncanonical.releases[0].releaseNumber = '4';
    expect(validateSrgDiscoveryResult(noncanonical)).toBe(false);
    const invalidDate = structuredClone(parsed);
    invalidDate.releases[0].releaseDate = '2026-02-31';
    expect(validateSrgDiscoveryResult(invalidDate)).toBe(false);
    const invalidSources = structuredClone(parsed);
    invalidSources.sourceUrls = [];
    expect(validateSrgDiscoveryResult(invalidSources)).toBe(false);
  });

  it('updates an aliased legacy title in place while retaining its ID and ownership', () => {
    const catalog = emptyVault().catalog;
    const setId = 'set:srg-switch:legacy:crowns-and-pawns';
    catalog.sets.push({ id: setId, seriesId: SRG_SERIES_ID, name: 'Crown and Pawn', tracked: true, parentSetId: SRG_SET_ID, platformId: 'nintendo-switch', setKind: 'release', expectedCardCount: 6, cardStructure: { titleCard: true, numberedCards: ['1', '2', '3', '4', '5'], holoNumbers: ['5'] } });
    const cards = ['Title', '1', '2', '3', '4', '5'].map((number) => ({ id: `${setId}:${number.toLowerCase()}`, setId, number, name: number === 'Title' ? 'Title Card' : `Card ${number}`, slot: number === 'Title' ? 'title' as const : 'numbered' as const }));
    catalog.cards.push(...cards);
    catalog.ownership.push({ cardId: cards[0].id, owned: true, updatedAt: 'keep' });
    const discovery = parseSrgShopifyProducts([product('TC#111: Crowns and Pawns - Trading Card Booster Pack')]);
    const plan = planSrgDiscovery({ catalog }, discovery);
    expect(plan[0]).toMatchObject({ state: 'correction', existingSetId: setId });
    const updated = addVerifiedSrgDiscoveryItem(catalog, plan[0].release, plan[0].existingSetId);
    expect(updated.conflict).toBeUndefined();
    expect(updated.set?.id).toBe(setId);
    expect(updated.set?.name).toBe('Crowns and Pawns');
    expect(updated.set?.releaseNumber).toBe('111');
    expect(updated.catalog.ownership[0]).toMatchObject({ cardId: cards[0].id, owned: true });
  });

  it('flags the existing combined Dark Deity record instead of duplicating its uncertain cards', () => {
    const catalog = emptyVault().catalog;
    const setId = 'set:srg-switch:legacy:dark-deity';
    catalog.sets.push({ id: setId, seriesId: SRG_SERIES_ID, name: 'Dark Deity / Dark Deity II', tracked: true, parentSetId: SRG_SET_ID, platformId: 'nintendo-switch', setKind: 'release' });
    const discovery = parseSrgShopifyProducts([product('TC#147: Dark Deity 1 & 2 - Trading Card Booster Pack')]);
    const plan = planSrgDiscovery({ catalog }, discovery);
    expect(plan).toHaveLength(2);
    expect(plan.every((item) => item.state === 'review' && item.existingSetId === setId)).toBe(true);
    expect(plan[0].reason).toContain('combines two games');
  });
});

describe('versioned SGR migration', () => {
  it('acknowledges a duplicate-only warning without changing Missing status or backup contents', () => {
    const old = emptyVault();
    const cardId = 'kayou-naruto:NREA02:SSR024';
    old.catalog.cards.push({ id: cardId, setId: 'set:kayou-naruto-nrea02', number: 'NREA02-SSR-024L3', name: 'Boruto Uzumaki' });
    Object.assign(old.catalog, { ownership: [{ cardId, personal: 0, duplicates: 1, incoming: 0, updatedAt: 'old' }] });
    const migrated = migrateVault({ ...old, schemaVersion: 7 });
    const warning = unresolvedMigrationWarnings(migrated)[0];
    const backup = JSON.parse(JSON.stringify(migrated.ownershipMigrationBackups));
    expect(migrated.catalog.ownership.find((item) => item.cardId === cardId)?.owned).toBe(false);
    expect(warning).toMatchObject({ cardId, cardName: 'Boruto Uzumaki', cardNumber: 'NREA02-SSR-024L3', type: 'duplicate-only' });
    const dismissed = { ...migrated, ownershipMigrationAcknowledgments: [migrationWarningId(warning.type, cardId)] };
    const restored = migrateVault(JSON.parse(JSON.stringify(dismissed)));
    expect(unresolvedMigrationWarnings(restored)).toEqual([]);
    expect(restored.catalog.ownership.find((item) => item.cardId === cardId)?.owned).toBe(false);
    expect(restored.ownershipMigrationBackups).toEqual(backup);
  });

  it('preserves all 924 existing Switch card IDs and 825 confirmed legacy ownership rows', () => {
    const old = emptyVault() as unknown as { schemaVersion: number; updatedAt: string; catalog: any };
    old.schemaVersion = 7;
    const archiveSets = [] as Array<Record<string, unknown>>;
    const originalCards = [] as Array<Record<string, unknown>>;
    const oldOwnership = [] as Array<Record<string, unknown>>;
    for (let release = 1; release <= 154; release++) {
      const sourceId = `set:srg-switch:release-${release}`;
      archiveSets.push({ id: sourceId, seriesId: SRG_SERIES_ID, name: `Legacy release ${release}`, tracked: false, archived: true, sourceRow: release * 7 + 3 });
      for (const number of ['Title', '1', '2', '3', '4', '5']) {
        const id = `${sourceId}:${number.toLowerCase()}`;
        originalCards.push({ id, setId: SRG_SET_ID, number, name: number === 'Title' ? 'Title Card' : `Card ${number}`, slot: number === 'Title' ? 'title' : 'numbered', releaseName: `Legacy release ${release}` });
        if (originalCards.length <= 825) oldOwnership.push({ cardId: id, personal: 1, duplicates: 0, incoming: 0, ...(release === 1 && number === '5' ? { holo: true } : {}), updatedAt: 'verified' });
      }
    }
    old.catalog.sets.push(...archiveSets);
    old.catalog.cards.push(...originalCards);
    old.catalog.ownership.push(...oldOwnership);
    const migrated = migrateVault(JSON.parse(JSON.stringify(old)));
    const ids = new Set(migrated.catalog.cards.map((card: { id: string }) => card.id));
    const survivingOldIds = originalCards.filter((card) => ids.has(String(card.id)));
    const owned = new Set(migrated.catalog.ownership.filter((record) => record.owned).map((record) => record.cardId));
    const holoRecord = migrated.catalog.ownership.find((record) => record.cardId === 'set:srg-switch:release-1:5');
    expect(survivingOldIds).toHaveLength(924);
    expect(owned.size).toBe(825);
    expect(holoRecord?.variantOwnership?.[SRG_HOLO_VARIANT_ID]).toBe(true);
    expect(migrated.catalog.sets.filter((set: { parentSetId?: string; platformId?: string; sourceArchiveSetId?: string }) => set.parentSetId === SRG_SET_ID && set.platformId === 'nintendo-switch' && set.sourceArchiveSetId)).toHaveLength(154);
    expect(migrated.catalog.sets.filter((set: { archived?: boolean }) => set.archived)).toHaveLength(154);
    expect(migrated.catalog.cards.filter((card: { setId: string }) => card.setId === SRG_SWITCH2_SET_ID)).toHaveLength(0);
    expect(migrated.catalog.cards.filter((card: { setId: string }) => card.setId.startsWith('set:srg-switch:nintendo-switch-2:'))).toHaveLength(24);
  });
});
