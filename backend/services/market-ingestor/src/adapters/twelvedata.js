// Twelve Data adapter: forex, commodities, and the candle series for stocks/crypto fallbacks.
// Ported from Savanai src/services/api/twelveDataService.js + httpClient.js. The API key is
// attached here, server-side, instead of in the app bundle.
import { fetchJson, UpstreamError } from '../../../../libs/http/index.js';

const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };

function chunk(items, size) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export function normalizeTwelveQuote(providerSymbol, raw) {
  if (!raw || raw.status === 'error') return null;
  const price = num(raw.close ?? raw.price ?? raw.previous_close);
  if (price === null) return null;
  return {
    providerSymbol,
    price,
    change: num(raw.change),
    percentChange: num(raw.percent_change),
    high: num(raw.high),
    low: num(raw.low),
    open: num(raw.open),
    previousClose: num(raw.previous_close),
    ts: raw.timestamp ? raw.timestamp * 1000 : Date.now(),
  };
}

const UTC_DAY = 86400000;

/**
 * Counts the credits spent against Twelve Data's two limits: per minute and per day (the free Basic plan is
 * 8 a minute and 800 a day; every symbol in a request costs 1). Polling asks the ledger before it spends, so
 * the plan is never exceeded and the day's credits are not gone in half an hour.
 * perMinute / perDay of 0 mean "no limit" (paid plans have no daily cap).
 */
export function createCreditLedger({ perMinute = 8, perDay = 800, now = Date.now } = {}) {
  let spent = [];                       // { t, n } inside the last 60 s
  let day = { key: '', used: 0 };
  let pausedUntil = 0, pausedWhy = '';
  const dayKey = (t) => new Date(t).toISOString().slice(0, 10);
  const roll = (t) => {
    spent = spent.filter((e) => t - e.t < 60000);
    if (day.key !== dayKey(t)) day = { key: dayKey(t), used: 0 };
  };
  const minuteUsed = () => spent.reduce((a, e) => a + e.n, 0);
  return {
    spend(n) { const t = now(); roll(t); spent.push({ t, n }); day.used += n; },
    /** A request the provider refused cost nothing: give its credits back so the counters stay true. */
    refund(n) {
      const t = now(); roll(t);
      let left = n;
      for (let i = spent.length - 1; i >= 0 && left > 0; i--) { const take = Math.min(spent[i].n, left); spent[i].n -= take; left -= take; }
      spent = spent.filter((e) => e.n > 0);
      day.used = Math.max(0, day.used - n);
    },
    /** How many symbols an on-demand request (a snapshot) may carry right now without breaking either limit. */
    remaining() {
      const t = now(); roll(t);
      if (pausedUntil > t) return 0;
      const room = [perMinute ? perMinute - minuteUsed() : Infinity, perDay ? perDay - day.used : Infinity];
      return Math.max(0, Math.min(...room));
    },
    /** Polling keeps a share back for charts and the mentor, which spend credits on demand. */
    check(n) {
      const t = now(); roll(t);
      if (pausedUntil > t) return { ok: false, waitMs: pausedUntil - t, reason: pausedWhy };
      const pollMin = perMinute ? Math.max(1, perMinute - Math.floor(perMinute * 0.25)) : 0;
      const pollDay = perDay ? Math.floor(perDay * 0.7) : 0;
      if (pollDay && day.used + n > pollDay) return { ok: false, waitMs: Math.max(1000, UTC_DAY - (t % UTC_DAY)), reason: 'day' };
      if (pollMin && minuteUsed() + n > pollMin) {
        const oldest = spent[0];
        return { ok: false, waitMs: Math.max(500, oldest ? oldest.t + 60000 - t + 250 : 1000), reason: 'minute' };
      }
      return { ok: true, waitMs: 0 };
    },
    /** The provider said no (HTTP 429 or an error body): stop until the limit resets. */
    blocked(message) {
      const t = now();
      const daily = /\b(day|daily)\b/i.test(String(message));
      pausedUntil = t + (daily ? Math.max(1000, UTC_DAY - (t % UTC_DAY)) : 61000);
      pausedWhy = daily ? 'day' : 'minute';
    },
    usage() {
      const t = now(); roll(t);
      return { creditsPerMinute: perMinute || null, usedLastMinute: minuteUsed(), creditsPerDay: perDay || null, usedToday: day.used, pausedUntil: pausedUntil > t ? new Date(pausedUntil).toISOString() : null, pausedWhy: pausedUntil > t ? pausedWhy : null };
    },
  };
}

export function createTwelveData(cfg, deps = {}) {
  const enabled = Boolean(cfg.key);
  const request = deps.fetch || fetchJson;
  const ledger = createCreditLedger({ perMinute: cfg.creditsPerMinute ?? 8, perDay: cfg.creditsPerDay ?? 800, now: deps.now });

  async function get(path, params) {
    if (!enabled) throw new UpstreamError('Twelve Data API key not configured', { provider: 'twelvedata' });
    const qs = new URLSearchParams({ ...params, apikey: cfg.key });
    const cost = Math.max(1, String(params.symbol || '').split(',').filter(Boolean).length);
    ledger.spend(cost);
    let data;
    try { data = await request(`${cfg.baseUrl}${path}?${qs}`, { provider: 'twelvedata' }); }
    catch (err) { ledger.refund(cost); if (err.status === 429) ledger.blocked(err.message); throw err; }
    // Twelve Data answers HTTP 200 for logical errors (bad symbol, exhausted quota...).
    if (data && data.status === 'error') {
      ledger.refund(cost);
      if (Number(data.code) === 429) ledger.blocked(data.message);
      throw new UpstreamError(data.message || 'Twelve Data request failed', { provider: 'twelvedata', status: data.code });
    }
    return data;
  }

  /** @returns {Promise<Array>} normalized quotes, each carrying its providerSymbol */
  async function fetchQuotes(symbols) {
    if (!symbols?.length) return [];
    const data = await get('/quote', { symbol: symbols.join(',') });
    // One symbol -> flat object; several -> object keyed by symbol.
    const bySymbol = data?.symbol && symbols.length === 1 ? { [symbols[0]]: data } : data || {};
    return Object.entries(bySymbol).map(([sym, raw]) => normalizeTwelveQuote(sym, raw)).filter(Boolean);
  }

  /** Candles, chronological (Twelve Data returns newest first). */
  async function fetchTimeSeries({ symbol, interval = '15min', outputsize = 60 }) {
    const data = await get('/time_series', { symbol, interval, outputsize, timezone: 'UTC' });
    const values = Array.isArray(data?.values) ? data.values : [];
    return values.slice().reverse()
      .map((p) => ({ time: new Date(p.datetime.includes(' ') ? `${p.datetime.replace(' ', 'T')}Z` : `${p.datetime}T00:00:00Z`).getTime(), open: num(p.open), high: num(p.high), low: num(p.low), close: num(p.close) }))
      .filter((p) => p.close !== null && Number.isFinite(p.time));
  }

  /**
   * Rotates through the wanted symbols in small chunks to respect the credit limit.
   * `getSymbols()` is called every cycle, so only symbols somebody is watching get polled.
   * Returns stop().
   */
  function startPolling({ getSymbols, chunkSize = cfg.chunkSize, intervalMs = cfg.pollIntervalMs, onUpdate, onError }) {
    let i = 0, stopped = false, timer = null, reported = '';
    // A chunk can never be bigger than what one minute allows, or it would never be sent.
    const perMinute = cfg.creditsPerMinute ?? 8;
    const size = Math.max(1, perMinute ? Math.min(chunkSize, perMinute - Math.floor(perMinute * 0.25)) : chunkSize);
    const tick = async () => {
      if (stopped) return;
      let delay = intervalMs;
      const chunks = chunk(getSymbols(), size);
      if (chunks.length) {
        const symbols = chunks[i % chunks.length];
        const gate = ledger.check(symbols.length);
        if (gate.ok) {
          i += 1; reported = '';
          try { onUpdate?.(await fetchQuotes(symbols)); } catch (err) { onError?.(err); }
        } else {
          // Out of credits for now: say so once, then wait exactly until they are back.
          if (gate.reason !== reported) {
            reported = gate.reason;
            onError?.(new UpstreamError(gate.reason === 'day'
              ? 'Twelve Data daily credit limit reached. Prices stay as they were until it resets at 00:00 UTC (or use a paid plan).'
              : 'Twelve Data per-minute credit limit reached. Waiting for it to reset.', { provider: 'twelvedata', status: 429 }));
          }
          delay = gate.waitMs;
        }
      }
      if (!stopped) timer = setTimeout(tick, delay);
    };
    tick();
    return () => { stopped = true; clearTimeout(timer); };
  }

  return { name: 'twelvedata', enabled, fetchQuotes, fetchTimeSeries, startPolling, usage: () => ledger.usage(), snapshotBudget: () => ledger.remaining() };
}