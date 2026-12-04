import { useEffect, useState } from 'react';
import { featureFlags } from '../../../app/config';
import { corrSyms, appSymOf } from '../data/correlation';
import { marketsApi } from '../marketsApi';

// Backup for when the server's /v1/correlation has no answer: the matrix is worked out on the phone
// from the same candles the charts use. Hourly for 1D and 7D, daily for 30D and 90D, weekly for 1Y.
const SETUP = {
  '1D': { range: '1H', bars: 24 },
  '7D': { range: '1H', bars: 168 },
  '30D': { range: '1D', bars: 30 },
  '90D': { range: '1D', bars: 90 },
  '1Y': { range: '1W', bars: 52 },
};
const MIN_SHARED = 8;     // fewer shared returns than this is not worth a number
const PARALLEL = 4;

const raw = new Map();    // `${sym}|${range}` -> candles, so a second period or a reopen is instant
const store = {};         // period -> finished result, kept while the app is open

/** Log returns keyed by candle time, for the last `bars` candles. */
function returnsOf(candles, bars) {
  const list = (candles || []).slice(-(bars + 1));
  const out = new Map();
  for (let k = 1; k < list.length; k += 1) {
    const a = list[k - 1].c; const b = list[k].c;
    if (a > 0 && b > 0) out.set(list[k].time, Math.log(b / a));
  }
  return out;
}

function pearson(x, y) {
  let n = 0; let sx = 0; let sy = 0;
  const xs = []; const ys = [];
  x.forEach((v, t) => { if (y.has(t)) { xs.push(v); ys.push(y.get(t)); sx += v; sy += y.get(t); n += 1; } });
  if (n < MIN_SHARED) return null;
  const mx = sx / n; const my = sy / n;
  let sxy = 0; let sxx = 0; let syy = 0;
  for (let k = 0; k < n; k += 1) { const dx = xs[k] - mx; const dy = ys[k] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null;
}


/** One market's candles. Retries once on a failure. Returns { list } or { why }. */
async function fetchCandles(sym, range) {
  const key = `${sym}|${range}`;
  if (raw.has(key)) return { list: raw.get(key) };
  let why = '';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await marketsApi.candles(sym, range, { timeoutMs: 9000 });
      if (res && res.status === 'ready' && Array.isArray(res.candles) && res.candles.length) {
        const list = res.candles.map((k) => ({ time: k.time, c: k.close }));
        raw.set(key, list);
        return { list };
      }
      why = `${sym}: ${(res && res.status) || 'no data'}`;
      break;                                    // the server answered "no data": a retry will not help
    } catch (e) {
      why = `${sym}: ${(e && e.message) || 'request failed'}`;
      await new Promise((r) => setTimeout(r, 700));
    }
  }
  return { why };
}

export function matrixFrom(series) {
  const available = corrSyms.map((s) => series[s] && series[s].size >= MIN_SHARED);
  const matrix = corrSyms.map((a, r) => corrSyms.map((b, k) => {
    if (r === k) return 1;
    if (!available[r] || !available[k]) return null;
    return pearson(series[a], series[b]);
  }));
  return { status: 'ready', symbols: corrSyms, matrix, available, local: true };
}

export function useLocalCorrelation(period, enabled) {
  const [state, setState] = useState(() => store[period] || { status: 'building', progress: 0 });

  useEffect(() => {
    if (!enabled || !featureFlags.useBackend) return undefined;
    if (store[period]) { setState(store[period]); return undefined; }
    let live = true;
    const { range, bars } = SETUP[period] || SETUP['30D'];
    const series = {};
    let done = 0; let next = 0; let loaded = 0; let lastError = '';
    setState({ status: 'building', progress: 0, loaded: 0, total: corrSyms.length, lastError: '' });
    const worker = async () => {
      while (live && next < corrSyms.length) {
        const sym = corrSyms[next]; next += 1;
        const r = await fetchCandles(appSymOf(sym), range);
        if (r.list) { series[sym] = returnsOf(r.list, bars); loaded += 1; } else lastError = r.why;
        done += 1;
        // Fill the table in as each market arrives, instead of waiting for all of them.
        if (live) setState({ ...matrixFrom(series), status: 'building', progress: Math.round((done / corrSyms.length) * 100), loaded, total: corrSyms.length, lastError });
      }
    };
    Promise.all(Array.from({ length: PARALLEL }, worker)).then(() => {
      if (!live) return;
      const res = { ...matrixFrom(series), loaded, total: corrSyms.length, lastError };
      if (res.available.some(Boolean)) store[period] = res;
      setState(res);
    });
    return () => { live = false; };
  }, [period, enabled]);

  return state;
}