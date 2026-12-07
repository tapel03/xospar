// Biquote adapter (https://biquote.io): free forex, metals, indices and CFD prices, no key and no credits.
// One batched request returns the latest price for every symbol, so every asset can show a live price at once.
// Candles go from 1 minute to 1 day. Biquote has no weekly or monthly candles: those come from Twelve Data.
import { fetchJson, UpstreamError } from '../../../../libs/http/index.js';

const num = (v) => { const n = typeof v === 'number' ? v : parseFloat(v); return Number.isFinite(n) ? n : null; };
const HOUR = 3600_000;
const DAY = 24 * HOUR;

// App chart range -> Biquote interval and how many bars to ask for (Biquote keeps a rolling window per interval:
// 300 x 1m, 288 x 5m, 192 x 15m and 30m, 168 x 1h, 180 x 4h, 500 x 1d). `bucketMs` joins bars into bigger ones.
const BARS = {
  '1m': { interval: '1m', limit: 120 }, '5m': { interval: '5m', limit: 120 },
  '15m': { interval: '15m', limit: 120 }, '30m': { interval: '30m', limit: 120 },
  '1H': { interval: '1h', limit: 120 }, '2H': { interval: '1h', limit: 168, bucketMs: 2 * HOUR },
  '4H': { interval: '4h', limit: 120 }, '1D': { interval: '1d', limit: 120 },
};
export const biquoteSupports = (range) => Boolean(BARS[range]);

/** Join sorted bars into buckets of `bucketMs` (first open, highest high, lowest low, last close). */
export function aggregateBars(bars, bucketMs, offsetMs = 0) {
  const out = [];
  let cur = null;
  for (const b of bars) {
    const start = Math.floor((b.time - offsetMs) / bucketMs) * bucketMs + offsetMs;
    if (!cur || cur.time !== start) { cur = { time: start, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume || 0 }; out.push(cur); }
    else { cur.high = Math.max(cur.high, b.high); cur.low = Math.min(cur.low, b.low); cur.close = b.close; cur.volume += b.volume || 0; }
  }
  return out;
}
/** Weeks start on Monday (UTC). 1970-01-01 was a Thursday, so Monday 1970-01-05 is 4 days in. */
export const toWeekly = (dailyBars) => aggregateBars(dailyBars, 7 * DAY, 4 * DAY);

/** The batch endpoint's shape is not documented, so accept a list, a wrapped list, a map by symbol, or one tick. */
export function ticksOf(data) {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== 'object') return [];
  for (const k of ['ticks', 'items', 'data', 'quotes', 'results']) if (Array.isArray(data[k])) return data[k];
  if (typeof data.symbol === 'string') return [data];
  return Object.entries(data).filter(([, v]) => v && typeof v === 'object').map(([k, v]) => ({ symbol: k, ...v }));
}

/** One Biquote tick -> the ingestor's quote shape. `mid` is the price (last and volume are always 0 for FX/CFDs). */
export function normalizeBiquoteTick(tick) {
  if (!tick || !tick.symbol) return null;
  const bid = num(tick.bid); const ask = num(tick.ask);
  const price = num(tick.mid) ?? (bid !== null && ask !== null ? (bid + ask) / 2 : null);
  if (price === null || price <= 0) return null;
  const pct = num(tick.dayDiffPercent);
  const previousClose = pct !== null && pct > -100 ? price / (1 + pct / 100) : null;
  const ts = Date.parse(tick.timestamp || tick.lastQuoteAt || '');
  return {
    providerSymbol: String(tick.symbol).toUpperCase(),
    price,
    change: previousClose !== null ? price - previousClose : null,
    percentChange: pct,
    high: num(tick.high) || null,
    low: num(tick.low) || null,
    previousClose,
    ts: Number.isFinite(ts) ? ts : Date.now(),
  };
}

function chunk(items, size) { const out = []; for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size)); return out; }

export function createBiquote(cfg = {}, deps = {}) {
  const enabled = cfg.enabled !== false;
  const base = (cfg.baseUrl || 'https://biquote.io').replace(/\/$/, '');
  const request = deps.fetch || fetchJson;
  const get = (path) => request(`${base}${path}`, { provider: 'biquote', timeoutMs: 9000 });

  /** Latest price for many symbols in a few requests (60 per request keeps the address short). */
  async function fetchQuotes(symbols) {
    if (!enabled || !symbols?.length) return [];
    const parts = await Promise.all(chunk([...new Set(symbols)], 60).map(async (list) => {
      const qs = list.map((s) => `symbols=${encodeURIComponent(s)}`).join('&');
      return ticksOf(await get(`/api/latest?${qs}`));
    }));
    return parts.flat().map(normalizeBiquoteTick).filter(Boolean);
  }

  /** Candles, oldest first, for an app chart range. Returns [] for ranges Biquote does not have (1W, 1M). */
  async function fetchCandles({ symbol, range }) {
    const spec = BARS[range];
    if (!enabled || !spec) return [];
    const data = await get(`/api/${encodeURIComponent(symbol)}/ohlc?interval=${spec.interval}&limit=${spec.limit}`);
    const raw = Array.isArray(data) ? data : Array.isArray(data?.bars) ? data.bars : [];
    const seen = new Set();
    const bars = raw
      .map((b) => ({ time: Date.parse(b.openTime || b.time || ''), open: num(b.open), high: num(b.high), low: num(b.low), close: num(b.close), volume: num(b.volume) || 0 }))
      .filter((b) => Number.isFinite(b.time) && b.open !== null && b.high !== null && b.low !== null && b.close !== null)
      .sort((a, b) => a.time - b.time)
      .filter((b) => (seen.has(b.time) ? false : seen.add(b.time)));    // the open bar can repeat
    return spec.bucketMs ? aggregateBars(bars, spec.bucketMs) : bars;
  }

  /**
   * Fetches every wanted symbol in one batch each cycle. A failed cycle waits longer (up to 30 s) before the next.
   * Returns stop().
   */
  function startPolling({ getSymbols, intervalMs = cfg.pollIntervalMs || 3000, onUpdate, onError }) {
    let stopped = false; let timer = null; let failures = 0;
    const tick = async () => {
      if (stopped) return;
      let delay = intervalMs;
      const symbols = getSymbols();
      if (symbols.length) {
        try { onUpdate?.(await fetchQuotes(symbols)); failures = 0; }
        catch (err) { failures += 1; delay = Math.min(30000, intervalMs * 2 ** Math.min(failures, 4)); onError?.(err); }
      }
      if (!stopped) timer = setTimeout(tick, delay);
    };
    tick();
    return () => { stopped = true; clearTimeout(timer); };
  }

  return { name: 'biquote', enabled, fetchQuotes, fetchCandles, startPolling, UpstreamError };
}
