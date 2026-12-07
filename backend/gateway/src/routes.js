// Routes that belong to the gateway itself (health, catalogue, quote snapshots) plus
// registration of every service's routes.
import { ASSETS } from '../../db/seeds/assets.js';
import { normalizeQuote } from '../../services/market-ingestor/src/normalize.js';
import { candlesRoutes } from '../../services/candles/src/routes.js';
import { newsRoutes } from '../../services/news/src/routes.js';
import { moodRoutes } from '../../services/mood-events/src/routes.js';
import { aiRoutes } from '../../services/ai-gateway/src/routes.js';
import { iconsRoutes } from '../../services/icons/src/routes.js';
import { calendarRoutes } from '../../services/calendar/src/routes.js';
import { usersRoutes } from '../../services/users/src/routes.js';
import { createCorrelationSource, correlationRoutes } from '../../services/correlation/src/routes.js';

export function registerRoutes(app, ctx) {
  const { config, providers, bus, ingestor, router, quota, newsSource, calendarSource, db, alertEngine, logger } = ctx;

  app.get('/health', async () => ({
    ok: true,
    uptimeSeconds: Math.round(process.uptime()),
    feeds: ingestor?.health?.() ?? {},
    ai: router.available(),
    alertsWatched: alertEngine?.size?.() ?? 0,
  }));

  app.get('/v1/assets', async () => ({
    items: ASSETS.map((a) => ({ sym: a.sym, name: a.name, cat: a.cat, dec: a.dec, live: Boolean(a.quote), candles: a.candles.length > 0 })),
  }));

  // Latest known quotes. Anything not yet on the bus is fetched once from its REST provider.
  app.get('/v1/quotes', async (req) => {
    const syms = String(req.query.syms || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 60);
    let quotes = bus.getMany(syms);
    // One-off fetch for anything not on the bus yet: the asset's own provider first, then its backup (Twelve Data
    // for the assets Biquote serves), so a Biquote outage does not leave the list empty.
    const fetchFrom = async (pick) => {
      const todo = ASSETS.filter((a) => syms.includes(a.sym) && !bus.get(a.sym) && pick(a) && providers[pick(a).provider]?.fetchQuotes && providers[pick(a).provider].enabled);
      const byProvider = {};
      for (const a of todo) (byProvider[pick(a).provider] ||= []).push(pick(a).symbol);
      await Promise.all(Object.entries(byProvider).map(async ([provider, list]) => {
        try { for (const q of await providers[provider].fetchQuotes(list)) { const n = normalizeQuote(provider, q); if (n) bus.publish(n); } }
        catch (err) { logger.warn(`quotes ${provider}: ${err.message}`); }
      }));
    };
    await fetchFrom((a) => a.quote);
    await fetchFrom((a) => a.quoteFallback);
    quotes = bus.getMany(syms);
    return { quotes, missing: syms.filter((s) => !bus.get(s)) };
  });

  candlesRoutes(app, { providers, logger });
  // The correlation matrix: built in the background from candles and cached. Must come before usersRoutes,
  // whose parametric /v1/:coll route would otherwise answer "Unknown collection correlation".
  const correlationSource = ctx.correlationSource || createCorrelationSource({ providers, logger, gapMs: config.correlationGapMs });
  correlationRoutes(app, { correlationSource });
  newsRoutes(app, { newsSource });
  moodRoutes(app, { newsSource });
  aiRoutes(app, { router, quota, db, bus, providers, calendarSource, logger, config });
  iconsRoutes(app, { config, logger });
  if (calendarSource) calendarRoutes(app, { calendarSource });
  // Registered last: its /v1/:coll routes are parametric, so every static /v1 route above wins.
  if (db) usersRoutes(app, { db, bus, alertEngine, config });
}