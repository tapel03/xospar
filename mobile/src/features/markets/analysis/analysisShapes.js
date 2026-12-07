// Turns the analysis result into drawings for CandleChart. Everything is a proper rectangle, the way a trader
// marks structure by hand: the previous high or low as a box from its swing to the candle that broke it, grey boxes
// for support and resistance that are still holding, and a box for each break of structure.
// There are no trendlines and no dotted horizontal lines.
// The wide bands are the weekly and daily zones (grey = resistance, blue = support), drawn across the chart.
import { timeMs } from './htfZones';

let nextShapeId = 1;
const SESSION = Math.random().toString(36).slice(2, 7); // new for every app start, so ids never repeat saved ones
const createId = () => { nextShapeId += 1; return `market-analysis-${SESSION}-${nextShapeId}`; };

const GREEN = '#2EBD85';
const RED = '#F6465D';
const GREY = '#9AA4B2';
const WHITE = '#FFFFFF';
const BLUE = '#2F6FED';
const NAMES = { HH: 'Higher High', HL: 'Higher Low', LH: 'Lower High', LL: 'Lower Low' };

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
  const idxOf = (k) => (Number.isFinite(candles[k].i) ? candles[k].i : k);
  const first = idxOf(0);
  const last = candles[candles.length - 1];
  const lastI = Number.isFinite(last.i) ? last.i : candles.length - 1;
  const atr = analysis.atr || (analysis.currentPrice || last.c) * 0.002;
  const off = atr * 0.7;   // how far a label sits from its candle

  // Weekly and daily zones: wide bands from where they began to the right edge, like the marked-up reference charts.
  for (const z of analysis.mtf?.zones || []) {
    let i1 = first;
    if (Number.isFinite(z.fromTime)) {
      const k = candles.findIndex((cd) => { const t = timeMs(cd.time); return t != null && t >= z.fromTime; });
      if (k >= 0) i1 = idxOf(k);
    }
    const res = z.kind === 'resistance';
    add(box({ i1, i2: lastI + 30, top: z.top, bottom: z.bottom, color: res ? GREY : BLUE, fill: res ? 0.24 : 0.28, stage: 'levels', width: 1 }));
    add(textShape({ index: Math.max(first, lastI - 8), price: res ? z.top + off : z.bottom - off }, `${res ? 'Resistance' : 'Support'} Zone (${z.tf})`, 'levels', res ? GREY : '#6EA0FF'));
  }

  // HH / HL / LH / LL on the last swings, in words, above highs and below lows.
  const pts = (analysis.labels || []).slice(-8);
  for (const point of pts) {
    const up = point.type === 'high';
    const good = point.label === 'HH' || point.label === 'HL';
    add(textShape({ index: point.index, price: up ? point.price + off : point.price - off }, NAMES[point.label] || point.label, 'structure', good ? GREEN : RED));
  }

  // The latest break of structure: one box from the swing that broke to the candle that broke it.
  const event = (analysis.events || [])[0];
  if (event) {
    const swing = [...(analysis.swings?.highs || []), ...(analysis.swings?.lows || [])].find((p) => p.price === event.level);
    const from = swing ? swing.index : Math.max(first, event.index - 10);
    const col = event.direction === 'bullish' ? GREEN : RED;
    add(box({ i1: from, i2: event.index, top: event.level + atr * 0.12, bottom: event.level - atr * 0.12, color: col, fill: 0.25, stage: 'events', width: 1.4 }));
    add(textShape({ index: Math.round((from + event.index) / 2), price: event.direction === 'bullish' ? event.level + off : event.level - off }, event.type.toUpperCase(), 'events', col));
  }

  // Only the newest candle pattern, and only if it just formed.
  const pattern = [...(analysis.candlestickPatterns || [])].filter((p) => p.index >= analysis.currentIndex - 2).pop();
  if (pattern) add(textShape({ index: pattern.index, price: pattern.price }, pattern.type.replace(/_/g, ' ').toUpperCase(), 'candlesticks'));

  return shapes;
}

export default createAnalysisShapes;