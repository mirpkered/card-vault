// Local display preferences only: never part of a vault backup or sync payload.
const storageKey = 'ce-personal-superchargers-photos-v1';
export const photoPackMaxBytes = 32_000;
export const photoKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '');

export function parsePersonalSkylandersPhotoPack(raw: string): Map<string, string> {
  if (raw.length > photoPackMaxBytes) throw new Error('This photo pack is too large.');
  const payload: unknown = JSON.parse(raw);
  if (!payload || typeof payload !== 'object') throw new Error('This is not a SuperChargers photo pack.');
  const { format, images } = payload as {format?: unknown; images?: unknown};
  if (format !== 'ce-private-superchargers-photos-v1' || !Array.isArray(images) || !images.length || images.length > 100) {
    throw new Error('This is not a SuperChargers photo pack.');
  }
  const result = new Map<string, string>();
  for (const entry of images) {
    if (!entry || typeof entry.name !== 'string' || entry.name.length > 120 || typeof entry.url !== 'string' || entry.url.length > 480) {
      throw new Error('The photo pack contains an invalid item.');
    }
    const key = photoKey(entry.name);
    const url = new URL(entry.url);
    const sourceAllowed = url.hostname === 'skylanderscharacterlist.com' && /^\/wp-content\/uploads\/\d{4}\/\d{2}\//.test(url.pathname)
      || url.hostname === 'www.nintendo.com' && url.pathname.startsWith('/eu/media/images/05_packshots/amiibo_1/');
    if (!key || result.has(key) || !sourceAllowed || url.protocol !== 'https:' || url.port || url.username || url.password
      || url.search || url.hash || !/\.(png|jpe?g|webp)$/i.test(url.pathname)) {
      throw new Error('The photo pack contains an unsupported or duplicate image reference.');
    }
    result.set(key, url.href);
  }
  return result;
}

export function loadPersonalSkylandersPhotos(): Map<string, string> {
  try {
    const raw = localStorage.getItem(storageKey);
    return raw ? parsePersonalSkylandersPhotoPack(raw) : new Map();
  } catch { return new Map(); }
}
export function savePersonalSkylandersPhotos(raw: string): Map<string, string> {
  const photos = parsePersonalSkylandersPhotoPack(raw);
  localStorage.setItem(storageKey, raw);
  return photos;
}
export function clearPersonalSkylandersPhotos(): void { localStorage.removeItem(storageKey); }
