import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { decodeEntities, numberedOpusSetForStarterNumber, parseOfficialStarterPage } from './fftcg-starter-utils.mjs';

const browserUrl = 'https://fftcg.square-enix-games.com/na/card-browser';
const apiUrl = 'https://fftcg.square-enix-games.com/na/get-cards';
const starterSources = [
  'https://www.square-enix-shop.com/jp/ff-tcg/products/starter.html',
  'https://fftcg.square-enix-games.com/en/news/new-booster-and-starter-sets-rebellion-s-call-and-golbez-vs-cecil',
  'https://fftcg.square-enix-games.com/en/news/new-product-information-starter-set-2025-vol-1-vol-2',
];
const expectedSetNames = [
  'Opus I', 'Opus II', 'Opus III', 'Opus IV', 'Opus V', 'Opus VI', 'Opus VII',
  'Opus VIII', 'Opus IX', 'Opus X', 'Opus XI', 'Opus XII', 'Opus XIII', 'Opus XIV',
  'Crystal Dominion', 'Emissaries of Light', "Rebellion's Call", 'Resurgence of Power',
  'From Nightmares', 'Dawn of Heroes', 'Beyond Destiny', 'Hidden Hope', 'Hidden Trials',
  'Hidden Legends', 'Tears of the Planet', 'Gunslinger in the Abyss', 'Journey of Discovery',
  'Dreamlike Oceans', 'Blissful Eternity', 'Memories of Life', 'Boss Deck Chaos',
  'Boss Deck FFVII', 'Dissidia Collection Set', 'Legacy Collection',
];

function slugify(value) {
  return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function romanNumber(value) {
  if (!/^(?=.)M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/i.test(value)) return 0;
  const values = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  let total = 0;
  for (let index = 0; index < value.length; index++) {
    const current = values[value[index].toUpperCase()];
    const next = values[value[index + 1]?.toUpperCase()] ?? 0;
    total += current < next ? -current : current;
  }
  return total;
}

function imageFileName(url) {
  return new URL(url).pathname.split('/').pop() ?? '';
}

function isFullArtImage(url) {
  return /(?:_FL(?:_eg)?(?:_[0-9]+)?|_eg_FL(?:_[0-9]+)?|-fl(?:-eg)?)(?:\.(?:jpg|jpeg|png))$/i.test(imageFileName(url));
}

function deriveVariants(setName, cardNumber, imageUrls) {
  const normalImages = imageUrls.filter((url) => !isFullArtImage(url)
    && !/(?:_premium|_SP|_SS2|_ho)(?:_|\.|$)/i.test(imageFileName(url)));
  const primaryCode = cardNumber.split('/')[0];
  const primaryFile = primaryCode.toLowerCase();
  const normalUrl = normalImages.find((url) => {
    const file = imageFileName(url).toLowerCase();
    return file === `${primaryFile}_eg.jpg` || file === `${primaryFile}-eg.jpg` || file === `${primaryFile}.png`;
  })
    ?? normalImages[0] ?? imageUrls[0];
  const premiumImages = imageUrls.filter((url) => /_premium(?:_eg)?\.(?:jpg|jpeg|png)$/i.test(imageFileName(url)) || /_eg_premium\.(?:jpg|jpeg|png)$/i.test(imageFileName(url)) || /_ho\.(?:jpg|jpeg|png)$/i.test(imageFileName(url)));
  const fullArtImages = imageUrls.filter(isFullArtImage);
  const isNoirTreatment = setName === 'Memories of Life' && cardNumber === '7-034L';
  const specialImages = imageUrls.filter((url) => /_(?:SP|SS2)(?:_|\.|$)/i.test(imageFileName(url)));
  return [
    { treatment: 'normal', name: 'Normal', imageUrls: [normalUrl] },
    {
      treatment: 'foil',
      name: 'Foil',
      imageUrls: premiumImages.length ? premiumImages : [normalUrl],
      ...(!premiumImages.length ? { imageNote: 'The foil finish is not visible in Square Enix’s available catalog image.' } : {}),
    },
    ...(fullArtImages.length && !isNoirTreatment ? [{ treatment: 'full-art', name: 'Full Art', imageUrls: fullArtImages }] : []),
    ...(isNoirTreatment ? [{ treatment: 'special', name: 'Noir', imageUrls: fullArtImages }] : []),
    ...(specialImages.length ? [{ treatment: 'special', name: 'Special', imageUrls: specialImages }] : []),
  ];
}

const page = await fetch(browserUrl, { headers: { 'User-Agent': 'CollectEverythingCatalogBuilder/1.0 (personal FFTCG collection catalog)' } });
if (!page.ok) throw new Error(`Square Enix Card Browser returned HTTP ${page.status}.`);
const html = await page.text();
const filterStart = html.indexOf('class="filter set multi"');
const filterEnd = html.indexOf('class="filter category multi"', filterStart);
if (filterStart < 0 || filterEnd < 0) throw new Error('Could not locate the official Card Browser set filters. No file was written.');
const setFilter = html.slice(filterStart, filterEnd);
const setNames = [...setFilter.matchAll(/data-value="([^"]+)"/g)].map((match) => match[1].trim());
const expectedNumberedSets = expectedSetNames.slice(0, 30);
const expectedProductSets = expectedSetNames.slice(30);
const additionalSets = setNames.filter((name) => !expectedSetNames.includes(name));
const futureOpusNumbers = additionalSets.map((name) => {
  const match = /^Opus ([IVXLCDM]+)$/i.exec(name);
  return match ? romanNumber(match[1]) : 0;
});
const expectedSetOrder = [
  ...expectedNumberedSets,
  ...additionalSets,
  ...expectedProductSets,
];
if (JSON.stringify(setNames) !== JSON.stringify(expectedSetOrder)
  || futureOpusNumbers.some((number, index) => number !== 31 + index)) {
  throw new Error('The official Card Browser set list changed. Review the new release names before importing. No file was written.');
}

const query = {
  language: 'en_US', text: '', type: [], element: [], cost: [], rarity: [], power: [],
  category_1: [], set: setNames, multicard: '', ex_burst: '', code: '', special: '', exactmatch: 0,
};
const response = await fetch(apiUrl, {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
  body: JSON.stringify(query),
});
if (!response.ok) throw new Error(`Square Enix Card Browser returned HTTP ${response.status}.`);
const result = await response.json();
if (!Array.isArray(result.cards) || result.count !== result.cards.length) {
  throw new Error('Square Enix returned a partial or unexpected card list. No file was written.');
}

const setCards = new Map(setNames.map((name) => [name, new Map()]));
const knownSets = new Set(setNames);
const starterPages = new Map();
for (const sourceUrl of starterSources) {
  const response = await fetch(sourceUrl, { headers: { 'User-Agent': 'CollectEverythingCatalogBuilder/1.0 (personal FFTCG collection catalog)' } });
  if (!response.ok) throw new Error(`Official starter source ${sourceUrl} returned HTTP ${response.status}. No file was written.`);
  const parsed = parseOfficialStarterPage(await response.text(), sourceUrl);
  for (const entry of parsed) {
    const current = starterPages.get(entry.number) ?? { number: entry.number, name: '', imageUrls: [], sourceUrls: [] };
    if (current.name && entry.name && current.name !== entry.name) throw new Error(`Official starter sources disagree on the English name of ${entry.number}: ${current.name} / ${entry.name}. No file was written.`);
    starterPages.set(entry.number, {
      number: entry.number,
      name: current.name || entry.name,
      imageUrls: [...new Set([...current.imageUrls, ...entry.imageUrls])],
      sourceUrls: [...new Set([...current.sourceUrls, ...entry.sourceUrls])],
    });
  }
}

const starterFullArtNumbers = new Set(['17-132S', '17-133S', '17-136S', '17-139S', '17-140S']);

async function verifiedImage(url) {
  try {
    const response = await fetch(url, { method: 'HEAD', headers: { 'User-Agent': 'CollectEverythingCatalogBuilder/1.0 (personal FFTCG collection catalog)' } });
    return response.ok && (response.headers.get('content-type') ?? '').toLowerCase().startsWith('image/');
  } catch { return false; }
}

async function candidateCdnImages(number) {
  const root = 'https://fftcg.cdn.sewest.net/images/cards/full/';
  const candidates = [`${root}${number}_eg.jpg`];
  if (starterFullArtNumbers.has(number)) candidates.push(`${root}${number}_FL_eg.jpg`);
  const checks = await Promise.all(candidates.map(async (url) => ({ url, valid: await verifiedImage(url) })));
  return checks.filter((item) => item.valid).map((item) => item.url);
}

for (const sourceCard of result.cards) {
  if (typeof sourceCard.code !== 'string' || !sourceCard.code.trim() || !Array.isArray(sourceCard.set)) {
    throw new Error('Square Enix returned a card without a usable code or set. No file was written.');
  }
  const starterSetName = numberedOpusSetForStarterNumber(sourceCard.code, setNames);
  const memberships = starterSetName ? [starterSetName] : sourceCard.set.filter((name) => knownSets.has(name));
  if (!memberships.length) throw new Error(`Card ${sourceCard.code} is not assigned to a listed set. No file was written.`);
  const name = typeof sourceCard.name_en === 'string' ? decodeEntities(sourceCard.name_en).replace(/\s+/g, ' ').trim() : '';
  const rarity = typeof sourceCard.rarity === 'string' ? sourceCard.rarity.trim() : '';
  const starterPageEntry = /^\d+-\d{3}S$/.test(sourceCard.code) ? starterPages.get(sourceCard.code) : undefined;
  const imageUrls = [...new Set([
    ...(Array.isArray(sourceCard.images?.full) ? sourceCard.images.full.filter((url) => typeof url === 'string' && url.trim()) : []),
  ])];
  for (const image of imageUrls) {
    const url = new URL(image);
    if (url.protocol !== 'https:' || !((url.hostname === 'fftcg.cdn.sewest.net' && (url.pathname.startsWith('/images/cards/full/') || /^\/\d{4}-\d{2}\//.test(url.pathname)))
      || (url.hostname === 'www.square-enix-shop.com' && /^\/jp\/ff-tcg\/(?:card\/cimg\/large\/|news\/img\/)/.test(url.pathname)))
      || !/\.(?:jpg|jpeg|png)$/i.test(url.pathname)) {
      throw new Error(`Card ${sourceCard.code} has an unexpected image host or path. No file was written.`);
    }
  }
  const legacySourceSet = sourceCard.set.find((name) => knownSets.has(name));
  for (const setName of memberships) {
    const cards = setCards.get(setName);
    if (cards.has(sourceCard.code)) throw new Error(`Set ${setName} repeats card code ${sourceCard.code}. No file was written.`);
    cards.set(sourceCard.code, {
      ...(starterSetName && legacySourceSet && legacySourceSet !== starterSetName ? { id: `set:final-fantasy-tcg:${slugify(legacySourceSet)}:${sourceCard.code}` } : {}),
      number: sourceCard.code.trim(),
      name,
      ...(rarity ? { rarity } : {}),
      imageUrls,
      variants: deriveVariants(setName, sourceCard.code.trim(), imageUrls),
      ...(starterPageEntry?.sourceUrls.length ? { sourceUrls: starterPageEntry.sourceUrls } : {}),
      ...(!name || !rarity ? { sourceNote: `The Square Enix Card Browser did not provide an English name${!rarity ? ' or rarity' : ''} for this entry.` } : {}),
    });
  }
}

for (const [number, source] of starterPages) {
  const setName = numberedOpusSetForStarterNumber(number, setNames);
  if (!setName || !/^\d+-\d{3}S$/.test(number) || setCards.get(setName)?.has(number)) continue;
  if (!source.name) throw new Error(`Official starter sources do not provide a verified English name for ${number}. No file was written.`);
  let imageUrls = [...new Set([...await candidateCdnImages(number), ...source.imageUrls])];
  if (!imageUrls.length) throw new Error(`Official starter sources provide no usable image for ${number}. No file was written.`);
  const validImages = [];
  for (const image of imageUrls) if (await verifiedImage(image)) validImages.push(image);
  imageUrls = [...new Set(validImages)];
  if (!imageUrls.some((image) => !/(?:_FL|_premium|_SP|_SS2|_ho)(?:_|\.|$)/i.test(new URL(image).pathname.split('/').at(-1) ?? '')
    && !/-fl(?:-eg)?(?:\.(?:jpg|jpeg|png))?$/i.test(new URL(image).pathname.split('/').at(-1) ?? ''))) {
    throw new Error(`Official starter sources provide no verified standard image for ${number}. No file was written.`);
  }
  setCards.get(setName).set(number, {
    number,
    name: source.name,
    rarity: 'S',
    imageUrls,
    variants: deriveVariants(setName, number, imageUrls),
    sourceUrls: source.sourceUrls,
  });
}

const sets = setNames.map((name) => {
  const cards = [...setCards.get(name).values()].sort((left, right) => left.number.localeCompare(right.number, 'en'));
  if (!cards.length) throw new Error(`Set ${name} returned no card definitions. No file was written.`);
  const rarityCounts = {};
  for (const card of cards) if (card.rarity) rarityCounts[card.rarity] = (rarityCounts[card.rarity] ?? 0) + 1;
  return {
    id: `set:final-fantasy-tcg:${slugify(name)}`,
    seriesId: 'series:final-fantasy-tcg',
    name,
    cardCount: cards.length,
    rarityScheme: Object.keys(rarityCounts),
    rarityCounts,
    trackedByDefault: name === 'Memories of Life',
  };
});

const cards = setNames.flatMap((name) => {
  const setId = `set:final-fantasy-tcg:${slugify(name)}`;
  return [...setCards.get(name).values()].sort((left, right) => left.number.localeCompare(right.number, 'en'))
    .map((card) => ({ setId, ...card }));
});
const unnamed = cards.filter((card) => !card.name).length;
const output = {
  schemaVersion: 4,
  source: 'Square Enix official Card Browser',
  cataloguedAt: new Date().toISOString(),
  browserUrl,
  sourceCardCount: result.count,
  supplementalSourceUrls: starterSources,
  sets,
  cards,
};
const outputPath = resolve('public/fftcg-catalog.json');
await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
console.log(`Wrote ${sets.length} sets, ${cards.length} set-specific card definitions from ${result.count} browser records, and ${unnamed} entries without official English names to ${outputPath}.`);
