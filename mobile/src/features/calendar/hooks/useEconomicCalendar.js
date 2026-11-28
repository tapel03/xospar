import { useEffect, useState } from 'react';
import { userApi } from '../../../services/userApi';
import { featureFlags } from '../../../app/config';
import { useAppState } from '../../../hooks/useAppState';
import { cache } from '../../../services/cache';

const REFRESH_MS = 30 * 60000;
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (n) => String(n).padStart(2, '0');
const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** Puts the server's timestamp into this device's time zone: time, day label and days from today. */
export function localizeEvent(e, now = new Date()) {
  const d = new Date(e.ts);
  const offset = Math.round((midnight(d) - midnight(now)) / 86400000);
  const day = offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : offset === -1 ? 'Yesterday' : DOW[d.getDay()];
  const allDay = d.getHours() === 0 && d.getMinutes() === 0;
  const mins = Math.round((e.ts - now.getTime()) / 60000);
  const soon = mins > 0 && mins < 180 ? `in ${mins >= 60 ? `${Math.floor(mins / 60)}h ` : ''}${mins % 60}m` : null;
  return { ...e, time: allDay ? 'All day' : `${pad(d.getHours())}:${pad(d.getMinutes())}`, day, offset, note: [soon, e.note].filter(Boolean).join(' · ') || null };
}

/*
 * One shared copy of this week's calendar for the whole app (many screens read it), from the backend
 * (Forex Factory feed). The last answer is saved on the device so the calendar still shows with no
 * internet. With no saved copy and no backend the list is empty and screens show an empty state.
 */
let state = { raw: [], source: 'none', stale: false, fresh: false, loading: featureFlags.useBackend };
const subs = new Set();
let started = false;
let timer = null;
let inflight = null;
const emit = (patch) => { state = { ...state, ...patch }; subs.forEach((fn) => fn(state)); };

function load() {
  if (!featureFlags.useBackend) return Promise.resolve();
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const res = await userApi.calendar();
      if (res?.items?.length) {
        emit({ raw: res.items, source: 'live', stale: Boolean(res.stale), fresh: true, loading: false });
        cache.set('calendar', res.items);
        return;
      }
      emit({ loading: false });
    } catch { emit({ loading: false }); }
  })().finally(() => { inflight = null; });
  return inflight;
}

function start() {
  if (started || !featureFlags.useBackend) return;
  started = true;
  cache.get('calendar').then((saved) => {
    if (Array.isArray(saved) && saved.length && !state.fresh) emit({ raw: saved, source: 'live', stale: true, loading: false });
  });
  load();
}

export function useEconomicCalendar() {
  const [s, setS] = useState(state);
  const appState = useAppState();

  useEffect(() => { subs.add(setS); start(); setS(state); return () => { subs.delete(setS); }; }, []);
  useEffect(() => {
    if (!featureFlags.useBackend || appState !== 'active') return undefined;
    if (!timer) timer = setInterval(load, REFRESH_MS);
    if (state.fresh) load();   // coming back to the app: refresh
    return () => { if (subs.size <= 1) { clearInterval(timer); timer = null; } };
  }, [appState]);

  // Re-localised on every render so "in 25m" and Today/Tomorrow stay right.
  const now = new Date();
  const events = s.raw.map((e) => localizeEvent(e, now));
  const upcoming = events.filter((e) => e.ts >= now.getTime() - 30 * 60000).slice(0, 12);
  return { events, source: s.source, stale: s.stale, fresh: s.fresh, loading: s.loading, upcoming, refresh: load };
}
