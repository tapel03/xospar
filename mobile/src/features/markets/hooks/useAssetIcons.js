// Icons for the markets list. Records come from the backend (GET /v1/icons) and are also kept on the device
// (services/cache), so a slow or unreachable backend never leaves the list without its icons. The image files
// themselves are cached by the phone's own image cache after the first load.
import { useEffect, useState } from 'react';
import { API_BASE_URL } from '../../../app/config';
import { cache } from '../../../services/cache';

const CACHE_KEY = 'icons';
const BATCH = 20;            // the backend takes 20 symbols per call

const store = new Map();     // sym -> icon record, for the life of the app
const asked = new Set();     // symbols already requested this session
const queue = new Set();     // symbols waiting for the next request
const listeners = new Set();
let hydrated = null;
let flushTimer = null;
let saveTimer = null;
let version = 0;

const notify = () => { version += 1; listeners.forEach((fn) => fn(version)); };

function hydrate() {
  if (!hydrated) {
    hydrated = cache.get(CACHE_KEY).then((saved) => {
      let changed = false;
      for (const r of Object.values(saved || {})) {
        if (r && r.symbol && !store.has(r.symbol)) { store.set(r.symbol, r); changed = true; }
      }
      if (changed) notify();
    }).catch(() => {});
  }
  return hydrated;
}

function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => cache.set(CACHE_KEY, Object.fromEntries(store)), 1500);
}

async function flush() {
  flushTimer = null;
  const wanted = [...queue];
  queue.clear();
  for (let i = 0; i < wanted.length; i += BATCH) {
    const chunk = wanted.slice(i, i + BATCH);
    try {
      const res = await fetch(`${API_BASE_URL}/v1/icons?syms=${encodeURIComponent(chunk.join(','))}`);
      if (!res.ok) { chunk.forEach((s) => asked.delete(s)); continue; }
      const data = await res.json();
      let changed = false;
      for (const r of data.items || []) {
        const old = store.get(r.symbol);
        if (r.fallback && old && !old.fallback) continue;   // a local-only answer never replaces a saved real logo
        store.set(r.symbol, r);
        changed = true;
      }
      if (changed) { notify(); save(); }
    } catch { chunk.forEach((s) => asked.delete(s)); }       // backend unreachable: ask again next time
  }
}

function want(sym) {
  const have = store.get(sym);
  if (asked.has(sym) || (have && !have.fallback)) return;
  asked.add(sym);
  queue.add(sym);
  if (!flushTimer) flushTimer = setTimeout(flush, 60);       // one request for all the rows that mounted together
}

function useStoreVersion() {
  const [, set] = useState(0);
  useEffect(() => { listeners.add(set); return () => { listeners.delete(set); }; }, []);
}

/** The icon record for one symbol: the saved one at once, the fresh one when the backend answers. Null = draw locally. */
export function useAssetIcon(sym) {
  useStoreVersion();
  useEffect(() => {
    let on = true;
    hydrate().then(() => { if (on && sym) want(sym); });
    return () => { on = false; };
  }, [sym]);
  return store.get(sym) || null;
}

/** Same thing for a list. `baseUrl` is kept for older callers; the app's own backend address is used. */
export function useAssetIcons(_baseUrl, syms) {
  useStoreVersion();
  const key = (syms || []).join('|');
  useEffect(() => {
    let on = true;
    hydrate().then(() => { if (on) (syms || []).forEach(want); });
    return () => { on = false; };
  }, [key]);
  return Object.fromEntries((syms || []).map((s) => [s, store.get(s) || null]));
}