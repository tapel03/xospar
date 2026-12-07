// Builds the trade plan from the analysis: which way, where to enter, where the stop and target go, and the
// expected path of price. Weekly and daily give the bias; the zones on the chart's own timeframe give the levels.
//
// Two kinds of plan:
//   confirmed - price is at a zone right now, structure agrees, and a matching candle pattern just closed.
//               Entry is the current price.
//   retest    - structure agrees and price has moved away from the nearest zone. The plan is to wait for price to
//               come back and retest that zone, and enter there. Entry is the near edge of the zone.
// The plan is skipped when weekly AND daily both point the other way and the chart has not broken structure yet.

const RECENT_CANDLES = 3;
const MIN_RR = 1.5;

export function findEntrySignal(analysis, candles, decimals = 5) {
  if (!analysis?.ready || !Array.isArray(candles) || !candles.length) return null;
  const long = analysis.trend === 'bullish';
  const short = analysis.trend === 'bearish';
  if (!long && !short) return null;
  const want = long ? 'bullish' : 'bearish';
  const atr = analysis.atr || 0;
  const price = analysis.currentPrice;
  const htf = analysis.mtf;
  const zones = htf?.zones || [];
  if (!atr || !zones.length) return null;

  if (htf) {
    const opposite = long ? 'bearish' : 'bullish';
    const brokeStructure = (analysis.events || []).some((e) => e.direction === want);
    if (htf.weekly === opposite && htf.daily === opposite && !brokeStructure) return null;
  }

  const f = (v) => Number(v.toFixed(decimals));
  const side = long ? 'support' : 'resistance';
  const mine = zones.filter((z) => z.kind === side);
  const touching = mine.find((z) => price >= z.bottom - atr * 0.6 && price <= z.top + atr * 0.6);
  const pattern = (analysis.candlestickPatterns || []).find((p) => p.direction === want && p.index >= analysis.currentIndex - (RECENT_CANDLES - 1));

  let kind; let zone; let entry;
  if (touching && pattern) {
    kind = 'confirmed'; zone = touching; entry = price;
  } else {
    // The nearest zone on the pullback side: below price for a long, above price for a short.
    const cand = mine
      .filter((z) => (long ? z.top < price : z.bottom > price))
      .sort((a, b) => (long ? b.top - a.top : a.bottom - b.bottom))[0];
    if (!cand) return null;
    const edge = long ? cand.top : cand.bottom;
    const away = Math.abs(price - edge);
    if (away < atr * 0.5 || away > atr * 8) return null;
    kind = 'retest'; zone = cand; entry = edge;
  }

  const stop = long ? zone.bottom - atr * 0.25 : zone.top + atr * 0.25;
  const risk = Math.abs(entry - stop);
  if (!(risk > 0)) return null;

  // Target: the near edge of the next zone beyond the entry, if it pays at least 1.5R. Otherwise 2R.
  const next = zones
    .filter((z) => (long ? z.bottom > Math.max(price, entry) : z.top < Math.min(price, entry)))
    .sort((a, b) => (long ? a.bottom - b.bottom : b.top - a.top))[0];
  let target = next ? (long ? next.bottom : next.top) : null;
  if (target == null || Math.abs(target - entry) < risk * MIN_RR) target = long ? entry + risk * 2 : entry - risk * 2;

  const aligned = htf && ((short && (htf.daily === 'bearish' || htf.weekly === 'bearish')) || (long && (htf.daily === 'bullish' || htf.weekly === 'bullish')));
  const biasNote = htf ? (aligned ? ', with higher-timeframe bias' : ', against higher-timeframe bias') : '';
  const zoneName = `${zone.kind} zone`;

  return {
    key: `${kind}:${want}:${f(entry)}`,
    kind,
    dir: long ? 'Long' : 'Short',
    entry: f(entry),
    stop: f(stop),
    target: f(target),
    reason: kind === 'confirmed'
      ? `${pattern.type.replace(/_/g, ' ')} at ${zoneName}${biasNote}`
      : `wait for the retest of the ${zoneName}${biasNote}`,
  };
}

export default findEntrySignal;
