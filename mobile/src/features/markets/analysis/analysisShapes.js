// Turns the analysis result into drawings for CandleChart. Everything is a proper rectangle, the way a trader
// marks structure by hand: the previous high or low as a box from its swing to the candle that broke it, grey boxes
// for support and resistance that are still holding, and a box for each break of structure.
// There are no trendlines and no dotted horizontal lines.

let nextShapeId = 1;
const createId = () => { nextShapeId += 1; return `market-analysis-${nextShapeId}`; };

const GREEN = '#2EBD85';
const RED = '#F6465D';
const GREY = '#9AA4B2';
const WHITE = '#FFFFFF';

function textShape(point, text, stage, color = WHITE) {
  return {
    id: createId(), kind: 'text', pts: [{ i: point.index, p: point.price }], text, color, width: 1,
    locked: true, analysis: true, analysisStage: stage,
  };
}

/** A box between two prices, from candle i1 to candle i2. */
function box({ i1, i2, top, bottom, color, fill = 0.12, stage, dash = 'solid', width = 1 }) {
  if (!Number.isFinite(top) || !Number.isFinite(bottom) || top === bottom) return null;
  return {
    id: createId(), kind: 'rect',
    pts: [{ i: i1, p: Math.max(top, bottom) }, { i: Math.max(i2, i1 + 1), p: Math.min(top, bottom) }],
    color, fillColor: color, fillOn: true, fillOpacity: fill, width, dash,
    locked: true, analysis: true, analysisStage: stage,
  };
}

/** Index of the first candle after `from` that CLOSES beyond the price (a wick is not a break). null = still holding. */
function breakIndex(candles, from, price, dir) {
  for (let k = 0; k < candles.length; k += 1) {
    const cd = candles[k];
    const i = Number.isFinite(cd.i) ? cd.i : k;
    if (i <= from) continue;
    if (dir === 'up' ? cd.c > price : cd.c < price) return i;
  }
  return null;
}

export function createAnalysisShapes(analysis, candles) {
  if (!analysis?.ready || !Array.isArray(candles) || !candles.length) return [];

  const shapes = [];
  const add = (s) => { if (s) shapes.push(s); };

  const last = candles[candles.length - 1];
  const lastI = Number.isFinite(last.i) ? last.i : candles.length - 1;
  const rightEdge = lastI + 4;
  // How thick a level box is: a fraction of the usual candle range, never a hairline.
  const band = Math.max((analysis.atr || 0) * 0.2, (analysis.currentPrice || last.c) * 0.0003);
  const candleAt = (idx) => candles.find((cd, k) => (Number.isFinite(cd.i) ? cd.i : k) === idx);

  // Step 2 and 3: HH / HL / LH / LL labels on the swings.
  for (const point of analysis.labels || []) add(textShape(point, point.label, 'structure', point.label === 'HH' || point.label === 'HL' ? GREEN : RED));

  const highs = (analysis.swings?.highs || []).slice(-5);
  const lows = (analysis.swings?.lows || []).slice(-5);

  // Previous highs and lows. Broken: a white box from the swing to the candle that closed through it (like the
  // HIGH and HH boxes in a trend guide). Still holding: a grey box running on to the right as resistance or support.
  const levelBox = (pt, dir) => {
    const brokeAt = breakIndex(candles, pt.index, pt.price, dir);
    if (brokeAt != null) {
      add(box({ i1: pt.index, i2: brokeAt, top: pt.price + band, bottom: pt.price - band, color: WHITE, fill: 0.1, stage: 'structure' }));
    } else {
      add(box({ i1: pt.index, i2: rightEdge, top: pt.price + band, bottom: pt.price - band, color: GREY, fill: 0.22, stage: 'levels' }));
      add(textShape({ index: pt.index, price: dir === 'up' ? pt.price + band * 2.2 : pt.price - band * 2.2 }, dir === 'up' ? 'RESISTANCE' : 'SUPPORT', 'levels', GREY));
    }
  };
  highs.forEach((pt) => levelBox(pt, 'up'));
  lows.forEach((pt) => levelBox(pt, 'down'));

  // Step 6: candlestick confirmations.
  for (const pattern of analysis.candlestickPatterns || []) {
    add(textShape({ index: pattern.index, price: pattern.price }, pattern.type.replace(/_/g, ' ').toUpperCase(), 'candlesticks'));
  }

  // Step 9: BOS and CHoCH, a box from the swing that was broken to the candle that broke it.
  for (const event of analysis.events || []) {
    const swing = [...(analysis.swings?.highs || []), ...(analysis.swings?.lows || [])].find((p) => p.price === event.level);
    const from = swing ? swing.index : Math.max(0, event.index - 10);
    const col = event.direction === 'bullish' ? GREEN : RED;
    add(box({ i1: from, i2: event.index, top: event.level + band, bottom: event.level - band, color: col, fill: 0.2, stage: 'events', width: 1.4 }));
    add(textShape({ index: Math.round((from + event.index) / 2), price: event.direction === 'bullish' ? event.level + band * 2.4 : event.level - band * 2.4 }, event.type.toUpperCase(), 'events', col));
  }

  return shapes;
}

export default createAnalysisShapes;