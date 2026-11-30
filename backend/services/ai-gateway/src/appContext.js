// Builds the read-only snapshot of the signed-in user's app data that the mentor answers from.
// Kept compact on purpose: it is sent with every message, and free AI tiers limit tokens per minute.
import { DEFAULT_SETTINGS, DEFAULT_WATCHLIST } from '../../users/src/defaults.js';
import { hashToken } from '../../users/src/auth.js';
import { accountSummary, analyticsOf, positionsOf, strategyStats, isOpen, tradeTime } from '../../journal/src/maths.js';
import { normalizeQuote } from '../../market-ingestor/src/normalize.js';
import { ASSETS, getAsset } from '../../../db/seeds/assets.js';

/** The user behind `Authorization: Bearer <token>`, or null. */
export function userFromRequest(db, req) {
  const h = req.headers.authorization || '';
  if (!db || !h.startsWith('Bearer ')) return null;
  const session = db.sessions.byHash(hashToken(h.slice(7).trim()));
  return session ? db.users.byId(session.user_id) : null;
}

const NICKNAMES = { gold: 'XAU/USD', silver: 'XAG/USD', oil: 'WTI', bitcoin: 'BTC/USD', ethereum: 'ETH/USD', nasdaq: 'NAS100', dow: 'US30', dax: 'GER40' };

/** Markets named in the text: "EUR/USD", "eurusd", "gold", "AAPL". */
export function symbolsIn(text) {
  const t = String(text || '');
  const low = t.toLowerCase();
  const found = new Set();
  for (const [word, sym] of Object.entries(NICKNAMES)) if (new RegExp(`\\b${word}\\b`).test(low)) found.add(sym);
  for (const a of ASSETS) {
    const plain = a.sym.replace('/', '').toLowerCase();
    if (low.includes(a.sym.toLowerCase()) || new RegExp(`\\b${plain}\\b`).test(low)) found.add(a.sym);
  }
  return [...found];
}

const within = (ms, promise) => Promise.race([promise, new Promise((resolve) => setTimeout(resolve, ms, null).unref?.())]);
const clip = (v, n = 90) => { const s = String(v ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const day = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10) : '?');
const minute = (ms) => `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;

async function quotesFor(syms, { bus, providers, logger }) {
  // Ask the provider only for markets the user actually named: the free data plans are small.
  const missing = syms.named.map(getAsset).filter((a) => a?.quote && !bus.get(a.sym) && providers?.[a.quote.provider]?.enabled && providers[a.quote.provider].fetchQuotes).slice(0, 3);
  await within(4000, Promise.all(missing.map(async (a) => {
    try { for (const q of await providers[a.quote.provider].fetchQuotes([a.quote.symbol])) { const n = normalizeQuote(a.quote.provider, q); if (n) bus.publish(n); } }
    catch (err) { logger?.warn(`mentor quote ${a.sym}: ${err.message}`); }
  })));
  return syms.all.map((sym) => {
    const q = bus.get(sym);
    if (!q) return { sym, price: 'unavailable' };
    const dec = getAsset(sym)?.dec ?? 4;
    return {
      sym, price: Number(q.price).toFixed(dec),
      changePct: Number.isFinite(q.percentChange) ? Number(q.percentChange.toFixed(2)) : undefined,
      high: Number.isFinite(q.high) ? Number(q.high).toFixed(dec) : undefined,
      low: Number.isFinite(q.low) ? Number(q.low).toFixed(dec) : undefined,
      asOf: q.ts ? minute(q.ts) : undefined,
    };
  });
}

async function eventsFor(calendarSource, now) {
  if (!calendarSource) return 'unavailable';
  try {
    const res = await within(4000, calendarSource.events());
    if (!res) return 'unavailable';
    return res.events
      .filter((e) => e.ts >= now - 3600_000 && e.impact !== 'Low')
      .sort((a, b) => a.ts - b.ts).slice(0, 10)
      .map((e) => ({ when: minute(e.ts), ccy: e.ccy, event: clip(e.label, 60), impact: e.impact, forecast: e.forecast || undefined, previous: e.previous || undefined }));
  } catch { return 'unavailable'; }
}

export async function buildAppContext({ db, userId, bus, providers, calendarSource, logger, text = '', now = Date.now() }) {
  const settings = { ...DEFAULT_SETTINGS, ...(db.kv.get(userId, 'settings') || {}) };
  const watchlist = db.kv.get(userId, 'watchlist') || DEFAULT_WATCHLIST;
  const trades = db.docs.list(userId, 'trades').sort((a, b) => tradeTime(b) - tradeTime(a));
  const strategies = strategyStats(trades, db.docs.list(userId, 'strategies'));
  const priceOf = (sym) => bus.get(sym)?.price;
  const named = symbolsIn(text);
  const all = [...new Set([...named, ...watchlist])].slice(0, 10);
  const [quotes, events] = await Promise.all([quotesFor({ named, all }, { bus, providers, logger }), eventsFor(calendarSource, now)]);
  const stats = analyticsOf(trades, settings, { days: 30, now });
  const closed = trades.filter((t) => !isOpen(t));
  const recent = (named.length ? [...closed.filter((t) => named.includes(t.asset)), ...closed.filter((t) => !named.includes(t.asset))] : closed).slice(0, 12);
  const account = accountSummary(trades, settings, priceOf, now);

  return {
    now: minute(now),
    journalContainsSampleData: trades.some((t) => t.sample),
    riskRules: { maxRiskPerTradePct: settings.maxRisk, maxDailyLossPct: settings.maxDailyLoss, maxOpenPositions: settings.maxPositions, initialAmountForRisk: settings.riskBase ?? 'not set (the current balance is used)' },
    account: { balance: account.balance, equity: account.equity, todayPnl: account.day, weekPnl: account.week, drawdownPct: account.drawdown },
    performance: {
      closedTrades: stats.sampleSize, winRate: stats.metrics.winRate, avgR: stats.metrics.avgR, profitFactor: stats.metrics.profitFactor,
      onEdgePct: stats.metrics.adherence, onEdge: stats.onEdge, offEdge: stats.offEdge,
    },
    strategies: strategies.slice(0, 6).map((s) => ({
      name: s.name, status: s.status, markets: (s.markets || []).slice(0, 8), timeframes: s.timeframes, session: s.session, risk: s.risk, riskPctOwnLimit: Number.isFinite(Number(s.riskPct)) ? Number(s.riskPct) : undefined,
      conditions: (s.conditions || []).slice(0, 6).map((x) => clip(x)), invalid: (s.invalid || []).slice(0, 6).map((x) => clip(x)),
      trades: s.stats.trades, winRate: s.stats.winRate, avgR: s.stats.avgR,
    })),
    openPositions: positionsOf(trades, priceOf).slice(0, 8).map((p) => ({ tradeId: p.tradeId, asset: p.asset, dir: p.dir, size: p.size, entry: p.entry, price: p.live ? p.price : 'unavailable', pnl: p.live ? p.pnl : 'unavailable' })),
    recentClosedTrades: recent.map((t) => ({
      id: t.id, date: day(tradeTime(t)), asset: t.asset, dir: t.dir, strategy: t.strategy, setup: t.setup, session: t.session,
      entry: t.entry, exit: t.exit, stop: t.stop, riskPct: t.risk, r: t.r, pnl: t.pnl, onEdge: t.edge, emotion: t.emotion, sample: t.sample || undefined,
    })),
    watchlist,
    quotes,
    upcomingEvents: events,
    activeAlerts: db.docs.list(userId, 'alerts').filter((a) => !a.deletedAt && a.status === 'active').slice(0, 6).map((a) => ({ asset: a.asset, name: a.name || a.label, condition: a.condition || a.cond, price: a.price ?? a.target })),
  };
}
