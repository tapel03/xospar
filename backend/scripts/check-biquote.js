// Run on your own computer or on the server:  node scripts/check-biquote.js
// Asks Biquote for the price of every asset that is set to use it, and says which ones answered.
import { ASSETS, assetsByProvider } from '../db/seeds/assets.js';
import { createBiquote } from '../services/market-ingestor/src/adapters/biquote.js';

const bq = createBiquote({ baseUrl: process.env.BIQUOTE_BASE_URL });
const assets = assetsByProvider('biquote');
console.log(`Checking ${assets.length} assets against Biquote...`);

const quotes = await bq.fetchQuotes(assets.map((a) => a.quote.symbol));
const got = new Map(quotes.map((q) => [q.providerSymbol, q]));
const missing = assets.filter((a) => !got.has(a.quote.symbol.toUpperCase()));
console.log(`Prices received: ${got.size} of ${assets.length}`);
if (missing.length) console.log('No price for:', missing.map((a) => `${a.sym} (${a.quote.symbol})`).join(', '));
else console.log('Every asset answered.');

for (const a of assets.filter((x) => ['EUR/USD', 'XAU/USD', 'DXY'].includes(x.sym))) {
  const q = got.get(a.quote.symbol.toUpperCase());
  console.log(`  ${a.sym}: ${q ? `${q.price} (${q.percentChange ?? 'n/a'}%)` : 'no price'}`);
}
const bars = await bq.fetchCandles({ symbol: 'EURUSD', range: '1H' });
console.log(`EURUSD hourly candles: ${bars.length}${bars.length ? ` (latest close ${bars[bars.length - 1].close})` : ''}`);
const daily = await bq.fetchCandles({ symbol: 'EURUSD', range: '1D' });
console.log(`EURUSD daily candles: ${daily.length}`);
process.exit(missing.length ? 1 : 0);
