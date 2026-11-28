import { useCallback, useEffect, useState } from 'react';
import { newsApi } from '../newsApi';
import { featureFlags } from '../../../app/config';
import { useAppState } from '../../../hooks/useAppState';
import { cache } from '../../../services/cache';

const REFRESH_MS = 120000;

/**
 * Live market news from the backend (GDELT, scored and deduped server side).
 * The last answer is saved on the device, so the stories are still there with no internet.
 * `loading` is true only until the first answer, a saved copy, or a failure; the screen shows a skeleton meanwhile
 * and an empty state if nothing could be loaded.
 */
export function useMarketNews() {
  const [state, setState] = useState({ news: [], source: 'none', stale: false, fresh: false, loading: featureFlags.useBackend, error: null });
  const appState = useAppState();

  // Saved copy first, so something real shows right away.
  useEffect(() => {
    if (!featureFlags.useBackend) return undefined;
    let live = true;
    cache.get('news').then((saved) => {
      if (live && Array.isArray(saved) && saved.length) {
        setState((s) => (s.fresh ? s : { news: saved, source: 'live', stale: true, fresh: false, loading: false }));
      }
    });
    return () => { live = false; };
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await newsApi.list();
      if (res?.items?.length) {
        setState({ news: res.items, source: 'live', stale: Boolean(res.stale), fresh: true, loading: false });
        cache.set('news', res.items);
        return;
      }
      setState((s) => ({ ...s, loading: false, error: null }));
      return;
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: err?.message || 'Could not load news' }));
    }
  }, []);

  useEffect(() => {
    if (!featureFlags.useBackend || appState !== 'active') return undefined;
    load();
    const t = setInterval(load, REFRESH_MS);
    return () => clearInterval(t);
  }, [load, appState]);

  return { ...state, refresh: load };
}