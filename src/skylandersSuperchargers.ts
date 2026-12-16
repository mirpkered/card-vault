import { getCardsInSet, type CardDefinition, type CardSet, type Catalog, type Series, type VaultData } from './domain';

// Physical pieces from the SuperChargers checklist, not compatible figures from
// other games. The Eon's Elite collection is separate. Bundles are not rows.
const sourceUrl = 'https://skylanderscharacterlist.com/wp-content/uploads/2024/05/Skylanders-SuperChargers-Figure-Checklist_2024.pdf';
const checklist = {
  "Figures": [
    "Astroblast",
    "Big Bubble Pop Fizz",
    "Bone Bash Roller Brawl",
    "Deep Dive Gill Grunt",
    "Dive-Clops",
    "Double Dare Trigger Happy",
    "Fiesta",
    "Hammer Slam Bowser",
    "High Volt",
    "Hurricane Jet-Vac",
    "Lava Lance Eruptor",
    "Nightfall",
    "Shark Shooter Terrafin",
    "Smash Hit",
    "Spitfire",
    "Splat",
    "Stormblade",
    "Super Shot Stealth Elf",
    "Thrillipede",
    "Turbo Charge Donkey Kong"
  ],
  "Variants": [
    "Birthday Bash Big Bubble Pop Fizz",
    "Dark Hammer Slam Bowser",
    "Dark Spitfire",
    "Dark Super Shot Stealth Elf",
    "Dark Turbo Charge Donkey Kong",
    "Eggcited Thrillipede",
    "Frightful Fiesta",
    "Legendary Astroblast",
    "Legendary Bone Bash Roller Brawl",
    "Legendary Hurricane Jet-Vac",
    "Missile-Tow Dive-Clops",
    "Power Blue Splat",
    "Power Blue Trigger Happy",
    "Steel Plated Smash Hit",
    "Bronze Bone Bash Roller Brawl",
    "Patina High Volt",
    "Patina Lava Lance Eruptor",
    "Snow-Brite Stormblade"
  ],
  "Vehicles": [
    "Barrel Blaster",
    "Burn-Cycle",
    "Buzz Wing",
    "Clown Cruiser",
    "Crypt Crusher",
    "Dive Bomber",
    "Gold Rusher",
    "Hot Streak",
    "Jet Stream",
    "Reef Ripper",
    "Sea Shadow",
    "Shark Tank",
    "Shield Striker",
    "Sky Slicer",
    "Soda Skimmer",
    "Splatter Splasher",
    "Stealth Stinger",
    "Sun Runner",
    "Thump Truck",
    "Tomb Buggy",
    "Dark Barrel Blaster",
    "Dark Clown Cruiser",
    "Dark Hot Streak",
    "Dark Sea Shadow",
    "Event Exclusive Hot Streak",
    "Golden Hot Streak",
    "Legendary Sun Runner",
    "Mobile Hot Streak",
    "Nitro Soda Skimmer",
    "Nitro Stealth Stinger",
    "Power Blue Gold Rusher",
    "Power Blue Splatter Splasher",
    "Spring Ahead Dive Bomber",
    "Bronze Tomb Buggy",
    "Patina Burn-Cycle",
    "Patina Shield Striker"
  ],
  "Trophies": [
    "Kaos Trophy",
    "Land Trophy",
    "Sea Trophy",
    "Sky Trophy"
  ]
} as const;

const key = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
const categories = Object.entries(checklist);
const categoryByName = new Map(categories.flatMap(([category, names]) => names.map(name => [key(name), category] as const)));

function gameAndCategories(catalog: Catalog, gameId: string) {
  const seriesIds = new Set(catalog.series.filter(s => s.category === 'misc' && key(s.name) === 'skylanders').map(s => s.id));
  const games = catalog.sets.filter(s => !s.archived && !s.parentSetId && seriesIds.has(s.seriesId)
    && ['superchargers', 'skylanderssuperchargers'].includes(key(s.name)));
  const game = games.length === 1 && games[0].tracked && games[0].id === gameId ? games[0] : undefined;
  if (!game) return undefined;
  const children = catalog.sets.filter(s => s.parentSetId === gameId && s.seriesId === game.seriesId);
  return { game, children };
}

// Seed only the user's existing game. Keep existing records where they are;
// an exact, unique match can be displayed in a category without rewriting it.
export function withSuperchargersChecklist(vault: VaultData, gameId: string): VaultData {
  const catalog = vault.catalog;
  const target = gameAndCategories(catalog, gameId);
  if (!target) return vault;
  const { game, children } = target;
  const occupiedSetIds = new Set(catalog.sets.map(set => set.id));
  const occupiedItemIds = new Set(catalog.cards.map(item => item.id));
  const existingNames = new Set(getCardsInSet(catalog, gameId, false).map(item => key(item.name)));
  const addedSets: CardSet[] = [];
  const addedItems: CardDefinition[] = [];
  for (const [category, names] of categories) {
    const matches = children.filter(set => key(set.name) === key(category));
    if (matches.length > 1) continue;
    const id = matches[0]?.id ?? gameId + ':superchargers-' + key(category);
    if (matches.length === 0) {
      if (occupiedSetIds.has(id)) continue;
      addedSets.push({ id, seriesId: game.seriesId, name: category, parentSetId: gameId, tracked: true });
    }
    if (matches[0]?.archived || matches[0]?.expectedCardCount !== undefined) continue;
    for (const name of names) {
      const normalized = key(name);
      const itemId = id + ':' + normalized;
      if (existingNames.has(normalized) || occupiedItemIds.has(itemId)) continue;
      addedItems.push({ id: itemId, setId: id, number: normalized, name, category, sourceUrls: [sourceUrl] });
    }
  }
  if (!addedSets.length && !addedItems.length) return vault;
  return { ...vault, updatedAt: new Date().toISOString(), catalog: {
    ...catalog, sets: [...catalog.sets, ...addedSets], cards: [...catalog.cards, ...addedItems],
  } };
}

export function getSuperchargersFlatCategoryItems(catalog: Catalog, gameId: string, categoryId: string): CardDefinition[] {
  const target = gameAndCategories(catalog, gameId);
  const child = target?.children.find(set => set.id === categoryId);
  if (!child || !child.tracked || child.archived) return [];
  const subtree = getCardsInSet(catalog, gameId, false);
  const counts = new Map<string, number>();
  for (const item of subtree) {
    const name = key(item.name);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return subtree.filter(item => {
    const name = key(item.name);
    const category = categoryByName.get(name);
    return item.setId === gameId && counts.get(name) === 1 && category !== undefined && key(category) === key(child.name);
  });
}

// Presentation only: honor the existing order and break at each type change.
const superchargersDisplayType = new Map<string, string>();
for (const [category, names] of categories) {
  names.forEach((name, index) => {
    const label = category === 'Variants' ? (index < 14 ? 'Figure Variants' : 'Chase Figure Variants')
      : category === 'Vehicles' ? (index < 20 ? 'Vehicles' : index < 33 ? 'Vehicle Variants' : 'Chase Vehicle Variants')
      : category;
    superchargersDisplayType.set(key(name), label);
  });
}
const displayCategoryNames = new Map([
  ['figure', 'Figures'], ['variant', 'Variants'], ['vehicle', 'Vehicles'], ['vehiclevariant', 'Vehicle Variants'],
  ['chasevehiclevariant', 'Chase Vehicle Variants'], ['figurevariant', 'Figure Variants'],
  ['chasefigurevariant', 'Chase Figure Variants'], ['trophy', 'Trophies'], ['magicitem', 'Magic Items'],
  ['trap', 'Traps'], ['creationcrystal', 'Creation Crystals'], ['levelexpansion', 'Level Expansions'],
]);

const mentionsSkylanders = (value: string) => /\bskylanders\b/i.test(value);
const mentionsSuperchargers = (value: string) => /\bsuper[\s-]*chargers\b/i.test(value);

export function skylandersDisplayContext(series: Series | undefined, game: CardSet, cards: CardDefinition[]) {
  const labels = [series?.name ?? '', series?.id ?? '', game.name, game.id];
  const namedGame = labels.some(mentionsSuperchargers);
  const namedSeries = labels.some(mentionsSkylanders);
  // Older catalog imports can put these rows in a generic collection or use
  // different set names. Require recognizable names AND their stored types.
  const signatures = new Set<string>();
  for (const card of cards) {
    const kind = superchargersDisplayType.get(key(card.name));
    const storedKind = key(card.category ?? '');
    if (kind === 'Trophies' && ['magicitem', 'trophy', 'trophies'].includes(storedKind)) signatures.add('trophy');
    if (kind === 'Chase Vehicle Variants' && ['chasevehiclevariant', 'chasevehiclevariants'].includes(storedKind)) signatures.add('chase vehicle');
    if (kind === 'Vehicle Variants' && ['vehiclevariant', 'vehiclevariants', 'ingamevehiclevariant'].includes(storedKind)) signatures.add('vehicle variant');
  }
  const legacy = series?.category === 'misc' && signatures.size >= 2;
  const superchargers = legacy || (namedGame && (namedSeries || series?.category === 'misc'));
  return { show: namedSeries || superchargers, superchargers };
}

export function groupSkylandersItemTypes(cards: CardDefinition[], isSuperchargers: boolean, sets: CardSet[]) {
  const setsById = new Map(sets.map(set => [set.id, set]));
  const groups: { label: string; items: CardDefinition[] }[] = [];
  for (const card of cards) {
    const matchingType = isSuperchargers ? superchargersDisplayType.get(key(card.name)) : undefined;
    const category = card.category?.trim();
    const set = setsById.get(card.setId);
    const meaningfulCategory = category && key(category) !== 'item' ? category : undefined;
    const label = matchingType ?? (meaningfulCategory ? displayCategoryNames.get(key(meaningfulCategory)) ?? meaningfulCategory
      : set?.parentSetId ? set.name : 'Other Items');
    const previous = groups.at(-1);
    if (previous && key(previous.label) === key(label)) previous.items.push(card);
    else groups.push({ label, items: [card] });
  }
  return groups;
}
