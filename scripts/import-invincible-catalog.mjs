import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const output = resolve('public/invincible-catalog.json');
const publisher = { id: 'publisher:keepsake', name: 'Keepsake Cards' };
const franchise = { id: 'franchise:invincible', publisherId: publisher.id, name: 'Invincible' };
const series = {
  id: 'series:invincible-keepsake', franchiseId: franchise.id, name: 'Invincible',
  category: 'cards', collectionType: 'Keepsake trading cards',
};
const imageNote = 'The official checklists do not provide verified individual card-face images. Product images are not used as substitutes; missing images use the app placeholder.';
const sources = [
  {
    id: 'set:invincible-keepsake:season-1',
    name: 'Season 1',
    expectedRows: 601,
    productUrl: 'https://keepsaketradingcards.com/products/2025-invincible-season-1-keepsake-premiere-hobby-edition-box',
    checklistId: '1pM_9dfHehDdZ1g30NybcWQi05eywnrkm',
    checklistUrl: 'https://docs.google.com/spreadsheets/d/1pM_9dfHehDdZ1g30NybcWQi05eywnrkm/edit',
  },
  {
    id: 'set:invincible-keepsake:season-2',
    name: 'Season 2',
    expectedRows: 608,
    productUrl: 'https://keepsaketradingcards.com/products/2026-invincible-season-2-keepsake-premiere-breaker-edition-box',
    checklistId: '1KapN8dGAxHhqDWiyQAnrRto-M2WKef6Z',
    checklistUrl: 'https://docs.google.com/spreadsheets/d/1KapN8dGAxHhqDWiyQAnrRto-M2WKef6Z/edit',
  },
];

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') { cell += '"'; index++; }
      else if (character === '"') quoted = false;
      else cell += character;
    } else if (character === '"') quoted = true;
    else if (character === ',') { row.push(cell); cell = ''; }
    else if (character === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += character;
  }
  if (quoted) throw new Error('The checklist CSV ended inside a quoted cell.');
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  return rows;
}

function slug(value) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'unnumbered';
}

function cardId(setId, number, name) {
  return `card:${setId}:${slug(number)}${number.toUpperCase() === 'AUTO' ? `:${slug(name)}` : ''}`;
}

async function fetchChecklist(source) {
  const url = `https://docs.google.com/spreadsheets/d/${source.checklistId}/export?format=csv`;
  const response = await fetch(url, {
    headers: { 'user-agent': 'Collect Everything catalog builder (contact: project repository)' },
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`${source.name} checklist returned HTTP ${response.status}. No file was written.`);
  const rows = parseCsv(await response.text());
  const header = rows.shift();
  if (!header || header[0] !== '' || header[1]?.trim() !== 'Name' || header[2]?.trim() !== 'Card Type'
    || !header.slice(3).some((value) => value.trim() === 'Variation')) {
    throw new Error(`${source.name} checklist columns changed. Review the official sheet before import. No file was written.`);
  }
  const entries = rows.filter((row) => row.some((value) => value.trim())).map((row) => ({
    setId: source.id,
    number: row[0]?.trim() ?? '',
    name: row[1]?.trim() ?? '',
    cardType: row[2]?.trim() ?? '',
  }));
  if (entries.length !== source.expectedRows) {
    throw new Error(`${source.name} checklist has ${entries.length} rows; expected ${source.expectedRows}. Review it before import. No file was written.`);
  }
  const identities = new Set();
  const numbers = new Map();
  for (const entry of entries) {
    if (!entry.number || !entry.name || !entry.cardType) throw new Error(`${source.name} contains a blank number, name, or card type.`);
    const id = cardId(entry.setId, entry.number, entry.name);
    if (identities.has(id)) throw new Error(`${source.name} repeats catalog identity ${id}. No file was written.`);
    identities.add(id);
    const names = numbers.get(entry.number) ?? new Set();
    names.add(entry.name);
    numbers.set(entry.number, names);
  }
  for (const [number, names] of numbers) {
    if (names.size > 1 && number !== 'AUTO') throw new Error(`${source.name} repeats unexpected number ${number}. No file was written.`);
  }
  const expectedNumericNumbers = new Set(Array.from({ length: 600 }, (_, index) => String(index + 1)));
  const numericNumbers = new Set([...numbers.keys()].filter((number) => /^\d+$/.test(number)));
  if (numericNumbers.size !== 600 || [...expectedNumericNumbers].some((number) => !numericNumbers.has(number))) {
    throw new Error(`${source.name} must contain every numbered entry from 1 through 600 exactly once. No file was written.`);
  }
  const textualNumbers = [...numbers.keys()].filter((number) => !/^\d+$/.test(number)).sort();
  const expectedTextualNumbers = (source.name === 'Season 1' ? ['Comic #1'] : ['3D-1', 'AUTO', 'Comic #1']).sort();
  if (JSON.stringify(textualNumbers) !== JSON.stringify(expectedTextualNumbers)) {
    throw new Error(`${source.name} has unexpected nonnumeric checklist identities: ${textualNumbers.join(', ')}. No file was written.`);
  }
  if (source.name === 'Season 2' && numbers.get('AUTO')?.size !== 6) {
    throw new Error('Season 2 must contain six named AUTO entries. No file was written.');
  }
  return entries;
}

const cards = [];
for (const [index, source] of sources.entries()) {
  if (index) await new Promise((resolveDelay) => setTimeout(resolveDelay, 600));
  cards.push(...await fetchChecklist(source));
}

const catalog = {
  schemaVersion: 1,
  source: 'Keepsake official Invincible card checklists',
  publisher,
  franchise,
  series,
  sets: sources.map(({ id, name, expectedRows: cardCount, productUrl, checklistUrl }) => ({
    id, name, cardCount, productUrl, checklistUrl, trackedByDefault: true,
  })),
  cards,
  imageNote,
};

await mkdir(dirname(output), { recursive: true });
await writeFile(output, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
console.log(`Wrote ${output}: ${sources.length} seasons, ${cards.length} unique checklist entries. Parallel columns were excluded.`);
