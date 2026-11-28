import { useEffect, useState } from 'react';
import { OUTLOOK } from './outlook';
import { marketsApi } from '../../markets/marketsApi';
import { featureFlags } from '../../../app/config';

// Years in the outlook, newest first. Add a year here and give it an entry in BY_YEAR.
export const YEARS = [2027, 2026];

// The month-by-month scenarios for each year (same shape as OUTLOOK).
const BY_YEAR = { 2027: OUTLOOK, 2026: OUTLOOK };
export const outlookFor = (year) => BY_YEAR[year] || OUTLOOK;

/** 'past' | 'current' | 'upcoming' for one month of one year. */
export function statusOf(year, month, now = new Date()) {
  const y = now.getFullYear(); const m = now.getMonth();
  if (year < y || (year === y && month < m)) return 'past';
  if (year === y && month === m) return 'current';
  return 'upcoming';
}

/** Where the outlook opens: this month of this year, or the newest year if this year is not covered. */
export function defaultFocus(now = new Date()) {
  const year = YEARS.includes(now.getFullYear()) ? now.getFullYear() : YEARS[0];
  return { year, month: year === now.getFullYear() ? now.getMonth() : 0 };
}

/** The month before the given one (rolls back into the last year before January). */
export const prevOf = (year, month) => (month === 0 ? { year: year - 1, month: 11 } : { year, month: month - 1 });

// Lets the Overview card open the full outlook on a chosen month. The screen reads it once when it opens.
let focus = null;
export const setFocus = (f) => { focus = f; };
export const takeFocus = () => { const f = focus; focus = null; return f; };

/*
 * How each month turned out, worked out from real monthly candles (no hand-written results):
 * Gold = XAU/USD, USD = the dollar index (DXY), Oil = WTI, Stocks = the S&P 500 (US500).
 * A month's move is 'up' or 'down' past a threshold, 'volatile' if it ended flat after a wide range,
 * otherwise 'flat'. The verdict compares those moves with the month's scenario.
 * RESULTS[year][month] = [verdict, note, Gold, USD, Oil, Stocks]; filled by loadResults().
 */
export const SAMPLE_RESULTS = false;
export const RESULTS = {};
const SOURCES = [['Gold', 'XAU/USD', 1.0], ['USD', 'DXY', 0.5], ['Oil', 'WTI', 2.5], ['Stocks', 'US500', 1.0]];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function direction(k, thr) {
  const chg = ((k.c - k.o) / k.o) * 100;
  const range = ((k.h - k.l) / k.o) * 100;
  if (Math.abs(chg) >= thr) return [chg > 0 ? 'up' : 'down', chg];
  return [range > thr * 3 ? 'volatile' : 'flat', chg];
}

let loading = null;
let version = 0;
const listeners = new Set();

/** Fetches monthly candles once per session and fills RESULTS for finished months. */
export function loadResults() {
  if (loading || !featureFlags.useBackend) return loading;
  loading = (async () => {
    const byMarket = {};
    await Promise.all(SOURCES.map(async ([name, sym]) => {
      try {
        const r = await marketsApi.candles(sym, '1M');
        if (r?.status === 'ready') byMarket[name] = r.candles.map((k) => ({ t: k.time, o: k.open, h: k.high, l: k.low, c: k.close }));
      } catch { /* that market stays unknown */ }
    }));
    const now = new Date();
    for (const year of YEARS) {
      const scen = outlookFor(year);
      const rows = [];
      for (let m = 0; m < 12; m++) {
        if (statusOf(year, m, now) !== 'past') break;
        const moves = {}; const parts = [];
        for (const [name, , thr] of SOURCES) {
          const k = (byMarket[name] || []).find((x) => { const d = new Date(x.t); return d.getUTCFullYear() === year && d.getUTCMonth() === m; });
          if (!k || !k.o) continue;
          const [dir, chg] = direction(k, thr);
          moves[name] = dir;
          parts.push(`${name} ${chg >= 0 ? '+' : '−'}${Math.abs(chg).toFixed(1)}%`);
        }
        const known = Object.keys(moves);
        if (!known.length) { rows.push(null); continue; }
        const hits = known.filter((n) => ((scen[m].markets.find((x) => x[0] === n) || [])[1] || 'flat') === moves[n]).length;
        const ratio = hits / known.length;
        const verdict = ratio >= 0.75 ? 'played' : ratio >= 0.4 ? 'partly' : 'missed';
        rows.push([verdict, `${MONTH_NAMES[m]} ${year}: ${parts.join(', ')}. ${hits} of ${known.length} market calls matched.`, moves.Gold, moves.USD, moves.Oil, moves.Stocks]);
      }
      RESULTS[year] = rows;
    }
    version++;
    listeners.forEach((fn) => fn(version));
  })().catch(() => { loading = null; });
  return loading;
}

/** Re-renders the caller once real results arrive. */
export function useOutlookResults() {
  const [, setV] = useState(version);
  useEffect(() => { listeners.add(setV); loadResults(); return () => { listeners.delete(setV); }; }, []);
  return version;
}

export const VERDICT = {
  played: { label: 'Played out', tone: 'good' },
  partly: { label: 'Partly', tone: 'mid' },
  missed: { label: 'Missed', tone: 'bad' },
};

/** The result for one past month, or null when none has been added. */
export function resultOf(year, month) {
  const r = RESULTS[year] && RESULTS[year][month];
  if (!r) return null;
  return { verdict: r[0], note: r[1], moves: { Gold: r[2], USD: r[3], Oil: r[4], Stocks: r[5] } };
}

/** { played, partly, missed, total, pct } for a whole year, using the months that have results. */
export function scoreOf(year) {
  const rows = (RESULTS[year] || []).filter(Boolean);
  const s = { played: 0, partly: 0, missed: 0, total: rows.length };
  rows.forEach((r) => { s[r[0]] += 1; });
  s.pct = s.total ? Math.round(((s.played + s.partly * 0.5) / s.total) * 100) : 0;
  return s;
}

export const MARKET_NAMES = ['Gold', 'USD', 'Oil', 'Stocks'];

/**
 * The year as a grid: for every market and month, what was predicted, what happened and whether they matched.
 * Returns null when the year has no results. hit[market] is { right, total }.
 */
export function patternOf(year) {
  const rows = RESULTS[year];
  if (!rows || !rows.filter(Boolean).length) return null;
  const scen = outlookFor(year);
  const cells = {};
  const hit = {};
  MARKET_NAMES.forEach((name) => {
    hit[name] = { right: 0, total: 0 };
    cells[name] = [];
    for (let i = 0; i < 12; i++) {
      const r = resultOf(year, i);
      if (!r) { cells[name].push(null); continue; }
      const predicted = (scen[i].markets.find((x) => x[0] === name) || [])[1] || 'flat';
      if (!r.moves[name]) { cells[name].push(null); continue; }
      const actual = r.moves[name];
      const match = predicted === actual;
      hit[name].total += 1;
      if (match) hit[name].right += 1;
      cells[name].push({ predicted, actual, match });
    }
  });
  const ranked = MARKET_NAMES.filter((n) => hit[n].total).sort((a, b) => hit[b].right / hit[b].total - hit[a].right / hit[a].total);
  const playedMonths = [];
  rows.forEach((r, i) => { if (r && r[0] === 'played') playedMonths.push(i); });
  return { cells, hit, best: ranked[0], worst: ranked[ranked.length - 1], playedMonths };
}