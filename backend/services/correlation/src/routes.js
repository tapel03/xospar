// GET /v1/correlation?period=30D
// Correlations between the pairs on the app's correlation screen, from real candle returns.
// Building a matrix needs one candle request per symbol, which a free Twelve Data plan can only
// serve slowly, so the matrix is built in the background, paced, and cached. The first request
// answers { status: 'building', progress } and the app polls until it is 'ready'.
import { loadCandles } from '../../candles/src/routes.js';
import { candleCache, candleTtlSeconds } from '../../candles/src/cache.js';
import { correlationMatrix } from './compute.js';
import { getAsset } from '../../../db/seeds/assets.js';

// Screen label -> app symbol. JPY index has no data source, so it is not offered.
export const CORR_SYMBOLS = [
  ['AUDCAD', 'AUD/CAD'], ['AUDCHF', 'AUD/CHF'], ['AUDUSD', 'AUD/USD'], ['AUDJPY', 'AUD/JPY'], ['AUDNZD', 'AUD/NZD'],
  ['CADCHF', 'CAD/CHF'], ['CADJPY', 'CAD/JPY'], ['CHFJPY', 'CHF/JPY'], ['NZDUSD', 'NZD/USD'], ['GBPJPY', 'GBP/JPY'],
  ['GBPUSD', 'GBP/USD'], ['GBPCAD', 'GBP/CAD'], ['USDCHF', 'USD/CHF'], ['USDJPY', 'USD/JPY'], ['USDCAD', 'USD/CAD'],
  ['EURUSD', 'EUR/USD'], ['EURJPY', 'EUR/JPY'], ['EURAUD', 'EUR/AUD'], ['EURCAD', 'EUR/CAD'], ['EURNZD', 'EUR/NZD'],
  ['EURGBP', 'EUR/GBP'], ['GBPAUD', 'GBP/AUD'], ['NZDJPY', 'NZD/JPY'], ['GBPNZD', 'GBP/NZD'], ['GBPCHF', 'GBP/CHF'],
  ['NZDCAD', 'NZD/CAD'], ['NZDCHF', 'NZD/CHF'], ['SILVER', 'XAG/USD'], ['XAUUSD', 'XAU/USD'], ['DXY', 'DXY'],
];

// Period -> candle range and how many candles to use.
const PERIODS = { '1D': ['1H', 24], '7D': ['1H', 120], '30D': ['1D', 30], '90D': ['1D', 90], '1Y': ['1W', 52] };
const RESULT_TTL = { '1D': 15 * 60_000, '7D': 60 * 60_000, '30D': 6 * 3600_000, '90D': 12 * 3600_000, '1Y': 24 * 3600_000 };

export function createCorrelationSource({ providers, logger, gapMs = 8000 }) {
  const results = new Map();   // period -> { at, body }
  const jobs = new Map();      // period -> { done, total }

  // Twelve Data's free plan allows 8 credits a minute, and live prices use most of them. Wait for a free credit
  // instead of firing into a refusal (a refused fetch used to be saved as a blank for hours).
  async function waitForCredit() {
    const td = providers?.twelvedata;
    if (!td?.enabled || typeof td.snapshotBudget !== 'function') return;
    for (let k = 0; k < 120 && td.snapshotBudget() < 1; k += 1) await new Promise((ok) => setTimeout(ok, 2000));
  }

  async function series(sym, range) {
    const key = `${sym}|${range}`;
    const hit = candleCache.get(key);
    if (hit) return { candles: hit.candles, fetched: false };
    // Biquote (1m to 1D) has no credit limit. Only Twelve Data (weekly, or as the backup) has to be waited for.
    const first = getAsset(sym)?.candles?.[0]?.provider;
    if (first === 'twelvedata' || range === '1W' || range === '1M') await waitForCredit();
    const res = await loadCandles({ providers, sym, range, logger });
    if (res.status === 'ready') candleCache.set(key, res, Math.max(candleTtlSeconds(range), 3600));
    // 'unsupported' = no provider was asked. `slow` = Twelve Data answered, so the next request must keep its distance.
    return { candles: res.candles, fetched: res.status !== 'unsupported', slow: res.source === 'twelvedata' };
  }

  async function build(period) {
    const [range, keep] = PERIODS[period];
    const job = { done: 0, total: CORR_SYMBOLS.length, partial: null };
    jobs.set(period, job);
    const list = [];
    let failed = 0;
    const symbols = CORR_SYMBOLS.map(([s]) => s);
    try {
      for (const [, sym] of CORR_SYMBOLS) {
        let candles = [];
        try {
          const r = await series(sym, range);
          candles = r.candles.slice(-(keep + 1));
          if (!candles.length && r.fetched) failed++;       // the provider was asked and gave nothing: try again soon
          if (r.fetched && r.slow && gapMs) await new Promise((ok) => setTimeout(ok, gapMs));   // stay under Twelve Data's credit limit (Biquote needs no pause)
        } catch (err) { failed++; logger?.warn?.(`correlation ${sym}: ${err.message}`); }
        list.push(candles);
        job.done++;
        // Let the app draw what is known so far, instead of an empty table until all 30 have loaded.
        job.partial = { symbols, available: [...list.map((c) => c.length > 8), ...Array(CORR_SYMBOLS.length - list.length).fill(false)], matrix: correlationMatrix([...list, ...Array(CORR_SYMBOLS.length - list.length).fill([])]) };
      }
      const matrix = correlationMatrix(list);
      const available = list.map((c) => c.length > 8);
      // No data at all, or some markets failed: keep this answer only briefly, then build again. Markets that did
      // load are cached, so the next build only asks for the missing ones.
      const retrySoon = !available.some(Boolean) || failed > 0;
      const at = retrySoon ? Date.now() - RESULT_TTL[period] + (available.some(Boolean) ? 90_000 : 5 * 60_000) : Date.now();
      results.set(period, { at, body: { status: 'ready', period, symbols, available, matrix, updatedAt: Date.now() } });
    } finally { jobs.delete(period); }
  }

  return {
    periods: Object.keys(PERIODS),
    get(period) {
      const cached = results.get(period);
      const fresh = cached && Date.now() - cached.at < RESULT_TTL[period];
      if (!fresh && !jobs.has(period)) build(period).catch((err) => logger?.warn?.(`correlation ${period}: ${err.message}`));
      if (cached) return { ...cached.body, refreshing: !fresh };
      const job = jobs.get(period);
      return { status: 'building', period, progress: job ? Math.round((job.done / job.total) * 100) : 0, ...(job?.partial || {}) };
    },
  };
}

export function correlationRoutes(app, { correlationSource }) {
  app.get('/v1/correlation', async (req, reply) => {
    const period = String(req.query.period || '30D');
    if (!correlationSource.periods.includes(period)) return reply.code(400).send({ error: 'bad_period', period });
    return correlationSource.get(period);
  });
}
