 // Biquote adapter, symbol map, weekly prefetch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBiquote, normalizeBiquoteTick, ticksOf, toWeekly, aggregateBars } from '../services/market-ingestor/src/adapters/biquote.js';
import { ASSETS, getAsset, assetsByProvider } from '../db/seeds/assets.js';
import { normalizeQuote } from '../services/market-ingestor/src/normalize.js';
import { loadCandles } from '../services/candles/src/routes.js';
import { candleCache } from '../services/candles/src/cache.js';
import { startWeeklyPrefetch, createWeeklyStore } from '../services/candles/src/weekly.js';
import { openDb } from '../libs/db/index.js';

const tick = (symbol, mid, extra = {}) => ({ symbol, bid: mid - 0.0001, ask: mid + 0.0001, mid, last: 0, volume: 0, dayDiffPercent: 1, timestamp: '2026-12-04T10:00:00Z', ...extra });

test('a tick becomes a quote: mid is the price, previous close comes from the day change', () => {
  const q = normalizeBiquoteTick(tick('EURUSD', 1.1));
  assert.equal(q.providerSymbol, 'EURUSD'); assert.equal(q.price, 1.1);
  assert.ok(Math.abs(q.previousClose - 1.1 / 1.01) < 1e-9);
  assert.ok(Math.abs(q.change - (1.1 - 1.1 / 1.01)) < 1e-9);
  assert.equal(q.ts, Date.parse('2026-12-04T10:00:00Z'));
  assert.equal(normalizeBiquoteTick({ symbol: 'X', mid: 0 }), null);
});

test('the batch answer is read whether it is a list, wrapped, or keyed by symbol', () => {
  const a = tick('EURUSD', 1.1); const b = tick('XAUUSD', 2000);
  assert.equal(ticksOf([a, b]).length, 2);
  assert.equal(ticksOf({ ticks: [a, b] }).length, 2);
  assert.equal(ticksOf({ EURUSD: a, XAUUSD: b }).length, 2);
  assert.equal(ticksOf(a).length, 1);
});

test('fetchQuotes asks for all symbols in one request, repeating the symbols parameter', async () => {
  const urls = [];
  const bq = createBiquote({}, { fetch: async (url) => { urls.push(url); return [tick('EURUSD', 1.1), tick('XAUUSD', 2000)]; } });
  const out = await bq.fetchQuotes(['EURUSD', 'XAUUSD']);
  assert.equal(urls.length, 1);
  assert.match(urls[0], /\/api\/latest\?symbols=EURUSD&symbols=XAUUSD$/);
  assert.deepEqual(out.map((q) => q.providerSymbol), ['EURUSD', 'XAUUSD']);
});

test('candles come back oldest first, without duplicates, and 1W/1M are left to Twelve Data', async () => {
  const bar = (t, c) => ({ openTime: t, open: c, high: c + 1, low: c - 1, close: c, volume: 0, isOpen: false });
  const bq = createBiquote({}, { fetch: async () => ({ symbol: 'EURUSD', interval: '1h', bars: [bar('2026-12-04T11:00:00Z', 3), bar('2026-12-04T10:00:00Z', 2), bar('2026-12-04T11:00:00Z', 3), bar('2026-12-04T09:00:00Z', 1)] }) });
  const c = await bq.fetchCandles({ symbol: 'EURUSD', range: '1H' });
  assert.deepEqual(c.map((k) => k.close), [1, 2, 3]);
  assert.ok(c[0].time < c[1].time);
  assert.deepEqual(await bq.fetchCandles({ symbol: 'EURUSD', range: '1W' }), []);
});

test('2H candles are two 1h bars joined, and weekly candles are built Monday to Sunday', () => {
  const H = 3600_000;
  const t0 = Date.UTC(2026, 11, 4, 0); // an even hour
  const hours = [1, 2, 3, 4].map((n, i) => ({ time: t0 + i * H, open: n, high: n + 1, low: n - 1, close: n + 0.5, volume: 0 }));
  const two = aggregateBars(hours, 2 * H);
  assert.equal(two.length, 2);
  assert.deepEqual([two[0].open, two[0].high, two[0].low, two[0].close], [1, 3, 0, 2.5]);
  const D = 24 * H; const mon = Date.UTC(2026, 11, 7); // Monday 7 Dec 2026
  const days = Array.from({ length: 10 }, (_, i) => ({ time: mon - 3 * D + i * D, open: i, high: i + 1, low: i - 1, close: i, volume: 0 }));
  const weeks = toWeekly(days);
  assert.equal(new Date(weeks[1].time).getUTCDay(), 1);   // weeks start on Monday
});

test('symbol map: slash removed, renamed ones mapped, US2000 left out, every Biquote asset has a Twelve Data backup', () => {
  assert.equal(getAsset('EUR/USD').quote.symbol, 'EURUSD');
  assert.equal(getAsset('WTI').quote.symbol, 'USOIL');
  assert.equal(getAsset('NAS100').quote.symbol, 'USTEC');
  assert.equal(getAsset('GER40').quote.symbol, 'DE30');
  assert.equal(getAsset('FRA40').quote.symbol, 'FR40');
  assert.equal(getAsset('JPN225').quote.symbol, 'JP225');
  assert.equal(getAsset('DXY').quote.provider, 'biquote');
  assert.equal(getAsset('US2000'), null);
  assert.equal(getAsset('TSLA').quote.provider, 'finnhub');     // stocks and crypto keep their own providers
  assert.equal(getAsset('BTC/USD').quote.provider, 'binance');
  const bq = assetsByProvider('biquote');
  assert.equal(bq.length, 57 + 6 + 8);
  assert.ok(bq.every((a) => a.quoteFallback?.provider === 'twelvedata' && a.candles[1].provider === 'twelvedata'));
  assert.equal(new Set(bq.map((a) => a.quote.symbol)).size, bq.length);   // no two assets share a Biquote name
});

test('quotes from either provider land on the right asset', () => {
  assert.equal(normalizeQuote('biquote', { providerSymbol: 'USTEC', price: 20000 }).sym, 'NAS100');
  assert.equal(normalizeQuote('twelvedata', { providerSymbol: 'NDX', price: 20000 }).sym, 'NAS100');
  assert.equal(normalizeQuote('biquote', { providerSymbol: 'USOIL', price: 70 }).sym, 'WTI');
});

test('candles: Biquote answers 1H, Twelve Data answers 1W, and Twelve Data covers a Biquote outage', async () => {
  const asked = [];
  const providers = {
    biquote: { enabled: true, fetchCandles: async ({ symbol, range }) => { asked.push(`bq:${symbol}:${range}`); return range === '1W' ? [] : [{ time: 1, open: 1, high: 1, low: 1, close: 1 }]; } },
    twelvedata: { enabled: true, fetchTimeSeries: async ({ symbol, interval }) => { asked.push(`td:${symbol}:${interval}`); return [{ time: 2, open: 2, high: 2, low: 2, close: 2 }]; } },
  };
  const h = await loadCandles({ providers, sym: 'EUR/USD', range: '1H' });
  assert.equal(h.source, 'biquote');
  const w = await loadCandles({ providers, sym: 'EUR/USD', range: '1W' });
  assert.equal(w.source, 'twelvedata'); assert.ok(asked.includes('td:EUR/USD:1week'));
  providers.biquote.fetchCandles = async () => { throw new Error('down'); };
  const f = await loadCandles({ providers, sym: 'EUR/USD', range: '1H' });
  assert.equal(f.source, 'twelvedata');
});

test('weekly prefetch: fetches missing assets once, saves them, and a restart loads them without asking again', async () => {
  const db = openDb(':memory:');
  let calls = 0;
  const providers = {
    biquote: { enabled: true, fetchCandles: async () => [] },
    twelvedata: { enabled: true, snapshotBudget: () => 8, fetchTimeSeries: async () => { calls += 1; return [{ time: 1, open: 1, high: 2, low: 0, close: 1 }]; } },
  };
  const assets = ['EUR/USD', 'GBP/USD', 'XAU/USD'].map((s) => getAsset(s));
  candleCache.map.clear();
  const first = startWeeklyPrefetch({ providers, db, assets, ranges: ['1W'], pauseMs: 0, checkEveryMs: 1e9 });
  await first.pass(); first.stop();
  assert.equal(calls, 3);
  assert.equal(createWeeklyStore(db.raw).all().length, 3);
  assert.equal(candleCache.get('EUR/USD|1W').status, 'ready');

  candleCache.map.clear();                                   // pretend the server restarted
  const second = startWeeklyPrefetch({ providers, db, assets, ranges: ['1W'], pauseMs: 0, checkEveryMs: 1e9 });
  assert.equal(candleCache.get('GBP/USD|1W').status, 'ready');   // loaded from the saved copy
  await second.pass(); second.stop();
  assert.equal(calls, 3);                                    // nothing was fetched again
});

test('monthly prefetch: weekly and monthly are both fetched and saved, and a restart does not ask again', async () => {
  const db = openDb(':memory:');
  let calls = 0;
  const providers = {
    biquote: { enabled: true, fetchCandles: async () => [] },
    twelvedata: { enabled: true, snapshotBudget: () => 8, fetchTimeSeries: async () => { calls += 1; return [{ time: 1, open: 1, high: 2, low: 0, close: 1 }]; } },
  };
  const assets = ['EUR/USD', 'GBP/USD'].map((s) => getAsset(s));
  candleCache.map.clear();
  const first = startWeeklyPrefetch({ providers, db, assets, pauseMs: 0, failPauseMs: 0, checkEveryMs: 1e9 });
  await first.pass(); first.stop();
  assert.equal(calls, 4);                                    // 2 assets x (weekly + monthly)
  assert.equal(createWeeklyStore(db.raw).all('1M').length, 2);
  assert.equal(candleCache.get('EUR/USD|1M').status, 'ready');

  candleCache.map.clear();
  const second = startWeeklyPrefetch({ providers, db, assets, pauseMs: 0, failPauseMs: 0, checkEveryMs: 1e9 });
  assert.equal(candleCache.get('GBP/USD|1M').status, 'ready');
  await second.pass(); second.stop();
  assert.equal(calls, 4);
});
