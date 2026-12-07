import { loadConfig } from '../../libs/config/index.js';
import { createLogger } from '../../libs/logger/index.js';
import { createBus } from '../../services/market-ingestor/src/publish.js';
import { createProviders, startIngestor } from '../../services/market-ingestor/src/index.js';
import { attachPriceGateway } from '../../services/price-gateway/src/server.js';
import { createNewsSource } from '../../services/news/src/routes.js';
import { createAiRouter } from '../../services/ai-gateway/src/router.js';
import { createQuota } from '../../services/ai-gateway/src/quota.js';
import { createCalendarSource } from '../../services/calendar/src/routes.js';
import { createAlertEngine } from '../../services/alerts/src/engine.js';
import { openDb } from '../../libs/db/index.js';
import { startWeeklyPrefetch } from '../../services/candles/src/weekly.js';
import { buildApp } from './app.js';

const config = loadConfig();
const logger = createLogger('gateway', config.logLevel);

const providers = createProviders(config);
const bus = createBus();
const ingestor = startIngestor({ config, providers, bus, logger });
const newsSource = createNewsSource(config, logger);
const router = createAiRouter(config.ai, undefined, { logger });
const quota = createQuota({ dailyLimit: config.ai.dailyQuota });
const calendarSource = createCalendarSource(config, logger);
const db = openDb(config.data.file);
const alertEngine = createAlertEngine({ db, bus, logger });
const weekly = startWeeklyPrefetch({ providers, db, logger, enabled: config.weeklyPrefetch, ranges: config.monthlyPrefetch ? ['1W', '1M'] : ['1W'] });

const app = await buildApp({ config, providers, bus, ingestor, newsSource, calendarSource, db, alertEngine, router, quota, logger });
await app.listen({ port: config.port, host: config.host });
const prices = attachPriceGateway({ server: app.server, bus, logger });

logger.info(`listening on http://${config.host}:${config.port}  (ws at /ws)`);
logger.info(`user data in ${config.data.file}; ${alertEngine.size()} price alerts watched`);
for (const [name, h] of Object.entries(ingestor.health())) logger.info(`feed ${name}: ${h.status}${h.error ? ` (${h.error})` : ''}`);
if (!router.available().length) logger.warn('no AI provider configured: /v1/ai/chat will answer 503');
else logger.info(`AI providers, in fallback order: ${router.available().join(' -> ')}`);

const shutdown = async () => { weekly.stop(); prices.close(); alertEngine.stop(); ingestor.stop(); await app.close(); db.close(); process.exit(0); };
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
