import { useEffect, useState } from 'react';
import { fetchPrivateArtwork, type PrivateArtwork } from './personalCatalogArtwork';

export function usePersonalCatalogArtwork(login: string, relevantCollection: boolean): PrivateArtwork | null {
  const [loaded, setLoaded] = useState<{ login: string; data: PrivateArtwork } | null>(null);
  useEffect(() => {
    if (!login) {
      if (loaded) setLoaded(null);
      return;
    }
    if (!relevantCollection || loaded?.login === login) return;
    let active = true;
    let controller: AbortController | undefined;
    let retry: number | undefined;
    let failures = 0;
    const request = () => {
      if (controller) return;
      const attempt = new AbortController();
      controller = attempt;
      const timeout = window.setTimeout(() => attempt.abort(), 12_000);
      void fetchPrivateArtwork(attempt.signal).then((data) => {
        if (active) setLoaded({ login, data });
      }).catch(() => {
        if (active && failures++ < 2) {
          window.clearTimeout(retry);
          retry = window.setTimeout(request, failures * 4_000);
        }
      }).finally(() => { window.clearTimeout(timeout); controller = undefined; });
    };
    const resumeWhenVisible = () => { if (!document.hidden) request(); };
    request();
    window.addEventListener('online', request);
    document.addEventListener('visibilitychange', resumeWhenVisible);
    return () => {
      active = false;
      controller?.abort();
      window.clearTimeout(retry);
      window.removeEventListener('online', request);
      document.removeEventListener('visibilitychange', resumeWhenVisible);
    };
  }, [login, relevantCollection, loaded]);

  return login && login === loaded?.login ? loaded.data : null;
}
