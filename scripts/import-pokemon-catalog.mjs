import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUTPUT = path.join(ROOT, 'public', 'pokemon-catalog.json');
const CACHE = path.join(ROOT, '.catalog-cache', 'pokemon-tcgdex.json');
const API_BASE_URL = 'https://api.tcgdex.net/v2/en';
const USER_AGENT = 'CollectEverythingCatalog/1.0 (https://github.com/mirpkered/card-vault; English checklist import)';
const IMAGE_RIGHTS_NOTE = 'Card scans are linked remotely from TCGdex assets. The TCGdex database MIT license applies to its database, not to Pokémon card artwork; it is not a license to redistribute the artwork.';
const SERIES = {
  id: 'series:pokemon-tcg-english', name: 'Pokémon TCG', category: 'cards',
  releaseYear: 1999, collectionType: 'English numbered expansion checklist',
};
const SETS = [
  { apiId: 'base1', id: 'set:pokemon-tcg:base-set', name: 'Base Set', cardCount: 102, releaseDate: '1999-01-09', checklistUrl: 'https://pktcg.app/series/base-set/' },
  { apiId: 'base2', id: 'set:pokemon-tcg:jungle', name: 'Jungle', cardCount: 64, releaseDate: '1999-06-16', checklistUrl: 'https://pktcg.app/series/jungle/' },
  { apiId: 'base3', id: 'set:pokemon-tcg:fossil', name: 'Fossil', cardCount: 62, releaseDate: '1999-10-10', checklistUrl: 'https://pktcg.app/series/fossil/' },
];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchJson(url, attempts = 4) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(20_000),
      });
      if (response.ok) {
        const data = await response.json();
        if (!data || typeof data !== 'object' || data.error) throw new Error(`Invalid JSON response from ${url}.`);
        return data;
      }
      const retryable = response.status === 429 || response.status >= 500;
      lastError = new Error(`TCGdex returned HTTP ${response.status} for ${url}.`);
      if (!retryable || attempt === attempts - 1) throw lastError;
      const retryAfter = Number(response.headers.get('retry-after'));
      await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 500 * (attempt + 1));
    } catch (error) {
      lastError = error;
      if (attempt === attempts - 1) break;
      await sleep(500 * (attempt + 1));
    }
  }
  throw lastError ?? new Error(`Could not fetch ${url}.`);
}

async function fetchSourceSnapshot() {
  const sets = [];
  for (const spec of SETS) {
    const set = await fetchJson(`${API_BASE_URL}/sets/${spec.apiId}`);
    if (set.id !== spec.apiId || set.name !== spec.name || set.releaseDate !== spec.releaseDate
      || set.cardCount?.official !== spec.cardCount || !Array.isArray(set.cards) || set.cards.length !== spec.cardCount) {
      throw new Error(`TCGdex ${spec.name} set metadata does not match the verified English checklist (${spec.cardCount} cards).`);
    }
    sets.push({ spec, source: set });
    await sleep(300);
  }

  const cardRefs = sets.flatMap(({ spec, source }) => source.cards.map((card) => ({ spec, brief: card })));
  const details = new Array(cardRefs.length);
  let cursor = 0;
  async function worker() {
    while (cursor < cardRefs.length) {
      const index = cursor++;
      const { spec, brief } = cardRefs[index];
      if (brief.id !== `${spec.apiId}-${brief.localId}`) throw new Error(`Unexpected TCGdex ID in ${spec.name}.`);
      const detail = await fetchJson(`${API_BASE_URL}/cards/${brief.id}`);
      if (detail.id !== brief.id || detail.localId !== brief.localId || detail.name !== brief.name
        || detail.set?.id !== spec.apiId || detail.set?.name !== spec.name) {
        throw new Error(`TCGdex card identity does not match its ${spec.name} set-list entry: ${brief.id}.`);
      }
      const number = Number(detail.localId);
      if (!Number.isInteger(number) || number < 1 || number > spec.cardCount
        || !detail.name?.trim() || typeof detail.rarity !== 'string' || !detail.rarity.trim()) {
        throw new Error(`TCGdex card metadata is incomplete for ${brief.id}.`);
      }
      const expectedImageBase = `https://assets.tcgdex.net/en/base/${spec.apiId}/${number}`;
      if (detail.image && detail.image !== expectedImageBase) throw new Error(`Unexpected image identity for ${brief.id}.`);
      details[index] = {
        spec,
        apiId: brief.id,
        localNumber: number,
        name: detail.name.trim(),
        rarity: detail.rarity.trim(),
        imageBase: detail.image ?? null,
      };
      await sleep(180);
    }
  }
  await Promise.all(Array.from({ length: 4 }, () => worker()));
  return { fetchedAt: new Date().toISOString(), sets, cards: details };
}

function validateSourceSnapshot(snapshot) {
  if (!snapshot || !Array.isArray(snapshot.sets) || snapshot.sets.length !== SETS.length
    || !Array.isArray(snapshot.cards) || snapshot.cards.length !== SETS.reduce((sum, set) => sum + set.cardCount, 0)) {
    throw new Error('Cached TCGdex source snapshot is incomplete. Run with --refresh to fetch it again.');
  }
  const setCounts = new Map(SETS.map((set) => [set.apiId, new Set()]));
  const ids = new Set();
  for (const card of snapshot.cards) {
    if (!card || !setCounts.has(card.spec?.apiId) || !Number.isInteger(card.localNumber)
      || ids.has(card.apiId) || setCounts.get(card.spec.apiId).has(card.localNumber)) {
      throw new Error('Cached TCGdex source snapshot contains duplicate or invalid card IDs. Run with --refresh.');
    }
    ids.add(card.apiId);
    setCounts.get(card.spec.apiId).add(card.localNumber);
  }
  for (const spec of SETS) {
    const numbers = setCounts.get(spec.apiId);
    if (numbers.size !== spec.cardCount || Array.from({ length: spec.cardCount }, (_, index) => index + 1).some((number) => !numbers.has(number))) {
      throw new Error(`Cached TCGdex source snapshot is missing ${spec.name} checklist numbers. Run with --refresh.`);
    }
  }
}

let sourceSnapshot;
if (process.argv.includes('--refresh')) {
  sourceSnapshot = await fetchSourceSnapshot();
  await mkdir(path.dirname(CACHE), { recursive: true });
  await writeFile(CACHE, `${JSON.stringify(sourceSnapshot, null, 2)}\n`, 'utf8');
} else {
  try { sourceSnapshot = JSON.parse(await readFile(CACHE, 'utf8')); }
  catch { sourceSnapshot = await fetchSourceSnapshot(); }
  if (!await fileExists(CACHE)) {
    await mkdir(path.dirname(CACHE), { recursive: true });
    await writeFile(CACHE, `${JSON.stringify(sourceSnapshot, null, 2)}\n`, 'utf8');
  }
}
validateSourceSnapshot(sourceSnapshot);

const catalogSets = SETS.map((spec) => ({
  ...spec,
  sourceUrl: `${API_BASE_URL}/sets/${spec.apiId}`,
  trackedByDefault: true,
}));
const cards = sourceSnapshot.cards.map((entry) => {
  const spec = SETS.find((set) => set.apiId === entry.spec.apiId);
  const localNumber = String(entry.localNumber);
  return {
    apiId: entry.apiId,
    id: `card:${spec.id}:${localNumber.padStart(3, '0')}`,
    setId: spec.id,
    number: `${localNumber}/${spec.cardCount}`,
    name: entry.name,
    rarity: entry.rarity,
    imageUrl: entry.imageBase ? `${entry.imageBase}/high.webp` : null,
    sourceUrl: `${API_BASE_URL}/cards/${entry.apiId}`,
  };
});
cards.sort((left, right) => {
  const setOrder = catalogSets.findIndex((set) => set.id === left.setId) - catalogSets.findIndex((set) => set.id === right.setId);
  return setOrder || Number(left.number.split('/')[0]) - Number(right.number.split('/')[0]);
});

const catalog = {
  schemaVersion: 1,
  source: 'TCGdex English card database',
  cataloguedAt: sourceSnapshot.fetchedAt,
  apiBaseUrl: API_BASE_URL,
  series: SERIES,
  sets: catalogSets,
  cards,
  imageRightsNote: IMAGE_RIGHTS_NOTE,
};

const ids = new Set();
for (const card of catalog.cards) {
  if (ids.has(card.id)) throw new Error(`Generated duplicate Pokémon catalog ID ${card.id}.`);
  ids.add(card.id);
}
await writeFile(OUTPUT, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
console.log(`Wrote public/pokemon-catalog.json: ${catalog.sets.length} English sets, ${catalog.cards.length} numbered cards (${catalog.cards.filter((card) => card.imageUrl).length} remote image references).`);

async function fileExists(filePath) {
  try { await readFile(filePath); return true; } catch { return false; }
}
