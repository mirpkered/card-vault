export const NUMBERED_OPUS_SET_NAMES = [
  'Opus I', 'Opus II', 'Opus III', 'Opus IV', 'Opus V', 'Opus VI', 'Opus VII',
  'Opus VIII', 'Opus IX', 'Opus X', 'Opus XI', 'Opus XII', 'Opus XIII', 'Opus XIV',
  'Crystal Dominion', 'Emissaries of Light', "Rebellion's Call", 'Resurgence of Power',
  'From Nightmares', 'Dawn of Heroes', 'Beyond Destiny', 'Hidden Hope', 'Hidden Trials',
  'Hidden Legends', 'Tears of the Planet', 'Gunslinger in the Abyss', 'Journey of Discovery',
  'Dreamlike Oceans', 'Blissful Eternity', 'Memories of Life',
];

export function numberedOpusSetForStarterNumber(number, setNames = NUMBERED_OPUS_SET_NAMES) {
  const match = /^(\d{1,2})-\d{3}S$/.exec(number);
  if (!match) return null;
  return setNames[Number(match[1]) - 1] ?? null;
}

export function decodeEntities(value) {
  return value.replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'").replace(/&#x27;/gi, "'").replace(/&#8217;/gi, '’')
    .replace(/&#8211;/gi, '–').replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)));
}

function plainText(value) {
  return decodeEntities(value.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function nearbyBlock(html, index) {
  const candidates = [...html.matchAll(/<(li|p|td)\b[^>]*>/gi)].filter((match) => match.index <= index);
  const opening = candidates.at(-1);
  if (!opening || index - opening.index > 900) return html.slice(Math.max(0, index - 160), index + 200);
  const closingTag = `</${opening[1]}>`;
  const closeIndex = html.toLowerCase().indexOf(closingTag, index);
  return html.slice(opening.index, closeIndex < 0 ? Math.min(html.length, index + 240) : closeIndex);
}

function englishNameFromBlock(block, number) {
  const codeIndex = block.indexOf(number);
  if (codeIndex < 0) return '';
  const after = plainText(block.slice(codeIndex + number.length)).replace(/^[\s\]】〗):：-]+/, '');
  const slashName = after.match(/^\/\s*([A-Za-z][^\r\n(×*]{0,75})/);
  if (slashName) return slashName[1].trim().replace(/[\s,;:]+$/, '');

  const before = plainText(block.slice(0, codeIndex)).replace(/[\s[【〖(]+$/, '').trim();
  const tail = before.split(/[.!?;:\n]/).at(-1)?.trim() ?? '';
  const nameMatch = tail.match(/(?:\b(?:the|a|an|around|centered around|of|for)\s+)?([A-Z][A-Za-z0-9’'&.-]*(?:\s+(?:[A-Z][A-Za-z0-9’'&.-]*|of|the|and|[IVXLCDM]+)){0,5})$/);
  if (!nameMatch) return '';
  return nameMatch[1].replace(/^(?:the|a|an)\s+/i, '').trim();
}

function codeFromCardImage(url) {
  try {
    const fileName = new URL(url).pathname.split('/').at(-1) ?? '';
    return fileName.match(/(\d{1,2}-\d{3}S)(?=[._-]|$)/i)?.[1].toUpperCase() ?? null;
  } catch { return null; }
}

export function parseOfficialStarterPage(html, sourceUrl) {
  const imageUrlsByNumber = new Map();
  for (const match of html.matchAll(/(?:src|href)=["']([^"']+\.(?:jpg|jpeg|png))(?:\?[^"']*)?["']/gi)) {
    let url;
    try { url = new URL(match[1], sourceUrl).toString(); } catch { continue; }
    const parsedUrl = new URL(url);
    if ((parsedUrl.hostname !== 'fftcg.cdn.sewest.net' && parsedUrl.hostname !== 'www.square-enix-shop.com')
      || /\/(?:thumb|thumbnail)\//i.test(parsedUrl.pathname)) continue;
    const number = codeFromCardImage(url);
    if (!number) continue;
    imageUrlsByNumber.set(number, [...new Set([...(imageUrlsByNumber.get(number) ?? []), url])]);
  }

  const entries = new Map();
  for (const match of html.matchAll(/\b(\d{1,2}-\d{3}S)\b/g)) {
    const number = match[1].toUpperCase();
    const images = imageUrlsByNumber.get(number) ?? [];
    if (!images.length) continue;
    const name = englishNameFromBlock(nearbyBlock(html, match.index), number);
    const current = entries.get(number);
    entries.set(number, {
      number,
      name: current?.name || name,
      imageUrls: [...new Set([...(current?.imageUrls ?? []), ...images])],
      sourceUrls: [...new Set([...(current?.sourceUrls ?? []), sourceUrl])],
    });
  }
  return [...entries.values()];
}
