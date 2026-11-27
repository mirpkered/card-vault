import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUTPUT = path.join(ROOT, 'public', 'mario-sports-superstars-catalog.json');
const CATEGORY_URL = 'https://www.mariowiki.com/Category:Mario_Sports_Superstars_images';
const NUMBERING_URL = 'https://amiibo.life/amiibo/mario-sports-superstars';
const API_URL = 'https://www.mariowiki.com/api.php';
const USER_AGENT = 'CollectEverythingCardCatalog/0.1 (https://github.com/mirpkered/card-vault; personal collection catalog research)';
const SPORT_ORDER = ['Soccer', 'Baseball', 'Tennis', 'Golf', 'Horse Racing'];
const SPORT_FILE_PART = { Soccer: 'Soccer', Baseball: 'Baseball', Tennis: 'Tennis', Golf: 'Golf', 'Horse Racing': 'HorseRacing' };
const CHARACTER_ORDER = [
  'Mario', 'Luigi', 'Peach', 'Daisy', 'Yoshi', 'Wario', 'Waluigi', 'Donkey Kong', 'Diddy Kong',
  'Bowser', 'Bowser Jr.', 'Boo', 'Baby Mario', 'Baby Luigi', 'Birdo', 'Rosalina', 'Metal Mario', 'Pink Gold Peach',
];
const CHARACTER_FILE_PART = {
  'Donkey Kong': 'DonkeyKong', 'Diddy Kong': 'DiddyKong', 'Bowser Jr.': 'BowserJr',
  'Baby Mario': 'BabyMario', 'Baby Luigi': 'BabyLuigi', 'Metal Mario': 'MetalMario', 'Pink Gold Peach': 'PinkGoldPeach',
};
const WAIT = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function fetchWithRetry(url, init = {}, attempts = 3) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const response = await fetch(url, { ...init, headers: { 'User-Agent': USER_AGENT, ...(init.headers ?? {}) } });
      if (response.ok) return response;
      const retryable = response.status === 429 || response.status >= 500;
      const message = `HTTP ${response.status} for ${url}`;
      if (!retryable || attempt === attempts - 1) throw new Error(message);
      lastError = new Error(message);
      const retryAfter = Number(response.headers.get('retry-after'));
      await WAIT(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 600 * (attempt + 1));
    } catch (error) {
      lastError = error;
      if (attempt === attempts - 1) break;
      await WAIT(600 * (attempt + 1));
    }
  }
  throw lastError ?? new Error(`Could not fetch ${url}`);
}

async function requestJson(url) {
  const response = await fetchWithRetry(url, { headers: { Accept: 'application/json' } });
  return response.json();
}

function apiUrl(parameters) {
  const url = new URL(API_URL);
  for (const [key, value] of Object.entries(parameters)) url.searchParams.set(key, value);
  return url;
}

function filePart(value, map) { return map[value] ?? value.replaceAll(' ', ''); }
function imageSignature(bytes, mime) {
  if (mime === 'image/png') return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mime === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return false;
}

async function verifyOriginalImage(info) {
  await WAIT(220);
  const response = await fetchWithRetry(info.url, { headers: { Accept: 'image/jpeg,image/png,*/*;q=0.8' } });
  const actualMime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!actualMime?.startsWith('image/') || actualMime !== info.mime.toLowerCase() || !imageSignature(bytes, actualMime)) {
    throw new Error(`Source for ${info.filename} did not return a valid ${info.mime} image (received ${actualMime ?? 'no content type'}).`);
  }
  return createHash('sha256').update(bytes).digest('hex');
}

const categoryData = await requestJson(apiUrl({
  action: 'query', format: 'json', list: 'categorymembers', cmtitle: 'Category:Mario_Sports_Superstars_images', cmtype: 'file', cmlimit: 'max',
}));
const categoryFiles = categoryData.query?.categorymembers;
if (!Array.isArray(categoryFiles)) throw new Error('MarioWiki category response was missing file records.');
const amiiboCardFiles = categoryFiles.filter((file) => /^File:MSS amiibo /.test(file.title));
if (amiiboCardFiles.length !== 90) throw new Error(`MarioWiki category yielded ${amiiboCardFiles.length} individual card files; expected 90.`);

const filesByName = new Map(amiiboCardFiles.map((file) => [file.title.replaceAll('_', ' ').replace(/^File:/, ''), file]));
const expectedCards = [];
for (let characterIndex = 0; characterIndex < CHARACTER_ORDER.length; characterIndex++) {
  const character = CHARACTER_ORDER[characterIndex];
  for (let sportIndex = 0; sportIndex < SPORT_ORDER.length; sportIndex++) {
    const sport = SPORT_ORDER[sportIndex];
    const stem = `MSS amiibo ${SPORT_FILE_PART[sport]} ${filePart(character, CHARACTER_FILE_PART)}`;
    const file = [...filesByName.entries()].find(([name]) => name.startsWith(`${stem}.`))?.[1];
    if (!file) throw new Error(`MarioWiki category is missing ${character} · ${sport} (${stem}).`);
    expectedCards.push({ number: String(characterIndex * SPORT_ORDER.length + sportIndex + 1).padStart(3, '0'), character, sport, filename: file.title.slice('File:'.length) });
  }
}
if (new Set(expectedCards.map((card) => card.filename)).size !== 90) throw new Error('MarioWiki filename mapping contains duplicate card images.');

const numberingResponse = await fetchWithRetry(NUMBERING_URL, { headers: { Accept: 'text/html' } });
const numberingHtml = await numberingResponse.text();
const numberingPattern = /<div class="name small-12 columns">\s*([^<]+?)\s*<\/div>[\s\S]{0,600}?<div class="series small-12 columns">\s*No\.\s*(\d+)\s*<\/div>/g;
const sourceNumbers = new Map();
for (const match of numberingHtml.matchAll(numberingPattern)) {
  const name = match[1].trim();
  const number = Number(match[2]);
  if (sourceNumbers.has(name)) throw new Error(`amiibo life repeats numbered card “${name}”.`);
  sourceNumbers.set(name, number);
}
if (sourceNumbers.size !== 90) throw new Error(`amiibo life yielded ${sourceNumbers.size} numbered cards; expected 90.`);
for (const card of expectedCards) {
  const sourceName = `${card.character} - ${card.sport}`;
  if (sourceNumbers.get(sourceName) !== Number(card.number)) {
    throw new Error(`Official number cross-check failed for ${sourceName}: amiibo life says ${sourceNumbers.get(sourceName) ?? 'missing'}, expected ${card.number}.`);
  }
}

const imageInfoByFilename = new Map();
for (let offset = 0; offset < expectedCards.length; offset += 50) {
  if (offset) await WAIT(500);
  const batch = expectedCards.slice(offset, offset + 50).map((card) => `File:${card.filename}`).join('|');
  const infoData = await requestJson(apiUrl({ action: 'query', format: 'json', prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', titles: batch }));
  for (const page of Object.values(infoData.query?.pages ?? {})) {
    const image = page.imageinfo?.[0];
    if (!image) throw new Error(`MarioWiki did not return original image details for ${page.title}.`);
    const filename = page.title.replaceAll('_', ' ').replace(/^File:/, '');
    const license = image.extmetadata?.LicenseShortName?.value?.trim();
    if (!license || !/fair use/i.test(license)) throw new Error(`Image license for ${filename} is not the expected fair-use scan notice: ${license || 'missing'}.`);
    imageInfoByFilename.set(filename, {
      url: image.url,
      pageUrl: image.descriptionurl,
      width: image.width,
      height: image.height,
      mime: image.mime,
      license,
    });
  }
}
if (imageInfoByFilename.size !== 90) throw new Error(`MarioWiki returned ${imageInfoByFilename.size} original image records; expected 90.`);

const cards = [];
const checksums = new Map();
for (const entry of expectedCards) {
  const source = imageInfoByFilename.get(entry.filename);
  if (!source || !source.url || !source.pageUrl || !Number.isInteger(source.width) || !Number.isInteger(source.height)) {
    throw new Error(`Original image metadata is incomplete for ${entry.filename}.`);
  }
  const original = new URL(source.url);
  if (original.protocol !== 'https:' || original.hostname !== 'mario.wiki.gallery') throw new Error(`Unexpected image host for ${entry.filename}: ${original.href}`);
  const sha256 = await verifyOriginalImage({ ...source, filename: entry.filename });
  checksums.set(sha256, [...(checksums.get(sha256) ?? []), entry.filename]);
  cards.push({
    number: entry.number,
    character: entry.character,
    sport: entry.sport,
    name: `${entry.character} · ${entry.sport}`,
    wikiFileName: entry.filename,
    imagePageUrl: source.pageUrl,
    imageUrl: source.url,
    imageMimeType: source.mime,
    imageWidth: source.width,
    imageHeight: source.height,
    imageLicense: source.license,
    sha256,
  });
}

const duplicateImages = [...checksums.values()].filter((filenames) => filenames.length > 1);
if (duplicateImages.length) throw new Error(`Duplicate source image hashes found: ${JSON.stringify(duplicateImages)}`);

const catalog = {
  schemaVersion: 1,
  source: 'Super Mario Wiki card image category + amiibo life card numbering',
  cataloguedAt: new Date().toISOString(),
  categoryUrl: CATEGORY_URL,
  numberingSourceUrl: NUMBERING_URL,
  publisher: { id: 'publisher:nintendo', name: 'Nintendo' },
  franchise: { id: 'franchise:mario', publisherId: 'publisher:nintendo', name: 'Mario' },
  series: {
    id: 'series:amiibo-mario-sports-superstars-cards', franchiseId: 'franchise:mario', name: 'Mario Sports Superstars',
    category: 'cards', releaseYear: 2017, platform: 'Nintendo 3DS', collectionType: 'Nintendo amiibo cards',
  },
  set: { id: 'set:amiibo:mario-sports-superstars', seriesId: 'series:amiibo-mario-sports-superstars-cards', name: 'Mario Sports Superstars', cardCount: 90, trackedByDefault: true },
  characters: CHARACTER_ORDER,
  sports: SPORT_ORDER,
  cards,
  imageRights: 'All 90 source files are labeled “Fair use scan” by Super Mario Wiki. They are linked remotely and are not copied into this repository. Do not treat public access as a redistribution license.',
};

await writeFile(OUTPUT, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
console.log(`Wrote ${path.relative(ROOT, OUTPUT)}: ${cards.length} original image URLs verified, ${checksums.size} unique image hashes, no image files copied.`);
