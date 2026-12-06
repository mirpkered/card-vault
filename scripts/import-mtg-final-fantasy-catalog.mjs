import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUTPUT = path.join(ROOT, 'public', 'mtg-final-fantasy-catalog.json');
const API = 'https://api.scryfall.com';
const USER_AGENT = 'CollectEverythingCatalogBuilder/0.1 (+https://github.com/mirpkered/card-vault)';
const MIN_REQUEST_GAP_MS = 700;
let lastRequestAt = 0;

const SOURCE_URLS = [
  'https://scryfall.com/docs/api',
  'https://scryfall.com/docs/api/rate-limits',
  'https://magic.wizards.com/en/products/final-fantasy',
  'https://magic.wizards.com/en/news/feature/collecting-final-fantasy',
  'https://magic.wizards.com/en/news/feature/final-fantasy-release-notes',
  'https://magic.wizards.com/en/news/feature/where-to-play-final-fantasy',
  'https://media.wizards.com/2025/downloads/card-sets/FIN_Cardlist_06042025.pdf',
  'https://magic.wizards.com/en/news/announcements/final-fantasy-starter-kit-decklists',
  'https://wpn.wizards.com/en/news/magic-the-gathering-r-final-fantasy-tm-events-and-promos-overview',
  'https://wpn.wizards.com/en/news/delight-fans-with-new-magic-the-gathering-final-fantasy-end-of-year',
  'https://magic.wizards.com/en/news/announcements/secret-lair-x-final-fantasy',
];

const SET_CONFIGS = [
  { code: 'FIN', tracked: true, required: (card) => numericBetween(card.collector_number, 1, 309), expectedRequired: 309 },
  { code: 'FIC', tracked: false, required: (card) => numericBetween(card.collector_number, 1, 400), expectedRequired: 400 },
  { code: 'FCA', tracked: false, required: (card) => numericBetween(card.collector_number, 1, 64), expectedRequired: 64 },
  { code: 'PFIN', tracked: false, required: () => true, expectedRequired: 94 },
  { code: 'RFIN', tracked: false, required: () => true, expectedRequired: 2, language: 'ja' },
  { code: 'WFIN', tracked: false, required: () => true, expectedRequired: 3 },
  { code: 'TFIN', tracked: false, required: () => true, expectedRequired: 37 },
  { code: 'TFIC', tracked: false, required: () => true, expectedRequired: 11 },
  { code: 'AFIN', tracked: false, required: () => true, expectedRequired: 53 },
  { code: 'AFIC', tracked: false, required: () => true, expectedRequired: 24 },
];
const SET_IDS = new Map();

const SECRET_LAIR_CARDS = new Map([
  ['Day of Judgment', { drop: 'Game Over', alternate: "Spara's Punishment" }],
  ['Temporal Extortion', { drop: 'Game Over', alternate: 'Absorb into Time' }],
  ['Toxic Deluge', { drop: 'Game Over', alternate: 'Merciless Poisoning' }],
  ["Praetor's Grasp", { drop: 'Game Over', alternate: 'Unseat the Usurper' }],
  ['Star of Extinction', { drop: 'Game Over', alternate: 'Meteorfall' }],
  ['Prismatic Ending', { drop: 'Grimoire', alternate: "Yuna's Holy Magic" }],
  ['Cyclonic Rift', { drop: 'Grimoire', alternate: "Hope's Aero Magic" }],
  ['Damn', { drop: 'Grimoire', alternate: "Noctis's Death Magic" }],
  ['Lightning Bolt', { drop: 'Grimoire', alternate: "Vivi's Thunder Magic" }],
  ['Heroic Intervention', { drop: 'Grimoire', alternate: "Aerith's Curaga Magic" }],
  ['Staff of the Storyteller', { drop: 'Weapons', alternate: "Yuna's Sending Staff" }],
  ['Blade of Selves', { drop: 'Weapons', alternate: "Clive's Invictus Blade" }],
  ["Umezawa's Jitte", { drop: 'Weapons', alternate: "Cloud's Buster Sword" }],
  ['Colossus Hammer', { drop: 'Weapons', alternate: "Gaia's Dark Hammer" }],
  ['Sword of Truth and Justice', { drop: 'Weapons', alternate: "Tidus's Brotherhood Sword" }],
]);
const SECRET_LAIR_QUERY = `set:sld (${[...SECRET_LAIR_CARDS.keys(), 'Gilded Lotus'].map((name) => `name:"${name.replaceAll('"', '\\"')}"`).join(' or ')}) lang:en`;
const GAME_TAGS = new Map([
  ['ffi', 'Final Fantasy I'], ['ff1', 'Final Fantasy I'], ['ffii', 'Final Fantasy II'], ['ff2', 'Final Fantasy II'],
  ['ffiii', 'Final Fantasy III'], ['ff3', 'Final Fantasy III'], ['ffiv', 'Final Fantasy IV'], ['ff4', 'Final Fantasy IV'],
  ['ffv', 'Final Fantasy V'], ['ff5', 'Final Fantasy V'], ['ffvi', 'Final Fantasy VI'], ['ff6', 'Final Fantasy VI'],
  ['ffvii', 'Final Fantasy VII'], ['ff7', 'Final Fantasy VII'], ['ffviii', 'Final Fantasy VIII'], ['ff8', 'Final Fantasy VIII'],
  ['ffix', 'Final Fantasy IX'], ['ff9', 'Final Fantasy IX'], ['ffx', 'Final Fantasy X'], ['ff10', 'Final Fantasy X'],
  ['ffxi', 'Final Fantasy XI'], ['ff11', 'Final Fantasy XI'], ['ffxii', 'Final Fantasy XII'], ['ff12', 'Final Fantasy XII'],
  ['ffxiii', 'Final Fantasy XIII'], ['ff13', 'Final Fantasy XIII'], ['ffxiv', 'Final Fantasy XIV'], ['ff14', 'Final Fantasy XIV'],
  ['ffxv', 'Final Fantasy XV'], ['ff15', 'Final Fantasy XV'], ['ffxvi', 'Final Fantasy XVI'], ['ff16', 'Final Fantasy XVI'],
]);
const PRODUCT_TAGS = new Map([
  ['chocobotrackfoil', 'Chocobo Bundle'], ['prerelease', 'Prerelease'], ['datestamped', 'Date-stamped promo'],
  ['buyabox', 'Buy-a-Box promo'], ['storechampionship', 'Store Championship'], ['commanderparty', 'Commander Party'],
  ['playpromo', 'WPN Play promo'], ['mediainsert', 'Media insert'], ['tourney', 'Tournament promo'],
  ['promopack', 'Promo Pack'], ['universesbeyond', 'Final Fantasy crossover'],
]);
const TREATMENT_TAGS = new Map([
  ['borderless', 'Borderless'], ['extendedart', 'Extended art'], ['showcase', 'Showcase'], ['etched', 'Etched'],
  ['inverted', 'Inverted'], ['textured', 'Textured'], ['serialized', 'Serialized'], ['shatteredglass', 'Shattered glass'],
]);
const SET_PRODUCT_NAME = new Map([
  ['FIN', 'Final Fantasy main set'], ['FIC', 'Final Fantasy Commander'], ['FCA', 'Final Fantasy: Through the Ages'],
  ['PFIN', 'Final Fantasy promos'], ['RFIN', 'Final Fantasy Japanese regional promos'], ['WFIN', 'Final Fantasy Asia WPN promo tokens'],
  ['TFIN', 'Final Fantasy tokens'], ['TFIC', 'Final Fantasy Commander tokens'], ['AFIN', 'Final Fantasy art cards'],
  ['AFIC', 'Final Fantasy Scene Box art cards'], ['PMEI', 'Final Fantasy media insert promos'],
  ['PPRO', 'Final Fantasy tournament promos'], ['PW25', 'Final Fantasy WPN play promos'],
]);

function numericBetween(value, min, max) {
  if (!/^\d+$/.test(String(value))) return false;
  const number = Number(value);
  return number >= min && number <= max;
}
function slug(value) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'set';
}
function lowerSetCode(value) { return String(value).toLowerCase(); }
function setIdFor(code, group) {
  const suffix = group ? `sld-${slug(group)}` : lowerSetCode(code);
  const id = `set:mtg-final-fantasy:${suffix}`;
  SET_IDS.set(`${code}:${group ?? ''}`, id);
  return id;
}
function cardId(id) { return `card:mtg-final-fantasy:${id}`; }
function colorOrder(value) { return ['W', 'U', 'B', 'R', 'G'].filter((color) => value.includes(color)); }
function unique(values) { return [...new Set(values.filter((value) => typeof value === 'string' && value.trim()))]; }
function isPhysicalPaperCard(card) { return Array.isArray(card?.games) && card.games.includes('paper'); }
function wait(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function requestJson(url) {
  const gap = MIN_REQUEST_GAP_MS - (Date.now() - lastRequestAt);
  if (gap > 0) await wait(gap);
  for (let attempt = 0; attempt < 4; attempt++) {
    lastRequestAt = Date.now();
    const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } });
    if (response.ok) return response.json();
    if ((response.status === 429 || response.status >= 500) && attempt < 3) {
      const retryAfter = Number(response.headers.get('retry-after'));
      await wait(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : (attempt + 1) * 1800);
      continue;
    }
    const details = await response.text();
    throw new Error(`Scryfall request failed (${response.status}) for ${url}: ${details.slice(0, 300)}`);
  }
  throw new Error(`Scryfall request failed after retries: ${url}`);
}

async function searchAll(query, uniqueBy = 'prints') {
  let url = new URL(`${API}/cards/search`);
  url.searchParams.set('q', query);
  url.searchParams.set('unique', uniqueBy);
  url.searchParams.set('order', 'set');
  url.searchParams.set('include_extras', 'true');
  const output = [];
  while (url) {
    const page = await requestJson(url.toString());
    if (!Array.isArray(page.data)) throw new Error(`Scryfall returned no card page for query: ${query}`);
    output.push(...page.data);
    url = page.has_more && page.next_page ? new URL(page.next_page) : null;
  }
  return output;
}

function imageFaces(card) {
  const faces = Array.isArray(card.card_faces) ? card.card_faces : [];
  if (faces.length > 1) {
    const faceImages = faces.map((face, index) => ({
      face: index === 0 ? 'front' : 'back',
      name: face.name,
      url: face.image_uris?.normal ?? face.image_uris?.large ?? face.image_uris?.png,
    }));
    if (faceImages.every((face) => face.url)) return faceImages;
    const sharedImage = card.image_uris?.normal ?? card.image_uris?.large ?? card.image_uris?.png;
    if (sharedImage) return [{ face: 'front', name: faces[0].name ?? card.name, url: sharedImage }];
    if (faceImages[0]?.url) return [faceImages[0]];
    return [];
  }
  const image = card.image_uris?.normal ?? card.image_uris?.large ?? card.image_uris?.png;
  return image ? [{ face: 'front', name: card.name, url: image }] : [];
}

function treatmentLabels(card) {
  const raw = [...(card.frame_effects ?? []), ...(card.promo_types ?? [])];
  const values = [];
  for (const item of raw) {
    if (TREATMENT_TAGS.has(item)) values.push(TREATMENT_TAGS.get(item));
    else if (PRODUCT_TAGS.has(item) && item !== 'universesbeyond') values.push(PRODUCT_TAGS.get(item));
  }
  if ((card.finishes ?? []).includes('surgefoil')) values.push('Surge foil');
  if ((card.finishes ?? []).includes('etched')) values.push('Etched foil');
  return unique(values).sort((a, b) => a.localeCompare(b));
}

function productAssociations(card, code, explicitProduct) {
  const output = [];
  if (explicitProduct) output.push(explicitProduct);
  else if (SET_PRODUCT_NAME.has(code)) output.push(SET_PRODUCT_NAME.get(code));
  for (const tag of card.promo_types ?? []) {
    if (tag !== 'universesbeyond' && PRODUCT_TAGS.has(tag)) output.push(PRODUCT_TAGS.get(tag));
  }
  const collectorNumber = Number(card.collector_number);
  if (code === 'FIN' && collectorNumber >= 552 && collectorNumber <= 563) output.push('Starter Kit');
  if ((code === 'FIN' && collectorNumber >= 564 && collectorNumber <= 576)
    || (code === 'FIC' && collectorNumber >= 466 && collectorNumber <= 482)) output.push('Chocobo Bundle');
  if (code === 'FIN' && Number(card.collector_number) >= 1 && Number(card.collector_number) <= 309) output.push('Main set');
  return unique(output).sort((a, b) => a.localeCompare(b));
}

function makeCardRecord(card, set, overrides = {}) {
  const code = card.set.toUpperCase();
  const setId = set.id;
  const id = cardId(card.id);
  const imageData = imageFaces(card);
  const images = imageData.map((image) => ({ url: image.url, source: 'verified-remote', ...(image.face ? { face: image.face } : {}) }));
  const finishes = unique(card.finishes ?? []).sort((a, b) => a.localeCompare(b));
  const versionNames = [];
  if (finishes.includes('nonfoil')) versionNames.push(['Normal', 'normal']);
  if (finishes.some((finish) => ['foil', 'etched', 'surgefoil', 'glossy'].includes(finish))) versionNames.push(['Foil', 'foil']);
  const variants = imageData.length ? versionNames.map(([name, treatment]) => ({
    id: `${id}:finish:${treatment}`,
    cardId: id,
    name,
    treatment,
    imageUrls: images,
    ...(treatment === 'foil' ? { imageNote: 'The Scryfall image is the printing image; it does not show the physical foil finish.' } : {}),
  })) : [];
  const optional = overrides.optional ?? !set.required(card);
  const colorIdentity = colorOrder(card.color_identity ?? []);
  const promoTypes = card.promo_types ?? [];
  const associatedGames = unique(promoTypes.map((tag) => GAME_TAGS.get(tag))).sort((a, b) => a.localeCompare(b));
  const productTags = productAssociations(card, code, overrides.productAssociation);
  const officialCollectorNumber = overrides.collectorNumber ?? card.collector_number;
  const sourceUrl = card.scryfall_uri ?? `https://scryfall.com/card/${lowerSetCode(code)}/${encodeURIComponent(card.collector_number)}`;
  const sourceSetName = overrides.setName ?? set.name;
  const canonicalName = overrides.canonicalName ?? card.name;
  const alternateName = overrides.alternateName ?? card.flavor_name ?? undefined;
  const displayName = overrides.displayName ?? alternateName ?? canonicalName;
  const faceNames = imageData.length > 1 ? imageData.map((image) => image.name) : undefined;
  const metadata = {
    scryfallId: card.id,
    ...(card.oracle_id ? { oracleId: card.oracle_id } : {}),
    setCode: code,
    setName: sourceSetName,
    collectorNumber: officialCollectorNumber,
    ...(officialCollectorNumber !== card.collector_number ? { scryfallCollectorNumber: card.collector_number } : {}),
    ...(card.released_at ? { releaseDate: card.released_at } : {}),
    ...(card.type_line ? { typeLine: card.type_line } : {}),
    colorIdentity,
    finishes,
    treatments: treatmentLabels(card),
    games: unique(card.games ?? []).sort((a, b) => a.localeCompare(b)),
    ...(card.artist ? { artist: card.artist } : card.artist_ids?.length ? { artist: card.artist_ids.join(', ') } : {}),
    language: card.lang ?? 'en',
    sourceUrl,
    ...(imageData[0]?.url ? { frontImageUrl: imageData[0].url } : {}),
    ...(imageData.length > 1 && imageData[1]?.url ? { backImageUrl: imageData[1].url } : {}),
    ...(faceNames ? { faceNames } : {}),
    canonicalName,
    ...(alternateName ? { alternateName } : {}),
    ...(associatedGames.length ? { associatedGames } : {}),
    ...(productTags.length ? { productAssociations: productTags } : {}),
    ...(promoTypes.length ? { promoTypes: unique(promoTypes).sort((a, b) => a.localeCompare(b)) } : {}),
    ...(promoTypes.includes('serialized') ? { serialized: true } : {}),
    ...(optional ? { optional: true, optionalReason: overrides.optionalReason ?? optionalReason(code, card) } : { optional: false }),
    ...(card.illustration_id ? { illustrationId: card.illustration_id } : {}),
  };
  const typeCategory = card.type_line?.split(' — ')[0];
  const definition = {
    id,
    setId,
    number: officialCollectorNumber,
    name: displayName,
    ...(typeCategory ? { category: typeCategory } : {}),
    ...(card.rarity ? { rarity: card.rarity } : {}),
    countsTowardSetCompletion: !optional,
    ...(optional ? { bonusLabel: optionalBonusLabel(card, code, productTags) } : {}),
    mtg: metadata,
  };
  return { definition, variants };
}

function optionalReason(code, card) {
  const number = card.collector_number;
  if ((card.promo_types ?? []).includes('serialized')) return 'Serialized printing; optional for standard set completion.';
  if (code === 'FIN' && !numericBetween(number, 1, 309)) return 'Supplemental or alternate printing; optional for the 309-card main set.';
  if (code === 'FIC' && !numericBetween(number, 1, 400)) return 'Alternate or supplemental Commander printing; optional for the 400-card deck checklist.';
  return 'Optional Final Fantasy MTG printing.';
}

function optionalBonusLabel(card, code, productTags) {
  if ((card.promo_types ?? []).includes('serialized')) return 'Serialized';
  const setLabel = SET_PRODUCT_NAME.get(code);
  const product = productTags.find((label) => label !== setLabel && label !== 'Main set');
  if (product) return product;
  const treatment = treatmentLabels(card).find((label) => !PRODUCT_TAGS.has(label.toLowerCase().replaceAll(' ', '')));
  if (treatment) return treatment;
  if (card.lang && card.lang !== 'en') return `${card.lang.toUpperCase()} printing`;
  return code === 'FIN' ? 'Alternate printing' : 'Optional printing';
}

function makeSetRecord(apiSet, code, group, expectedRequired, tracked, customName) {
  const id = setIdFor(code, group);
  return {
    id,
    seriesId: 'series:mtg-final-fantasy',
    name: customName ?? `${apiSet.name} (${code})`,
    mtgSetCode: code,
    tracked,
    expectedCardCount: expectedRequired,
    ...(apiSet.released_at ? { releaseDate: apiSet.released_at } : {}),
    sourceUrl: `https://scryfall.com/sets/${lowerSetCode(code)}`,
  };
}

function sourceCountNote(code, apiCount, englishCount) {
  if (apiCount === englishCount) return undefined;
  return `Scryfall set directory reports ${apiCount}; English printing search returned ${englishCount}. This count difference is retained for review.`;
}

async function loadSetDirectory() {
  const response = await requestJson(`${API}/sets`);
  if (!Array.isArray(response.data)) throw new Error('Scryfall set directory response was invalid.');
  return new Map(response.data.map((set) => [set.code.toUpperCase(), set]));
}

async function loadBaseSets(setDirectory, sets, cards, variants, audit) {
  for (const config of SET_CONFIGS) {
    const apiSet = setDirectory.get(config.code);
    if (!apiSet) throw new Error(`Scryfall no longer lists required Final Fantasy set ${config.code}.`);
    const language = config.language ?? 'en';
    const queriedCards = await searchAll(`set:${lowerSetCode(config.code)} lang:${language}`);
    const sourceCards = queriedCards.filter(isPhysicalPaperCard);
    const cardSet = makeSetRecord(apiSet, config.code, undefined, 0, config.tracked);
    const records = [];
    for (const sourceCard of sourceCards) {
      const overrides = {};
      if (config.code === 'RFIN' && sourceCard.lang !== 'en' && sourceCard.oracle_id) {
        const english = await searchAll(`oracleid:${sourceCard.oracle_id} lang:en`, 'cards');
        if (!english[0]?.name) throw new Error(`Could not resolve English canonical name for Japanese regional promo ${sourceCard.collector_number}.`);
        overrides.canonicalName = english[0].name;
        overrides.alternateName = sourceCard.name;
        overrides.displayName = english[0].name;
        overrides.productAssociation = 'Japanese Regional promo';
      }
      records.push(makeCardRecord(sourceCard, { ...config, id: cardSet.id, name: apiSet.name }, overrides));
    }
    const requiredCount = records.filter((entry) => entry.definition.countsTowardSetCompletion !== false).length;
    if (requiredCount !== config.expectedRequired) throw new Error(`${config.code} required checklist changed: expected ${config.expectedRequired}, got ${requiredCount}. Review official checklist rules before refreshing.`);
    cardSet.expectedCardCount = requiredCount;
    sets.push(cardSet);
    for (const item of records) { cards.push(item.definition); variants.push(...item.variants); }
    audit.push({ code: config.code, apiCardCount: apiSet.card_count, queryResultCount: queriedCards.length, importedCount: records.length,
      requiredCount, optionalCount: records.length - requiredCount, ...(sourceCountNote(config.code, apiSet.card_count, sourceCards.length) ? { sourceCountDiscrepancy: sourceCountNote(config.code, apiSet.card_count, sourceCards.length) } : {}) });
    console.log(`${config.code}: ${records.length} ${language} printing records; ${requiredCount} standard, ${records.length - requiredCount} optional.`);
  }
}

async function loadJapaneseOnlyChocobo(setDirectory, sets, cards, variants, audit) {
  const apiSet = setDirectory.get('FIN');
  const sourceCards = (await searchAll('set:fin number:551e lang:ja')).filter(isPhysicalPaperCard);
  if (sourceCards.length !== 1 || sourceCards[0].collector_number !== '551') throw new Error('The verified Japanese-only FIN #551e printing was not found as expected.');
  const set = sets.find((item) => item.id === 'set:mtg-final-fantasy:fin');
  const record = makeCardRecord(sourceCards[0], { id: set.id, name: apiSet.name, required: () => false }, {
    collectorNumber: '551e', optional: true, optionalReason: 'Japanese-only black Traveling Chocobo printing; optional language-exclusive artwork.',
    productAssociation: 'Japanese Collector Booster exclusive',
  });
  record.definition.name = 'Traveling Chocobo — Japanese Black';
  record.definition.mtg.alternateName = 'Traveling Chocobo — Japanese Black';
  set.expectedCardCount = 309;
  cards.push(record.definition); variants.push(...record.variants);
  const finAudit = audit.find((item) => item.code === 'FIN');
  if (finAudit) { finAudit.importedCount++; finAudit.optionalCount++; }
  console.log('FIN: included verified Japanese-exclusive Traveling Chocobo #551e as optional.');
}

async function loadScopedPromoSet(setDirectory, code, query, expectedCount, sets, cards, variants, audit, customName) {
  const apiSet = setDirectory.get(code);
  if (!apiSet) throw new Error(`Scryfall no longer lists the configured supplemental set ${code}.`);
  const sourceCards = await searchAll(query);
  const kept = sourceCards.filter((card) => card.set.toUpperCase() === code && (card.games ?? []).includes('paper'));
  if (kept.length !== expectedCount) throw new Error(`${code} verified Final Fantasy promo records changed: expected ${expectedCount}, received ${kept.length}. Review official product boundaries before updating.`);
  const cardSet = makeSetRecord(apiSet, code, undefined, kept.length, false, customName);
  sets.push(cardSet);
  for (const sourceCard of kept) {
    const productAssociation = code === 'PMEI' && sourceCard.name === 'Cloud, Midgar Mercenary' && sourceCard.collector_number === '2025-21'
      ? 'FINAL FANTASY VII Commander Deck — Game Edition'
      : customName;
    const record = makeCardRecord(sourceCard, { id: cardSet.id, name: apiSet.name, required: () => true }, { productAssociation });
    cards.push(record.definition); variants.push(...record.variants);
  }
  audit.push({ code, apiCardCount: apiSet.card_count, queryResultCount: sourceCards.length, importedCount: kept.length, requiredCount: kept.length, optionalCount: 0,
    sourceCountDiscrepancy: `Scoped import: ${kept.length} verified English Final Fantasy promo printing(s); unrelated ${apiSet.name} records are excluded.` });
  console.log(`${code}: ${kept.length} scoped Final Fantasy promotional printings.`);
}

async function loadSecretLair(setDirectory, sets, cards, variants, audit) {
  const apiSet = setDirectory.get('SLD');
  if (!apiSet) throw new Error('Scryfall Secret Lair set is missing.');
  const sourceCards = await searchAll(SECRET_LAIR_QUERY);
  const selected = [];
  for (const card of sourceCards) {
    if (card.set.toUpperCase() !== 'SLD' || !(card.games ?? []).includes('paper')) continue;
    if (card.name === 'Gilded Lotus' && (card.promo_types ?? []).includes('ffvii')) {
      selected.push({ card, group: 'Bundle Bonus', customName: 'Secret Lair — Bundle Bonus (SLD)', alternateName: undefined, product: 'Final Fantasy Secret Lair bundle bonus' });
      continue;
    }
    const config = SECRET_LAIR_CARDS.get(card.name);
    if (!config || !(card.promo_types ?? []).some((tag) => GAME_TAGS.has(tag))) continue;
    const normalizedFlavor = String(card.flavor_name ?? '').toLowerCase().replaceAll('spara', 'spira').replaceAll(/[’']/g, '');
    const normalizedOfficial = config.alternate.toLowerCase().replaceAll('spara', 'spira').replaceAll(/[’']/g, '');
    if (normalizedFlavor !== normalizedOfficial) continue;
    selected.push({ card, group: config.drop, customName: `Secret Lair — ${config.drop} (SLD)`, alternateName: config.alternate, product: `Secret Lair: ${config.drop}` });
  }
  if (selected.length !== 16) throw new Error(`Expected 15 Secret Lair cards and one bundle bonus; Scryfall returned ${selected.length}.`);
  const grouped = new Map();
  for (const item of selected) {
    const records = grouped.get(item.group) ?? [];
    records.push(item); grouped.set(item.group, records);
  }
  for (const [group, records] of grouped) {
    const customName = records[0].customName;
    const cardSet = makeSetRecord(apiSet, 'SLD', group, records.length, false, customName);
    sets.push(cardSet);
    for (const item of records) {
      const result = makeCardRecord(item.card, { id: cardSet.id, name: apiSet.name, required: () => true }, {
        alternateName: item.alternateName,
        productAssociation: item.product,
        setName: apiSet.name,
      });
      cards.push(result.definition); variants.push(...result.variants);
    }
  }
  audit.push({ code: 'SLD', apiCardCount: apiSet.card_count, queryResultCount: sourceCards.length, importedCount: selected.length, requiredCount: selected.length, optionalCount: 0,
    sourceCountDiscrepancy: `Scoped import: the three official Final Fantasy drops and the Gilded Lotus bundle bonus only; unrelated Secret Lair products are excluded.` });
  console.log(`SLD: 15 Secret Lair cards across three drops + 1 verified FF bundle bonus.`);
}

function compareSnapshots(previous, current) {
  if (!previous || !Array.isArray(previous.cards)) return { added: current.cards.length, removed: 0, changed: 0 };
  const old = new Map(previous.cards.map((card) => [card.id, card]));
  const next = new Map(current.cards.map((card) => [card.id, card]));
  return {
    added: [...next.keys()].filter((id) => !old.has(id)).length,
    removed: [...old.keys()].filter((id) => !next.has(id)).length,
    changed: [...next.keys()].filter((id) => old.has(id) && JSON.stringify(old.get(id)) !== JSON.stringify(next.get(id))).length,
  };
}

async function main() {
  let previous;
  try { previous = JSON.parse(await readFile(OUTPUT, 'utf8')); } catch { /* First catalog generation. */ }
  const directory = await loadSetDirectory();
  const sets = []; const cards = []; const variants = []; const audit = [];
  await loadBaseSets(directory, sets, cards, variants, audit);
  await loadJapaneseOnlyChocobo(directory, sets, cards, variants, audit);
  await loadScopedPromoSet(directory, 'PMEI', 'set:pmei (name:"Cloud, Midgar Mercenary" or name:"Zack Fair" or name:"Sazh\'s Chocobo") lang:en', 3, sets, cards, variants, audit, 'Final Fantasy game media-insert promo');
  await loadScopedPromoSet(directory, 'PPRO', 'set:ppro (name:"Cloud, Midgar Mercenary" or name:"Aerith Gainsborough") lang:en', 2, sets, cards, variants, audit, 'Final Fantasy tournament promo');
  await loadScopedPromoSet(directory, 'PW25', 'set:pw25 (name:"Yuna, Grand Summoner" or name:"Despark" or name:"Culling Ritual") lang:en', 3, sets, cards, variants, audit, 'Final Fantasy WPN event promo');
  await loadSecretLair(directory, sets, cards, variants, audit);

  const setOrder = new Map(sets.map((set, index) => [set.id, index]));
  const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
  cards.sort((a, b) => (setOrder.get(a.setId) ?? 0) - (setOrder.get(b.setId) ?? 0) || collator.compare(a.number, b.number) || a.id.localeCompare(b.id));
  variants.sort((a, b) => a.cardId.localeCompare(b.cardId) || a.id.localeCompare(b.id));
  sets.sort((a, b) => setOrder.get(a.id) - setOrder.get(b.id));
  const ids = new Set(cards.map((card) => card.id));
  if (ids.size !== cards.length) throw new Error('Scryfall returned duplicate printing identities. No snapshot was written.');
  if (cards.some((card) => card.id !== `card:mtg-final-fantasy:${card.mtg.scryfallId}`)) throw new Error('A printing identity is not stable or namespaced.');
  for (const set of sets) {
    const setCards = cards.filter((card) => card.setId === set.id);
    const required = setCards.filter((card) => card.countsTowardSetCompletion !== false).length;
    if (required !== set.expectedCardCount) throw new Error(`${set.name} expected completion count ${set.expectedCardCount}, generated ${required}.`);
  }
  const imageCount = cards.filter((card) => card.mtg.frontImageUrl).length;
  const imageCoverage = { total: cards.length, withImage: imageCount, withoutImage: cards.length - imageCount, percent: Math.round(imageCount * 1000 / cards.length) / 10 };
  const update = { schemaVersion: 1, source: 'Scryfall API; Wizards of the Coast product and promotion pages', seriesId: 'series:mtg-final-fantasy', sets, cards, variants, audit, sourceUrls: SOURCE_URLS, imageCoverage };
  const diff = compareSnapshots(previous, update);
  console.log(`Catalog diff: ${diff.added} added, ${diff.removed} removed, ${diff.changed} metadata changes.`);
  if (diff.removed && !process.argv.includes('--allow-source-removals')) {
    throw new Error('Catalog removals were detected. Review the diff and rerun with --allow-source-removals only after confirming the source correction. Snapshot was not overwritten.');
  }
  console.log(`Unique printing definitions: ${cards.length}; image coverage ${imageCoverage.withImage}/${imageCoverage.total} (${imageCoverage.percent}%).`);
  console.log(`Required checklist entries: ${cards.filter((card) => card.countsTowardSetCompletion !== false).length}; optional printings: ${cards.length - cards.filter((card) => card.countsTowardSetCompletion !== false).length}.`);
  await writeFile(OUTPUT, `${JSON.stringify(update, null, 2)}\n`, 'utf8');
  console.log(`Wrote ${path.relative(ROOT, OUTPUT)}.`);
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
