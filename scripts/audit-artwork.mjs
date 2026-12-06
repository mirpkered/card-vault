import { readFile, readdir, access } from 'node:fs/promises';
import { resolve, sep } from 'node:path';

const publicDir = resolve('public');
const remoteMode = process.argv.includes('--remote');
const sampleArg = process.argv.find((arg) => arg.startsWith('--samples='));
const sampleCount = Math.max(1, Number(sampleArg?.split('=')[1] ?? 2) || 2);
const timeoutMs = 12_000;

function collectImageReferences(value, inImageField = false, refs = []) {
  if (typeof value === 'string') {
    if (inImageField) refs.push(value);
    return refs;
  }
  if (Array.isArray(value)) {
    for (const entry of value) collectImageReferences(entry, inImageField, refs);
    return refs;
  }
  if (!value || typeof value !== 'object') return refs;
  for (const [key, entry] of Object.entries(value)) {
    const isImageField = /^(?:image|imageurl|imageurls|frontimageurl|backimageurl)$/i.test(key);
    // ImageSource objects also contain a `source` label; read only their URL.
    // Keep recursively discovering nested image fields, but don't interpret
    // unrelated strings inside an image object as paths or URLs.
    if (isImageField) collectImageReferences(entry, true, refs);
    else if (!inImageField || key.toLowerCase() === 'url' || (entry && typeof entry === 'object')) {
      collectImageReferences(entry, inImageField && key.toLowerCase() === 'url', refs);
    }
  }
  return refs;
}

function recordsOf(catalog) {
  if (Array.isArray(catalog.cards)) return catalog.cards;
  if (Array.isArray(catalog.items)) return catalog.items;
  return [];
}

function identityOf(record, index) {
  if (typeof record.id === 'string' && record.id) return record.id;
  if (typeof record.setId === 'string' && typeof record.number === 'string') return `${record.setId}:${record.number}:${record.name ?? ''}`;
  if (typeof record.number === 'string' && typeof record.character === 'string' && typeof record.sport === 'string') return `${record.number}:${record.character}:${record.sport}`;
  return `record:${index + 1}`;
}

function uniqueSample(values, count) {
  const unique = [...new Set(values)];
  if (unique.length <= count) return unique;
  if (count === 1) return [unique[0]];
  return [...new Set(Array.from({ length: count }, (_, i) => unique[Math.round(i * (unique.length - 1) / (count - 1))]))];
}

async function inspectRemote(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let response = await fetch(url, {
      method: 'HEAD',
      signal: controller.signal,
      headers: { 'User-Agent': 'CollectEverythingArtworkAudit/1.0 (catalog reference validation)' },
    });
    if (response.status === 405 || response.status === 501) {
      response = await fetch(url, {
        method: 'GET',
        signal: controller.signal,
        headers: { Range: 'bytes=0-0', 'User-Agent': 'CollectEverythingArtworkAudit/1.0 (catalog reference validation)' },
      });
    }
    const contentType = response.headers.get('content-type') ?? '';
    const temporary = response.status === 408 || response.status === 425 || response.status === 429 || response.status >= 500;
    return { status: response.status, contentType, valid: response.ok && contentType.toLowerCase().startsWith('image/'), temporary };
  } catch (error) {
    return { status: 'network error', contentType: '', valid: false, temporary: true, error: error instanceof Error ? error.name : 'unknown' };
  } finally {
    clearTimeout(timeout);
  }
}

const files = (await readdir(publicDir)).filter((file) => file.endsWith('-catalog.json')).sort();
let structuralErrors = 0;
console.log(`Artwork reference audit · ${files.length} public catalog snapshots${remoteMode ? ` · remote samples ${sampleCount}/catalog` : ' · static reference checks only'}`);

for (const file of files) {
  const catalog = JSON.parse(await readFile(resolve(publicDir, file), 'utf8'));
  const records = recordsOf(catalog);
  const imageVariants = Array.isArray(catalog.variants) ? catalog.variants : [];
  const imageRecords = [...records, ...imageVariants];
  const sets = Array.isArray(catalog.sets) ? catalog.sets.length : catalog.set ? 1 : 0;
  const ids = new Set();
  const variantIds = new Set();
  const duplicateIds = [];
  const duplicateVariantIds = [];
  const imageUrls = [];
  const hashes = new Map();
  let cardsWithImage = 0;
  let invalidReferences = 0;
  let missingImageRecords = 0;
  for (const [index, record] of records.entries()) {
    const id = identityOf(record, index);
    if (ids.has(id)) duplicateIds.push(id);
    ids.add(id);
  }
  for (const [index, variant] of imageVariants.entries()) {
    const id = identityOf(variant, index);
    if (variantIds.has(id)) duplicateVariantIds.push(id);
    variantIds.add(id);
  }
  for (const record of imageRecords) {
    if (typeof record.sha256 === 'string' && record.sha256) hashes.set(record.sha256, (hashes.get(record.sha256) ?? 0) + 1);
    const refs = [...new Set(collectImageReferences(record).filter((value) => value.trim()))];
    if (refs.length) cardsWithImage++;
    else missingImageRecords++;
    for (const ref of refs) {
      if (/^https:\/\//i.test(ref)) imageUrls.push(ref);
      else if (ref.startsWith('/') || !/^[a-z][a-z\d+.-]*:/i.test(ref)) {
        const local = resolve(publicDir, ref.replace(/^\//, ''));
        if (!local.startsWith(publicDir + sep)) invalidReferences++;
        else {
          try { await access(local); } catch { invalidReferences++; }
        }
      } else invalidReferences++;
    }
  }
  const uniqueUrls = [...new Set(imageUrls)];
  const sharedImageReferences = imageUrls.length - uniqueUrls.length;
  const repeatedHashes = [...hashes.values()].filter((count) => count > 1).length;
  if (duplicateIds.length || duplicateVariantIds.length || invalidReferences) structuralErrors++;
  const label = file.replace(/-catalog\.json$/, '');
  console.log(`${label}: ${records.length} records${imageVariants.length ? ` + ${imageVariants.length} image variants` : ''} · ${sets} groups · artwork references ${cardsWithImage}/${imageRecords.length} · missing ${missingImageRecords} · unique remote URLs ${uniqueUrls.length} · shared URL references ${sharedImageReferences} · repeated verified hashes ${repeatedHashes} · duplicate IDs ${duplicateIds.length + duplicateVariantIds.length} · invalid/local-missing ${invalidReferences}`);
  if (duplicateIds.length) console.log(`  Duplicate identities: ${duplicateIds.slice(0, 5).join(', ')}${duplicateIds.length > 5 ? ', …' : ''}`);
  if (remoteMode && uniqueUrls.length) {
    const sample = uniqueSample(uniqueUrls, sampleCount);
    const results = [];
    for (const url of sample) {
      results.push({ url, ...(await inspectRemote(url)) });
      await new Promise((done) => setTimeout(done, 350));
    }
    const good = results.filter((result) => result.valid).length;
    const temporary = results.filter((result) => result.temporary).length;
    const permanent = results.filter((result) => !result.valid && !result.temporary).length;
    console.log(`  Remote sample: ${good}/${results.length} image responses · ${temporary} temporary/inconclusive · ${permanent} permanent failures`);
    for (const result of results.filter((entry) => !entry.valid)) console.log(`  ${result.status} ${result.contentType || result.error || ''} ${result.url}`);
  }
}

if (structuralErrors) process.exitCode = 1;
