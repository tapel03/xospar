// Timeframe-aware context for the 4H trading plan.
//  - Bias: the weekly and daily structure (HH/HL = bullish, LH/LL = bearish).
//  - Zones: found on the chart's OWN candles, so a 4H chart gets 4H zones sized to 4H candles, a daily chart gets daily
//    zones, a weekly chart gets weekly zones. Nothing is carried down from a bigger timeframe.
// A zone is a tight band around the swing highs (resistance) or swing lows (support) that price reacted to at least
// twice, covering the wick area where it was rejected, not the empty space around it.
import { detectSwings, calculateATR } from './swingDetection';

const toMs = (t) => {
  if (typeof t === 'number') return t < 1e12 ? t * 1000 : t;
  const v = Date.parse(t);
  return Number.isFinite(v) ? v : null;
};
export const timeMs = toMs;

function trendOf(highs, lows) {
  if (highs.length < 2 || lows.length < 2) return 'unclear';
  const [ph, lh] = highs.slice(-2);
  const [pl, ll] = lows.slice(-2);
  if (lh.price > ph.price && ll.price > pl.price) return 'bullish';
  if (lh.price < ph.price && ll.price < pl.price) return 'bearish';
  return 'range';
}

const swingsOf = (candles, opts) => (Array.isArray(candles) && candles.length >= 12 ? detectSwings(candles, opts) : null);

/** The significant swings only (wide window, big enough moves), labelled HH/HL/LH/LL. Used for the labels on the chart. */
export function majorSwings(candles) {
  const sw = swingsOf(candles, { leftBars: 5, rightBars: 5, atrPeriod: 14, atrMultiplier: 1.2 });
  if (!sw) return [];
  return [...sw.highs, ...sw.lows].filter((p) => p.label).sort((a, b) => a.index - b.index);
}

function clusterZones(points, atr, side, price, lastIndex, extremeWindow) {
  const sorted = [...points].sort((a, b) => a.price - b.price);
  const gap = atr * 0.5;
  const clusters = [];
  sorted.forEach((p) => {
    const l = clusters[clusters.length - 1];
    if (l && p.price - l.max <= gap) { l.max = p.price; l.items.push(p); } else clusters.push({ min: p.price, max: p.price, items: [p] });
  });
  const hi = Math.max(...points.map((p) => p.price));
  const lo = Math.min(...points.map((p) => p.price));
  return clusters
    .filter((cl) => cl.items.length >= 2 || (side === 'high' ? cl.max === hi : cl.min === lo))
    .map((cl) => {
      const spread = cl.max - cl.min;
      const thick = Math.min(atr * 1.1, Math.max(atr * 0.35, spread + atr * 0.3));
      // Resistance: from the highest wick down. Support: from the lowest wick up.
      const top = side === 'high' ? cl.max + atr * 0.05 : cl.min + thick;
      const bottom = side === 'high' ? cl.max + atr * 0.05 - thick : cl.min - atr * 0.05;
      const from = Math.min(...cl.items.map((x) => x.index));
      const mid = (top + bottom) / 2;
      return { top, bottom, touches: cl.items.length, fromIndex: from, kind: mid >= price ? 'resistance' : 'support' };
    });
}

/**
 * weekly / daily: candles for the bias. chart: the candles on screen (zones are found here). label: the chart's timeframe.
 */
export function buildHtfContext({ weekly, daily, chart, label, price }) {
  const w = swingsOf(weekly, { leftBars: 3, rightBars: 3, atrPeriod: 14, atrMultiplier: 0.5 });
  const d = swingsOf(daily, { leftBars: 3, rightBars: 3, atrPeriod: 14, atrMultiplier: 0.5 });
  const sw = swingsOf(chart, { leftBars: 5, rightBars: 5, atrPeriod: 14, atrMultiplier: 0.8 });
  if (!sw || !Number.isFinite(price)) return null;
  const atr = sw.atr || calculateATR(chart, 14);
  if (!atr) return null;

  const lastIndex = chart[chart.length - 1].i;
  const zones = [
    ...(sw.highs.length ? clusterZones(sw.highs, atr, 'high', price, lastIndex) : []),
    ...(sw.lows.length ? clusterZones(sw.lows, atr, 'low', price, lastIndex) : []),
  ].map((z) => ({ ...z, tf: label || '' }));

  const dist = (z) => Math.abs((z.top + z.bottom) / 2 - price);
  const pick = (kind) => zones.filter((z) => z.kind === kind).sort((a, b) => dist(a) - dist(b)).slice(0, 2);
  return {
    weekly: w ? trendOf(w.highs, w.lows) : 'unclear',
    daily: d ? trendOf(d.highs, d.lows) : 'unclear',
    atr,
    zones: [...pick('resistance'), ...pick('support')],
  };
}

export default buildHtfContext;
