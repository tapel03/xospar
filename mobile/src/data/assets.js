// Asset catalogue: names, categories and decimals only. Mirrors backend/db/seeds/assets.js.
// Prices are never bundled: they arrive from the backend (/v1/quotes snapshot + the /ws stream) and
// are written into these objects by applyQuote(). Until a price arrives it is null and shows as "—".

const CATALOGUE = [
  ['AUD/CAD', "Australian Dollar / Canadian Dollar", 'Forex', 4],
  ['AUD/CHF', "Australian Dollar / Swiss Franc", 'Forex', 4],
  ['AUD/JPY', "Australian Dollar / Japanese Yen", 'Forex', 2],
  ['AUD/NZD', "Australian Dollar / New Zealand Dollar", 'Forex', 4],
  ['AUD/USD', "Australian Dollar / US Dollar", 'Forex', 4],
  ['CAD/CHF', "Canadian Dollar / Swiss Franc", 'Forex', 4],
  ['CAD/JPY', "Canadian Dollar / Japanese Yen", 'Forex', 2],
  ['CHF/JPY', "Swiss Franc / Japanese Yen", 'Forex', 2],
  ['EUR/AUD', "Euro / Australian Dollar", 'Forex', 4],
  ['EUR/CAD', "Euro / Canadian Dollar", 'Forex', 4],
  ['EUR/CHF', "Euro / Swiss Franc", 'Forex', 4],
  ['EUR/CZK', "Euro / Czech Koruna", 'Forex', 3],
  ['EUR/DKK', "Euro / Danish Krone", 'Forex', 4],
  ['EUR/GBP', "Euro / British Pound", 'Forex', 4],
  ['EUR/HUF', "Euro / Hungarian Forint", 'Forex', 2],
  ['EUR/JPY', "Euro / Japanese Yen", 'Forex', 2],
  ['EUR/NOK', "Euro / Norwegian Krone", 'Forex', 4],
  ['EUR/NZD', "Euro / New Zealand Dollar", 'Forex', 4],
  ['EUR/PLN', "Euro / Polish Zloty", 'Forex', 4],
  ['EUR/SEK', "Euro / Swedish Krona", 'Forex', 4],
  ['EUR/TRY', "Euro / Turkish Lira", 'Forex', 4],
  ['EUR/USD', "Euro / US Dollar", 'Forex', 4],
  ['EUR/ZAR', "Euro / South African Rand", 'Forex', 4],
  ['GBP/AUD', "British Pound / Australian Dollar", 'Forex', 4],
  ['GBP/CAD', "British Pound / Canadian Dollar", 'Forex', 4],
  ['GBP/CHF', "British Pound / Swiss Franc", 'Forex', 4],
  ['GBP/JPY', "British Pound / Japanese Yen", 'Forex', 2],
  ['GBP/NZD', "British Pound / New Zealand Dollar", 'Forex', 4],
  ['GBP/USD', "British Pound / US Dollar", 'Forex', 4],
  ['GBP/ZAR', "British Pound / South African Rand", 'Forex', 4],
  ['NOK/SEK', "Norwegian Krone / Swedish Krona", 'Forex', 4],
  ['NZD/CAD', "New Zealand Dollar / Canadian Dollar", 'Forex', 4],
  ['NZD/CHF', "New Zealand Dollar / Swiss Franc", 'Forex', 4],
  ['NZD/JPY', "New Zealand Dollar / Japanese Yen", 'Forex', 2],
  ['NZD/USD', "New Zealand Dollar / US Dollar", 'Forex', 4],
  ['SGD/JPY', "Singapore Dollar / Japanese Yen", 'Forex', 2],
  ['USD/BRL', "US Dollar / Brazilian Real", 'Forex', 4],
  ['USD/CAD', "US Dollar / Canadian Dollar", 'Forex', 4],
  ['USD/CHF', "US Dollar / Swiss Franc", 'Forex', 4],
  ['USD/CNH', "US Dollar / Chinese Yuan (offshore)", 'Forex', 4],
  ['USD/CZK', "US Dollar / Czech Koruna", 'Forex', 3],
  ['USD/DKK', "US Dollar / Danish Krone", 'Forex', 4],
  ['USD/HKD', "US Dollar / Hong Kong Dollar", 'Forex', 4],
  ['USD/HUF', "US Dollar / Hungarian Forint", 'Forex', 2],
  ['USD/ILS', "US Dollar / Israeli Shekel", 'Forex', 4],
  ['USD/INR', "US Dollar / Indian Rupee", 'Forex', 2],
  ['USD/JPY', "US Dollar / Japanese Yen", 'Forex', 2],
  ['USD/MXN', "US Dollar / Mexican Peso", 'Forex', 4],
  ['USD/NOK', "US Dollar / Norwegian Krone", 'Forex', 4],
  ['USD/PLN', "US Dollar / Polish Zloty", 'Forex', 4],
  ['USD/SEK', "US Dollar / Swedish Krona", 'Forex', 4],
  ['USD/SGD', "US Dollar / Singapore Dollar", 'Forex', 4],
  ['USD/THB', "US Dollar / Thai Baht", 'Forex', 2],
  ['USD/TRY', "US Dollar / Turkish Lira", 'Forex', 4],
  ['USD/ZAR', "US Dollar / South African Rand", 'Forex', 4],
  ['ZAR/JPY', "South African Rand / Japanese Yen", 'Forex', 2],
  ['DXY', "US Dollar Index", 'Forex', 2],
  ['XAU/USD', "Gold Spot", 'Commodities', 2],
  ['XAG/USD', "Silver Spot", 'Commodities', 3],
  ['XPT/USD', "Platinum Spot", 'Commodities', 2],
  ['XPD/USD', "Palladium Spot", 'Commodities', 2],
  ['XCU/USD', "Copper", 'Commodities', 4],
  ['WTI', "WTI Crude Oil", 'Commodities', 2],
  ['US500', "S&P 500", 'Indices', 1],
  ['NAS100', "Nasdaq 100", 'Indices', 1],
  ['US30', "Dow Jones 30", 'Indices', 1],
  ['US2000', "Russell 2000", 'Indices', 1],
  ['GER40', "DAX 40", 'Indices', 1],
  ['UK100', "FTSE 100", 'Indices', 1],
  ['FRA40', "CAC 40", 'Indices', 1],
  ['JPN225', "Nikkei 225", 'Indices', 1],
  ['HK50', "Hang Seng", 'Indices', 1],
  ['AAPL', "Apple Inc.", 'Stocks', 2],
  ['NVDA', "NVIDIA Corp.", 'Stocks', 2],
  ['TSLA', "Tesla Inc.", 'Stocks', 2],
  ['MSFT', "Microsoft Corp.", 'Stocks', 2],
  ['GOOGL', "Alphabet Inc.", 'Stocks', 2],
  ['BTC/USD', "Bitcoin", 'Crypto', 0],
  ['ETH/USD', "Ether", 'Crypto', 1],
  ['BNB/USD', "BNB", 'Crypto', 1],
  ['SOL/USD', "Solana", 'Crypto', 2],
  ['XRP/USD', "XRP", 'Crypto', 4],
  ['ADA/USD', "Cardano", 'Crypto', 4],
  ['DOGE/USD', "Dogecoin", 'Crypto', 5],
  ['AVAX/USD', "Avalanche", 'Crypto', 2],
  ['DOT/USD', "Polkadot", 'Crypto', 3],
  ['LINK/USD', "Chainlink", 'Crypto', 3],
  ['LTC/USD', "Litecoin", 'Crypto', 2],
  ['TRX/USD', "TRON", 'Crypto', 4],
  ['POL/USD', "Polygon", 'Crypto', 4],
  ['UNI/USD', "Uniswap", 'Crypto', 3],
  ['ATOM/USD', "Cosmos", 'Crypto', 3],
  ['TON/USD', "Toncoin", 'Crypto', 3],
  ['SHIB/USD', "Shiba Inu", 'Crypto', 8],
  ['NEAR/USD', "NEAR Protocol", 'Crypto', 3],
  ['BCH/USD', "Bitcoin Cash", 'Crypto', 1],
  ['XLM/USD', "Stellar", 'Crypto', 4],
];

export const assets = CATALOGUE.map(([sym, name, cat, dec]) => ({
  sym, name, cat, dec,
  price: null, chg: null, high: null, low: null, open: null, prevClose: null, live: false, ts: null,
}));

const bySym = new Map(assets.map((a) => [a.sym, a]));
const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const byNorm = new Map(assets.map((a) => [norm(a.sym), a]));

/** Finds an asset by "EUR/USD", "EURUSD" or "eurusd". Null if unknown. */
export const findAsset = (sym) => bySym.get(sym) || byNorm.get(norm(sym)) || null;

/**
 * Always returns an asset-shaped object. Unknown symbols get a neutral placeholder (never another
 * asset's data), so a typo can't show EUR/USD's price under another name.
 */
export function assetBy(sym) {
  const a = findAsset(sym);
  if (a) return a;
  const s = String(sym || '');
  return { sym: s, name: s, cat: 'Other', dec: /JPY$/i.test(s) ? 3 : 5, price: null, chg: null, high: null, low: null, live: false };
}

/** Formats a price with the asset's decimals, or "—" when there is no price yet. */
export function fmtPrice(sym, p) {
  const n = typeof p === 'string' ? Number(p.replace(/,/g, '')) : p;
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  const d = assetBy(sym).dec;
  return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}

export const hasPrice = (a) => Boolean(a) && Number.isFinite(a.price);

/**
 * Writes a backend quote into the catalogue. Returns true if something changed.
 * cached: the quote was saved on the device earlier. It fills a gap (live stays false, so the row can say
 * "saved price") but never replaces a price that arrived live this session.
 */
export function applyQuote(q, { cached = false } = {}) {
  const a = q && findAsset(q.sym);
  if (!a || !Number.isFinite(q.price)) return false;
  if (cached && a.live) return false;
  a.price = q.price;
  if (Number.isFinite(q.percentChange)) a.chg = q.percentChange;
  else if (Number.isFinite(q.previousClose) && q.previousClose) a.chg = ((q.price - q.previousClose) / q.previousClose) * 100;
  if (Number.isFinite(q.high)) a.high = q.high;
  if (Number.isFinite(q.low)) a.low = q.low;
  if (Number.isFinite(q.open)) a.open = q.open;
  if (Number.isFinite(q.previousClose)) a.prevClose = q.previousClose;
  a.ts = q.ts || Date.now();
  a.live = !cached;
  return true;
}

/** The prices worth keeping on the device, in the same shape applyQuote reads. */
export const quotesToSave = () => assets
  .filter((a) => Number.isFinite(a.price))
  .map((a) => ({ sym: a.sym, price: a.price, percentChange: a.chg, high: a.high, low: a.low, open: a.open, previousClose: a.prevClose, ts: a.ts }));

export const CATEGORIES = ['Forex', 'Indices', 'Commodities', 'Stocks', 'Crypto'];