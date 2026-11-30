import { addSrgRelease, normalizeSrgReleaseNumber, sortSrgReleaseSets, SRG_PLATFORM_SET_IDS, type Catalog, type SrgPlatformId, type SrgReleaseInput, type VaultData } from './domain';

const SHOP_URL = 'https://superraregames.com';
export const SRG_ALL_PRODUCTS_FEED_URL = `${SHOP_URL}/collections/all/products.json?limit=250`;

export type SrgReleaseState = 'announced' | 'released' | 'unknown';
export type SrgDiscoveredRelease = SrgReleaseInput & {
  productTitle: string;
  productHandle: string;
  productId?: number;
  releaseState: SrgReleaseState;
  verificationStatus: 'verified' | 'review';
  reviewReason?: string;
  sharedReleaseNumber: boolean;
};
export type SrgDiscoveryResult = { checkedAt: string; releases: SrgDiscoveredRelease[]; warnings: string[]; sourceUrls: string[] };
export type SrgDiscoveryPlanItem = { release: SrgDiscoveredRelease; state: 'new' | 'already-present' | 'correction' | 'review'; reason?: string; existingSetId?: string };

const PRODUCT_PAGE_SIZE = 250;
const MAX_PRODUCT_PAGES = 4;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function cleanText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/\s+/g, ' ').trim();
}

function parseDate(body: string): string | undefined {
  const match = body.match(/(?:release\s*date|releasing)\s*:?\s*(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+),?\s+(\d{4})/i);
  if (!match) return undefined;
  const parsed = new Date(`${match[1]} ${match[2]} ${match[3]} 00:00:00 UTC`);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString().slice(0, 10);
}

function titleParts(productTitle: string): { platformId: SrgPlatformId; releaseNumber: string; gameTitle: string } | null {
  const sw2 = productTitle.match(/^SW2\s+TC#(\d{1,3})\s*:\s*(.+?)\s*-\s*Trading Card Pack\s*$/i);
  if (sw2) return { platformId: 'nintendo-switch-2', releaseNumber: sw2[1], gameTitle: sw2[2].trim() };
  const sw = productTitle.match(/^TC#(\d{1,3}(?:\s*\/\s*\d{1,3})?)\s*:\s*(.+?)\s*-\s*Trading Card(?:\s+Booster)? Pack\s*$/i);
  if (sw) return { platformId: 'nintendo-switch', releaseNumber: sw[1].replace(/\s/g, ''), gameTitle: sw[2].trim() };
  return null;
}

type SharedGame = { title: string; releaseNumber: string };
const knownSharedTitles: Record<string, (releaseNumber: string) => SharedGame[]> = {
  'monster camp and monster roadtrip': () => [{ title: 'Monster Camp XXL', releaseNumber: '107' }, { title: 'Monster Roadtrip XXL', releaseNumber: '108' }],
  'monster camp and monster roadtrip xxl': () => [{ title: 'Monster Camp XXL', releaseNumber: '107' }, { title: 'Monster Roadtrip XXL', releaseNumber: '108' }],
  'wargroove 1 + 2': (releaseNumber) => [{ title: 'Wargroove 1', releaseNumber }, { title: 'Wargroove 2', releaseNumber }],
  'happy game/pilgrims': (releaseNumber) => [{ title: 'Happy Game', releaseNumber }, { title: 'Pilgrims', releaseNumber }],
  'dark deity 1 & 2': (releaseNumber) => [{ title: 'Dark Deity', releaseNumber }, { title: 'Dark Deity II', releaseNumber }],
};

function sharedGames(title: string, releaseNumber: string): SharedGame[] | undefined {
  const normalized = title.toLowerCase().replace(/\s+/g, ' ').trim();
  const known = knownSharedTitles[normalized];
  if (known) return known(releaseNumber);
  if (releaseNumber.includes('/') && /\s+and\s+/i.test(title)) {
    const parts = title.split(/\s+and\s+/i).map((part) => part.trim()).filter(Boolean);
    const numbers = releaseNumber.split('/');
    if (parts.length === 2 && numbers.length === 2) return parts.map((part, index) => ({ title: part, releaseNumber: numbers[index] }));
  }
  return undefined;
}

function normalizeTitle(value: string): string { return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
const legacyTitleAliases: Record<string, string[]> = {
  'crowns and pawns': ['crown and pawn'],
  'the darkside detective a fumble in the dark': ['darkside detective a fumble in the dark'],
  'the last hero of nostalgaia': ['last hero of nostalgia'],
  'duck detective the ghost of glamping': ['duck detective', 'duck deterctive the ghost of glamping'],
  'monster camp xxl': ['monster camp'],
  'monster roadtrip xxl': ['monster roadtrip'],
  'dark deity': ['dark deity dark deity ii', 'dark deity 1 2'],
  'dark deity ii': ['dark deity dark deity ii', 'dark deity 1 2'],
};
const knownSingleGameTitles = new Set(['crowns and pawns', 'toree friends collection', 'spirit the mouse']);

function releaseState(body: string, releaseDate: string | undefined, checkedAt: string): SrgReleaseState {
  const date = releaseDate && Date.parse(`${releaseDate}T00:00:00Z`);
  if (typeof date === 'number' && Number.isFinite(date)) return date <= Date.parse(checkedAt) ? 'released' : 'announced';
  if (/\bOUT NOW\b/i.test(body)) return 'released';
  if (/\bRELEASING\b|\bPRE-ORDER\b|\bPREORDER\b/i.test(body)) return 'announced';
  return 'unknown';
}

/** Parses only individual TC product records. Bundles (MTC), game products, and other merchandise are ignored. */
export function parseSrgShopifyProducts(values: unknown[], checkedAt = new Date().toISOString()): SrgDiscoveryResult {
  const warnings: string[] = [];
  const releases: SrgDiscoveredRelease[] = [];
  const products = values.map(asRecord).filter((product): product is Record<string, unknown> => !!product);
  for (const product of products) {
    const productTitle = cleanText(product.title);
    const parts = titleParts(productTitle);
    if (!parts) continue;
    const handle = typeof product.handle === 'string' ? product.handle : '';
    if (!/^[a-z0-9-]+$/i.test(handle)) {
      warnings.push(`Could not verify the product link for ${productTitle}.`);
      continue;
    }
    const sourceUrl = `${SHOP_URL}/products/${handle}`;
    const type = cleanText(product.product_type);
    const body = cleanText(product.body_html);
    const releaseDate = parseDate(body);
    let verificationStatus: 'verified' | 'review' = type && !/trading\s*cards?/i.test(type) ? 'review' : 'verified';
    let reviewReason = verificationStatus === 'review' ? `The official product type is “${type}”, not Trading Cards.` : undefined;
    const shared = sharedGames(parts.gameTitle, parts.releaseNumber);
    const knownSingleGameTitle = knownSingleGameTitles.has(normalizeTitle(parts.gameTitle));
    const looksLikeMultipleGames = !knownSingleGameTitle && /\s*\/\s*|\s+\+\s+|\s*&\s*|\s+and\s+/i.test(parts.gameTitle);
    if ((parts.releaseNumber.includes('/') || looksLikeMultipleGames) && !shared) {
      verificationStatus = 'review';
      reviewReason = `The official title “${productTitle}” appears to combine multiple games, but the catalog has no verified per-game mapping. Review it before adding any sets.`;
      warnings.push(`Unmapped double-game listing “${productTitle}” needs review. No sets were created from it.`);
    }
    const games = shared ?? [{ title: parts.gameTitle, releaseNumber: parts.releaseNumber }];
    for (const game of games) {
      const release: SrgDiscoveredRelease = {
        platformId: parts.platformId, releaseNumber: normalizeSrgReleaseNumber(game.releaseNumber) ?? game.releaseNumber,
        gameTitle: game.title, sourceUrl, ...(releaseDate ? { releaseDate } : {}), sourceVerification: 'official', tracked: true,
        productTitle, productHandle: handle, ...(typeof product.id === 'number' ? { productId: product.id } : {}),
        releaseState: releaseState(body, releaseDate, checkedAt), verificationStatus,
        ...(reviewReason ? { reviewReason } : {}), sharedReleaseNumber: games.length > 1,
      };
      releases.push(release);
    }
  }
  const unique = new Map<string, SrgDiscoveredRelease>();
  for (const release of releases) {
    const key = `${release.platformId}:${release.releaseNumber}:${release.gameTitle.toLowerCase()}`;
    const prior = unique.get(key);
    if (!prior) unique.set(key, release);
    else if (prior.sourceUrl !== release.sourceUrl) {
      const reason = `Multiple official product pages list the same platform, release number, and game title: ${prior.sourceUrl} · ${release.sourceUrl}`;
      prior.verificationStatus = 'review';
      prior.reviewReason = reason;
      warnings.push(`Conflicting duplicate listing for #${release.releaseNumber} ${release.gameTitle}; review the product pages before adding it.`);
    } else if (!prior.releaseDate && release.releaseDate) unique.set(key, { ...prior, releaseDate: release.releaseDate });
  }
  return {
    checkedAt,
    releases: [...unique.values()].sort((a, b) => a.platformId.localeCompare(b.platformId)
      || (Number(a.releaseNumber.split('/')[0]) || 0) - (Number(b.releaseNumber.split('/')[0]) || 0)),
    warnings,
    sourceUrls: [SRG_ALL_PRODUCTS_FEED_URL],
  };
}

/** Fetch the public official Shopify product feed from the browser. The feed
 * allows cross-origin reads, avoiding intermittent Cloudflare Worker egress
 * rate limits. No account cookies or collection data are sent. */
export async function fetchSrgOfficialCatalog(fetcher: typeof fetch = fetch, checkedAt = new Date().toISOString()): Promise<SrgDiscoveryResult> {
  const products: unknown[] = [];
  let page = 1;
  while (page <= MAX_PRODUCT_PAGES) {
    const url = new URL(SRG_ALL_PRODUCTS_FEED_URL);
    if (page > 1) url.searchParams.set('page', String(page));
    const response = await fetchSrgPage(fetcher, url);
    if (!response.ok) throw new Error(`The official catalog returned HTTP ${response.status}. Your collection was not changed.`);
    const result = await response.json().catch(() => null) as { products?: unknown } | null;
    if (!result || !Array.isArray(result.products)) throw new Error('The official catalog returned an unrecognized response. Your collection was not changed.');
    products.push(...result.products);
    if (result.products.length < PRODUCT_PAGE_SIZE) return parseSrgShopifyProducts(products, checkedAt);
    page++;
  }
  throw new Error('The official catalog contains more pages than the safe check limit. Your collection was not changed.');
}

async function fetchSrgPage(fetcher: typeof fetch, url: URL): Promise<Response> {
  for (let attempt = 0; attempt < 3; attempt++) {
    let response: Response;
    try {
      response = await fetcher(url, { mode: 'cors', credentials: 'omit', cache: 'no-store', headers: { Accept: 'application/json' } });
    } catch {
      if (attempt === 2) throw new Error('The official catalog could not be reached after retrying. Your collection was not changed.');
      await waitForSrgRetry(250 * 2 ** attempt);
      continue;
    }
    if (response.ok) return response;
    const retryable = response.status === 429 || response.status >= 500;
    if (!retryable || attempt === 2) return response;
    await waitForSrgRetry(srgRetryDelay(response.headers.get('Retry-After'), attempt));
  }
  throw new Error('The official catalog could not be reached after retrying. Your collection was not changed.');
}

function srgRetryDelay(retryAfter: string | null, attempt: number): number {
  if (retryAfter) {
    const seconds = Number(retryAfter);
    const requested = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(retryAfter) - Date.now();
    if (Number.isFinite(requested)) return Math.max(0, Math.min(5000, requested));
  }
  return Math.min(1500, 250 * 2 ** attempt);
}

function waitForSrgRetry(milliseconds: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
}

export function planSrgDiscovery(vault: Pick<VaultData, 'catalog'>, discovery: SrgDiscoveryResult): SrgDiscoveryPlanItem[] {
  const releaseSets = vault.catalog.sets.filter((set) => set.seriesId === 'series:srg-switch' && set.setKind === 'release');
  return discovery.releases.map((release) => {
    if (release.verificationStatus !== 'verified') return { release, state: 'review', reason: release.reviewReason ?? 'The official product needs review.' };
    const title = normalizeTitle(release.gameTitle);
    const aliases = legacyTitleAliases[title] ?? [];
    const titleMatches = releaseSets.filter((set) => set.platformId === release.platformId
      && [title, ...aliases].includes(normalizeTitle(set.name)));
    if (release.sharedReleaseNumber && titleMatches.some((set) => /dark deity.*dark deity/i.test(set.name))) {
      return { release, state: 'review', existingSetId: titleMatches[0].id, reason: 'The existing release combines two games in one six-card record. Review its card identity and ownership before splitting it.' };
    }
    const existing = titleMatches.find((set) => !set.releaseNumber || normalizeSrgReleaseNumber(set.releaseNumber) === normalizeSrgReleaseNumber(release.releaseNumber));
    if (existing) {
      if (!existing.releaseNumber || !existing.sourceUrl || existing.sourceVerification !== 'official' || existing.name !== release.gameTitle || (release.releaseDate && existing.releaseDate !== release.releaseDate)) {
        return { release, state: 'correction', existingSetId: existing.id, reason: 'The existing game set can be enriched with the official release number, title, date, and source link.' };
      }
      return { release, state: 'already-present', existingSetId: existing.id };
    }
    if (titleMatches.length) return { release, state: 'review', reason: 'This game title is already cataloged with a different official release number.' };
    return { release, state: 'new' };
  });
}

/** Flags possible numbering gaps for review only; a gap never generates a release or card. */
export function srgCatalogGapWarnings(catalog: Catalog, discovered: SrgDiscoveredRelease[] = []): string[] {
  const warnings: string[] = [];
  const sets = catalog.sets.filter((set) => set.seriesId === 'series:srg-switch' && set.setKind === 'release' && !set.archived);
  const addReleaseNumber = (numbers: Set<number>, value: string | undefined) => {
    const normalized = normalizeSrgReleaseNumber(value);
    for (const part of normalized?.split('/') ?? []) if (Number.isInteger(Number(part))) numbers.add(Number(part));
  };
  for (const [platformId, label] of [['nintendo-switch', 'Nintendo Switch'], ['nintendo-switch-2', 'Nintendo Switch 2']] as const) {
    const numbers = new Set<number>();
    for (const set of sets) if (set.platformId === platformId) addReleaseNumber(numbers, set.releaseNumber);
    for (const release of discovered) if (release.platformId === platformId && release.verificationStatus === 'verified') addReleaseNumber(numbers, release.releaseNumber);
    const sorted = [...numbers].sort((a, b) => a - b);
    if (sorted.length < 2) continue;
    const gaps: number[] = [];
    for (let number = sorted[0] + 1; number < sorted.at(-1)!; number++) if (!numbers.has(number)) gaps.push(number);
    if (!gaps.length) continue;
    const ranges: string[] = [];
    for (let index = 0; index < gaps.length;) {
      const start = gaps[index];
      let end = start;
      while (gaps[index + 1] === end + 1) { index++; end = gaps[index]; }
      ranges.push(start === end ? `#${String(start).padStart(3, '0')}` : `#${String(start).padStart(3, '0')}–#${String(end).padStart(3, '0')}`);
      index++;
    }
    warnings.push(`${label} has possible release-number gaps to review: ${ranges.join(', ')}. No releases were inferred or added.`);
  }
  return warnings;
}

export function addVerifiedSrgDiscoveryItem(catalog: Catalog, release: SrgDiscoveredRelease, existingSetId?: string) {
  if (release.verificationStatus !== 'verified') return { catalog, conflict: release.reviewReason ?? 'This release needs review before it can be added.' };
  const result = addSrgRelease(catalog, { ...release, ...(existingSetId ? { existingSetId } : {}) });
  return { catalog: result.catalog, set: result.set, cardsAdded: result.cardsAdded, addedSet: result.addedSet, conflict: result.conflict };
}

export function platformReleaseSets(catalog: Catalog, platformId: SrgPlatformId) {
  const parentSetId = SRG_PLATFORM_SET_IDS[platformId];
  return sortSrgReleaseSets(catalog.sets.filter((set) => set.parentSetId === parentSetId && set.setKind === 'release'));
}

export function validateSrgDiscoveryResult(value: unknown): value is SrgDiscoveryResult {
  const result = asRecord(value);
  if (!result || typeof result.checkedAt !== 'string' || Number.isNaN(Date.parse(result.checkedAt)) || !Array.isArray(result.releases) || !Array.isArray(result.warnings) || !Array.isArray(result.sourceUrls)) return false;
  const safeUrl = (value: unknown) => {
    if (typeof value !== 'string') return false;
    try { const url = new URL(value); return url.protocol === 'https:' && url.hostname === 'superraregames.com'; }
    catch { return false; }
  };
  const validDate = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  return result.releases.every((value) => {
    const release = asRecord(value);
    const releaseNumber = typeof release?.releaseNumber === 'string' ? normalizeSrgReleaseNumber(release.releaseNumber) : undefined;
    const handle = typeof release?.productHandle === 'string' ? release.productHandle : '';
    const sourceUrl = typeof release?.sourceUrl === 'string' ? release.sourceUrl : '';
    return !!release && (release.platformId === 'nintendo-switch' || release.platformId === 'nintendo-switch-2')
      && !!releaseNumber && releaseNumber === release.releaseNumber && typeof release.gameTitle === 'string' && !!release.gameTitle.trim()
      && safeUrl(sourceUrl) && sourceUrl === `${SHOP_URL}/products/${handle}` && /^[a-z0-9-]+$/i.test(handle)
      && typeof release.productTitle === 'string' && !!release.productTitle.trim()
      && (release.releaseState === 'announced' || release.releaseState === 'released' || release.releaseState === 'unknown')
      && (release.verificationStatus === 'verified' || release.verificationStatus === 'review')
      && typeof release.sharedReleaseNumber === 'boolean'
      && (release.releaseDate === undefined || (typeof release.releaseDate === 'string' && validDate(release.releaseDate)))
      && (release.productId === undefined || (typeof release.productId === 'number' && Number.isSafeInteger(release.productId)))
      && (release.reviewReason === undefined || typeof release.reviewReason === 'string');
  }) && result.warnings.every((warning) => typeof warning === 'string')
    && result.sourceUrls.length === 1 && result.sourceUrls.includes(SRG_ALL_PRODUCTS_FEED_URL)
    && result.sourceUrls.every((url) => safeUrl(url));
}
