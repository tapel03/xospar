import { useEffect, useState } from 'react';
import { applyQuote, quotesToSave } from '../../../data/assets';
import { marketsApi } from '../marketsApi';
import { priceSocket } from '../../../services/socket/PriceSocket';
import { cache } from '../../../services/cache';
import { useAppState } from '../../../hooks/useAppState';
import { featureFlags } from '../../../app/config';

const CACHE_KEY = 'quotes';

// The last prices are kept on the device. On start they are loaded first, so the list shows saved prices
// (marked "saved price") while the backend is slow, out of credits, or not reachable.
let hydrated = null;
function hydrate() {
  if (!hydrated) {
    hydrated = cache.get(CACHE_KEY).then((list) => {
      let changed = false;
      for (const q of Array.isArray(list) ? list : []) changed = applyQuote(q, { cached: true }) || changed;
      return changed;
    }).catch(() => false);
  }
  return hydrated;
}

let saveTimer = null;
function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const list = quotesToSave();
    if (list.length) cache.set(CACHE_KEY, list);
  }, 4000);
}

/**
 * Live prices for the given symbols. Shows the prices saved on the device at once, takes a snapshot from
 * /v1/quotes (so prices show even for markets that are closed and not streaming), then follows the /ws stream.
 * Quotes are written into the shared asset catalogue (data/assets.js) and a counter re-renders the caller.
 * Assets with no quote yet keep price null and show "—".
 */
export function useLiveAssets(syms, { stream = true } = {}) {
  const [, bump] = useState(0);
  const appState = useAppState();
  const key = syms.join('|');

  useEffect(() => {
    let live = true;
    let raf = null;
    const redraw = () => { if (!raf) raf = setTimeout(() => { raf = null; if (live) bump((n) => n + 1); }, 150); };   // coalesce bursts
    const fresh = (q) => { if (applyQuote(q)) { redraw(); scheduleSave(); } };

    hydrate().then((changed) => { if (changed && live) redraw(); });

    if (!featureFlags.useBackend || appState !== 'active' || syms.length === 0) return () => { live = false; clearTimeout(raf); };

    // Snapshot, in chunks the backend accepts (60 symbols per call).
    (async () => {
      for (let i = 0; i < syms.length; i += 60) {
        try {
          const res = await marketsApi.quotes(syms.slice(i, i + 60));
          let changed = false;
          for (const q of res?.quotes || []) changed = applyQuote(q) || changed;
          if (changed) { redraw(); scheduleSave(); }
        } catch { /* stream may still deliver */ }
      }
    })();

    const off = stream ? priceSocket.subscribe(syms.slice(0, 60), fresh) : () => {};
    return () => { live = false; off(); clearTimeout(raf); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, appState, stream]);
}