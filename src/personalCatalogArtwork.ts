import { parsePersonalSkylandersPhotoPack, photoPackMaxBytes } from './personalSkylandersPhotos';

export const privateArtworkRoute = '/api/personal-catalog-artwork';
export const privateArtworkPath = 'catalog-artwork/personal-photo-references.v1.json';
export type PrivateArtwork = { superchargers: Map<string, string>; unionArena: Map<string, string> };

export function parsePrivateArtwork(raw: string): PrivateArtwork {
  const superchargers = parsePersonalSkylandersPhotoPack(raw);
  const { unionArena = [] } = JSON.parse(raw) as { unionArena?: unknown };
  if (!Array.isArray(unionArena) || unionArena.length > 100) throw new Error('Invalid card artwork entries.');
  const cards = new Map<string, string>();
  for (const entry of unionArena) {
    if (!entry || typeof entry.id !== 'string' || typeof entry.url !== 'string') throw new Error('Invalid card artwork entry.');
    const id = /^set:union-arena-na:\d{6}:([A-Z0-9]+)\/([A-Z0-9-]+)$/.exec(entry.id);
    const url = new URL(entry.url);
    if (!id || cards.has(entry.id) || url.origin !== 'https://cdn.exburst.dev' || url.username || url.password || url.hash
      || url.pathname !== `/cards/unionarena-na/${id[1]}_${id[2]}.png` || !/^\?v=[a-f0-9]{16}$/.test(url.search)) {
      throw new Error('Unsupported or duplicate card artwork reference.');
    }
    cards.set(entry.id, url.href);
  }
  return { superchargers, unionArena: cards };
}

export async function fetchPrivateArtwork(signal: AbortSignal): Promise<PrivateArtwork | null> {
  const response = await fetch(privateArtworkRoute, { credentials: 'same-origin', cache: 'no-store', signal, headers: { Accept: 'application/json' } });
  if (response.status === 404) return null;
  if (!response.ok || !response.headers.get('Content-Type')?.startsWith('application/json')) throw new Error('Could not load personal artwork.');
  if (Number(response.headers.get('Content-Length')) > photoPackMaxBytes) throw new Error('Personal artwork is too large.');
  return parsePrivateArtwork(await response.text());
}
