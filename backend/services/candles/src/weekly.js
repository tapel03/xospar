// Weekly and monthly candles for every asset, fetched from Twelve Data ahead of time (Biquote has neither).
// On start-up the saved copies are loaded straight into the candle cache, so a restart does not lose them.
// Anything missing or older than ~20 hours is then fetched one at a time, inside the Twelve Data credit limit
// (about 90 requests the first time, then roughly 90 a day), and saved again. Charts, the 1Y correlation and
// newly added assets all find the weekly data already waiting.
import { ASSETS } from '../../../db/seeds/assets.js';
import { loadCandles } from './routes.js';
import { candleCache, candleTtlSeconds } from './cache.js';

const HOUR = 3600_000;
const KEY = (sym, range = '1W') => `${sym}|${range}`;

/** Saved weekly and monthly series, kept in the same SQLite file as the user data. */
export function createWeeklyStore(raw) {
  raw.exec('CREATE TABLE IF NOT EXISTS period_candles (sym TEXT NOT NULL, range TEXT NOT NULL, fetched_at INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (sym, range))');
  // Copies saved by the older weekly-only version carry over.
  try { raw.exec("INSERT OR IGNORE INTO period_candles (sym, range, fetched_at, data) SELECT sym, '1W', fetched_at, data FROM weekly_candles"); } catch { /* no old table */ }
  const get = raw.prepare('SELECT fetched_at, data FROM period_candles WHERE sym = ? AND range = ?');
  const put = raw.prepare('INSERT INTO period_candles (sym, range, fetched_at, data) VALUES (?, ?, ?, ?) ON CONFLICT(sym, range) DO UPDATE SET fetched_at = excluded.fetched_at, data = excluded.data');
  const all = raw.prepare('SELECT sym, fetched_at, data FROM period_candles WHERE range = ?');
  return {
    get: (sym, range = '1W') => { const r = get.get(sym, range); return r ? { at: r.fetched_at, candles: JSON.parse(r.data) } : null; },
    set: (sym, candles, at = Date.now(), range = '1W') => { put.run(sym, range, at, JSON.stringify(candles)); },
    all: (range = '1W') => all.all(range).map((r) => ({ sym: r.sym, at: r.fetched_at, candles: JSON.parse(r.data) })),
  };
}

export function startWeeklyPrefetch({ providers, db, logger, assets = ASSETS, enabled = true, ranges = ['1W', '1M'], maxAgeMs = 20 * HOUR, pauseMs = 500, failPauseMs = 20_000, checkEveryMs = 30 * 60_000, now = Date.now }) {
  const td = providers?.twelvedata;
  if (!enabled || !td?.enabled) return { stop() {}, pass: async () => {}, status: () => ({ enabled: false }) };

  const store = db?.raw ? createWeeklyStore(db.raw) : null;
  const wanted = assets.filter((a) => a.candles?.length);
  const fetchedAt = new Map();
  let stopped = false; let running = false; let lastPass = null;
  const timers = new Set();
  const sleep = (ms) => new Promise((ok) => { const t = setTimeout(() => { timers.delete(t); ok(); }, ms); timers.add(t); });

  // 1. Saved copies go straight into the cache (for what is left of their day).
  if (store) {
    for (const range of ranges) {
      for (const row of store.all(range)) {
        const left = row.at + 24 * HOUR - now();
        if (left <= 0 || !row.candles.length) continue;
        fetchedAt.set(KEY(row.sym, range), row.at);
        candleCache.set(KEY(row.sym, range), { sym: row.sym, range, status: 'ready', source: 'twelvedata', candles: row.candles }, Math.floor(left / 1000));
      }
    }
    logger?.info?.(`weekly and monthly candles: ${fetchedAt.size} loaded from the saved copy`);
  }

  // Assets whose weekly candles come from Twelve Data must wait for a free credit; others (crypto via Finnhub) do not.
  const needsCredit = (a) => ['twelvedata', 'biquote'].includes(a.candles[0].provider);
  async function waitForCredit() {
    while (!stopped && td.snapshotBudget() < 3) await sleep(3000);   // leave a few credits for charts opened meanwhile
  }

  async function pass() {
    if (running) return;
    running = true;
    let done = 0; let failed = 0;
    try {
      // All weekly first, then all monthly.
      for (const range of ranges) {
        for (const a of wanted) {
          if (stopped) break;
          const at = fetchedAt.get(KEY(a.sym, range));
          if (at && now() - at < maxAgeMs) continue;
          if (needsCredit(a)) await waitForCredit();
          if (stopped) break;
          let ok = false;
          try {
            const res = await loadCandles({ providers, sym: a.sym, range, logger });
            if (res.status === 'ready') {
              candleCache.set(KEY(a.sym, range), res, candleTtlSeconds(range));
              store?.set(a.sym, res.candles, now(), range);
              fetchedAt.set(KEY(a.sym, range), now());
              done += 1; ok = true;
            }
          } catch (err) { logger?.warn?.(`${range} ${a.sym}: ${err.message}`); }
          if (!ok) { failed += 1; await sleep(failPauseMs); }   // a refusal usually means the minute's credits are used: breathe
          await sleep(pauseMs);
        }
      }
    } finally { running = false; lastPass = { at: now(), fetched: done, failed }; }
    if (done || failed) logger?.info?.(`weekly and monthly candles: fetched ${done}, failed ${failed}`);
  }

  // Start a moment after boot, then check every 30 minutes for anything that has gone stale or failed.
  const loop = async () => {
    await sleep(5000);
    while (!stopped) { await pass(); await sleep(checkEveryMs); }
  };
  loop();

  return {
    stop() { stopped = true; timers.forEach(clearTimeout); timers.clear(); },
    pass,
    status: () => ({ enabled: true, ranges, saved: fetchedAt.size, wanted: wanted.length * ranges.length, running, lastPass }),
  };
}
