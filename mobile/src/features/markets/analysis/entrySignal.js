// Decides whether the chart is giving an entry confirmation right now, and if so builds the trade to place.
// Confirmed = the trend is clear, price is pulling back into the structure (or sitting on a key level), and a
// candlestick pattern in the trend's direction has just closed. The stop goes beyond the structural invalidation
// (the last higher low for a buy, the last lower high for a sell). The target is 2R.

const RECENT_CANDLES = 3;       // the pattern must be on one of the last few candles
const REWARD_RISK = 2;

export function findEntrySignal(analysis, candles, decimals = 5) {
  if (!analysis?.ready || !Array.isArray(candles) || !candles.length) return null;
  const long = analysis.trend === 'bullish';
  const short = analysis.trend === 'bearish';
  if (!long && !short) return null;
  const want = long ? 'bullish' : 'bearish';

  const lastIdx = analysis.currentIndex;
  const pattern = (analysis.candlestickPatterns || []).find((p) => p.direction === want && p.index >= lastIdx - (RECENT_CANDLES - 1));
  if (!pattern) return null;

  const pullingBack = analysis.pullbacks?.direction === want
    && ['in_progress', 'approaching_level'].includes(analysis.pullbacks?.status);
  const nearLevel = [...(analysis.levels?.support || []), ...(analysis.levels?.resistance || [])]
    .some((l) => Math.abs(analysis.currentPrice - l.price) <= (analysis.atr || 0) * 0.5);
  if (!pullingBack && !nearLevel) return null;

  const inv = analysis.invalidation?.price;
  if (!Number.isFinite(inv)) return null;
  const entry = analysis.currentPrice;
  const buffer = (analysis.atr || 0) * 0.25;
  const stop = long ? inv - buffer : inv + buffer;
  if (long ? stop >= entry : stop <= entry) return null;       // price is already through the invalidation level
  const risk = Math.abs(entry - stop);
  const target = long ? entry + risk * REWARD_RISK : entry - risk * REWARD_RISK;
  const f = (v) => Number(v.toFixed(decimals));

  return {
    key: `${want}:${pattern.index}`,
    dir: long ? 'Long' : 'Short',
    entry: f(entry),
    stop: f(stop),
    target: f(target),
    reason: `${pattern.type.replace(/_/g, ' ')} ${pullingBack ? 'on the pullback' : 'at a key level'}`,
  };
}

export default findEntrySignal;