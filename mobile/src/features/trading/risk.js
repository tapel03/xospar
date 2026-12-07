// Shared position maths. Same rule as backend/services/journal/src/maths.js.
import { findAsset } from '../../data/assets';

// Rough USD value of one unit of each currency. ONLY used when no live price is available to
// convert a cross pair's profit into dollars; live prices always win.
const USD_PER_UNIT_FALLBACK = {
  EUR: 1.08, GBP: 1.27, AUD: 0.66, NZD: 0.6, CAD: 0.73, CHF: 1.13, JPY: 0.0067, ZAR: 0.055, MXN: 0.055, TRY: 0.029,
  SEK: 0.095, NOK: 0.093, DKK: 0.145, PLN: 0.25, CZK: 0.043, HUF: 0.0027, SGD: 0.74, HKD: 0.128, CNH: 0.138, INR: 0.012,
  BRL: 0.18, THB: 0.028, ILS: 0.27,
};
const CONTRACT = { 'XAU/USD': 100, 'XAG/USD': 5000, 'XPT/USD': 50, 'XPD/USD': 100, 'XCU/USD': 25000, WTI: 1000 };

/**
 * Dollars gained or lost per 1.0 of price movement, per 1 unit of size (1 lot = 100,000 of the base
 * currency for forex). The profit of a forex pair is in its quote currency, so it is converted to USD
 * with a live rate: USD/QUOTE or QUOTE/USD from pxOf(sym), then the fallback table.
 */
function valuePerUnit(sym, cat, price, pxOf) {
  const s = String(sym || '');
  if (CONTRACT[s]) return CONTRACT[s];
  if (cat !== 'Forex') return 1;
  const [base, quote] = s.split('/');
  if (quote === 'USD') return 100000;
  if (base === 'USD') return 100000 / (Number(price) || 1);
  const direct = pxOf && pxOf(`USD/${quote}`);
  if (Number.isFinite(direct) && direct > 0) return 100000 / direct;
  const inverse = pxOf && pxOf(`${quote}/USD`);
  if (Number.isFinite(inverse) && inverse > 0) return 100000 * inverse;
  return 100000 * (USD_PER_UNIT_FALLBACK[quote] || 1);
}

const livePx = (sym) => { const x = findAsset(sym); return x && Number.isFinite(x.price) ? x.price : undefined; };
/** @param a asset; @param ref price to use when the asset has no live price yet (e.g. the entry). */
export const vpu = (a, ref) => valuePerUnit(a.sym, a.cat, Number.isFinite(a.price) ? a.price : ref, livePx);
export const sizeDec = (a) => (a.cat === 'Stocks' ? 0 : a.cat === 'Indices' ? 1 : a.cat === 'Crypto' ? 3 : 2);
export const sizeUnit = (a) => (a.cat === 'Stocks' ? 'shares' : a.cat === 'Indices' ? 'contracts' : a.cat === 'Crypto' ? 'units' : 'lots');

/**
 * Order size rules for a market, the same three numbers a MetaTrader symbol has: smallest volume, volume step, largest volume.
 * When a broker account is connected these come from the symbol; until then these defaults apply.
 */
export const lotSpec = (a) => {
  const d = sizeDec(a);
  const step = Math.pow(10, -d);
  return { min: step, step, max: a.cat === 'Stocks' ? 100000 : a.cat === 'Indices' ? 1000 : a.cat === 'Crypto' ? 1000 : 100 };
};
/** Rounds a volume to the market's step and keeps it between the smallest and largest volume. Returns a number. */
export const normalizeVolume = (a, v) => {
  const { min, step, max } = lotSpec(a);
  const n = Number(v);
  if (!isFinite(n) || n <= 0) return 0;
  const r = Math.round(n / step) * step;
  return Number(Math.min(max, Math.max(min, r)).toFixed(sizeDec(a)));
};
/** Margin needed to hold `size` at `price` with the account leverage (1:leverage), in dollars. */
export const marginRequired = (a, size, price, leverage) => {
  const lev = Number(leverage) > 0 ? Number(leverage) : 100;
  const s = Number(size);
  const px = Number(price);
  if (!(s > 0) || !(px > 0)) return 0;
  return (s * vpu(a, px) * px) / lev;
};
/** Profit (positive) or loss (negative) in dollars if price is at `level` for a position of `size` opened at `entry`. */
export const amountAt = (a, dir, entry, level, size) => (dir === 'Long' ? level - entry : entry - level) * Number(size) * vpu(a, entry);

export const usd = (v) => `$${Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * The amount risk percentages are calculated on. The user sets it in Settings (settings.riskBase) and it only
 * changes when they change it, so a 2% risk is the same dollar amount after wins and losses.
 * Falls back to `fallback` (current equity) until a base has been saved.
 */
export const riskBaseOf = (settings, fallback) => {
  const b = Number(settings && settings.riskBase);
  return b > 0 ? b : fallback;
};

/** Risk, reward and reward:risk for a position in dollars. `base` is the risk base, not live equity. */
export function positionMoney(a, p, base) {
  const size = parseFloat(String(p.size).replace(',', '.'));
  const v = vpu(a);
  const ok = isFinite(size) && size > 0;
  const risk = ok ? Math.abs(p.entry - p.stop) * size * v : 0;
  const reward = ok ? Math.abs(p.target - p.entry) * size * v : 0;
  return { size: ok ? size : 0, risk, reward, riskPct: base ? (risk / base) * 100 : 0, rr: risk > 0 ? reward / risk : 0 };
}

/**
 * The risk per trade that applies to a strategy: its own limit if one was set (by you, or by telling the mentor
 * "I risk 2% on this strategy"), otherwise the limit in Settings. All of it is a percent of the risk base.
 */
export const riskLimitFor = (settings, strategies, strategyName) => {
  const s = (strategies || []).find((x) => x.name === strategyName);
  const own = Number(s && s.riskPct);
  return Number.isFinite(own) && own > 0 ? own : Number(settings && settings.maxRisk) || 1;
};