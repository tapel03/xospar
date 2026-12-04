import { detectSwings } from './swingDetection';
import { detectPullback } from './pullbackDetection';
import { detectCandlestickPatterns } from './candlestickPatterns';
import { detectTrendlines } from './trendlines';
import { detectStructureEvents } from './structureEvents';
import { calculateConfluence } from './confluence';

function determineTrend(highs, lows) {
  if (highs.length < 2 || lows.length < 2) return 'unclear';

  const previousHigh = highs[highs.length - 2];
  const latestHigh = highs[highs.length - 1];
  const previousLow = lows[lows.length - 2];
  const latestLow = lows[lows.length - 1];

  if (
    latestHigh.price > previousHigh.price
    && latestLow.price > previousLow.price
  ) {
    return 'bullish';
  }

  if (
    latestHigh.price < previousHigh.price
    && latestLow.price < previousLow.price
  ) {
    return 'bearish';
  }

  return 'range';
}

function uniqueLevels(points, type) {
  const seen = new Set();

  return points
    .slice(-5)
    .reverse()
    .filter((point) => {
      const key = point.price.toFixed(8);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((point) => ({
      type,
      price: point.price,
      index: point.index,
      label: point.label || type,
    }));
}

function psychologicalLevels(price, configuredStep) {
  if (!Number.isFinite(price) || price <= 0) return [];

  // Use the configured interval when supplied. Otherwise derive a
  // magnitude-based interval rather than hardcoding instrument prices.
  const magnitude = 10 ** Math.floor(Math.log10(price));
  const step = Number(configuredStep) > 0
    ? Number(configuredStep)
    : magnitude / 10;

  if (!(step > 0)) return [];

  const base = Math.floor(price / step) * step;
  const decimals = Math.max(0, Math.min(10, -Math.floor(Math.log10(step)) + 2));
  const levels = [];

  for (let offset = -2; offset <= 2; offset += 1) {
    levels.push({
      type: 'psychological',
      price: Number((base + offset * step).toFixed(decimals)),
      step,
    });
  }

  return levels.filter((level) => level.price > 0);
}

function calculateInvalidation(trend, swings) {
  if (trend === 'bullish') {
    const point = [...swings.lows].reverse().find((item) => item.label === 'HL');

    return point
      ? { direction: 'bullish', price: point.price, index: point.index, label: 'Latest confirmed Higher Low' }
      : null;
  }

  if (trend === 'bearish') {
    const point = [...swings.highs].reverse().find((item) => item.label === 'LH');

    return point
      ? { direction: 'bearish', price: point.price, index: point.index, label: 'Latest confirmed Lower High' }
      : null;
  }

  return null;
}

function calculateCompleteness(swings, candles) {
  const highCount = swings.highs.length;
  const lowCount = swings.lows.length;
  const reasons = [];

  if (candles.length < 50) reasons.push('Fewer than 50 candles are available.');
  if (highCount < 2) reasons.push('Not enough confirmed swing highs.');
  if (lowCount < 2) reasons.push('Not enough confirmed swing lows.');

  const points = Math.min(100, (
    Math.min(candles.length / 200, 1) * 30
    + Math.min(highCount / 4, 1) * 35
    + Math.min(lowCount / 4, 1) * 35
  ));

  return {
    completeness: Math.round(points),
    level: points >= 80 ? 'high' : points >= 50 ? 'moderate' : 'limited',
    reasons,
    description: 'Analytical completeness only. This is not a probability of success.',
  };
}

export function analyseMarketStructure(candles, options = {}) {
  if (!Array.isArray(candles) || candles.length < 12) {
    return {
      ready: false,
      reason: 'At least 12 candles are required to begin analysis.',
    };
  }

  const validCandles = candles.filter((candle) => (
    Number.isFinite(candle?.o)
    && Number.isFinite(candle?.h)
    && Number.isFinite(candle?.l)
    && Number.isFinite(candle?.c)
  ));

  if (validCandles.length < 12) {
    return {
      ready: false,
      reason: 'Not enough valid OHLC candle data is available.',
    };
  }

  const swings = detectSwings(validCandles, options.swingSettings);
  const trend = determineTrend(swings.highs, swings.lows);
  const current = validCandles[validCandles.length - 1];
  const currentIndex = Number.isFinite(current.i)
    ? current.i
    : validCandles.length - 1;

  const support = uniqueLevels(swings.lows, 'support');
  const resistance = uniqueLevels(swings.highs, 'resistance');
  const psychological = psychologicalLevels(
    current.c,
    options.psychologicalStep,
  );

  const trendlines = detectTrendlines(swings, trend);
  const pullbacks = detectPullback(validCandles, swings, trend, swings.atr);
  const candlestickPatterns = detectCandlestickPatterns(validCandles);
  const events = detectStructureEvents(validCandles, swings, trend);
  const invalidation = calculateInvalidation(trend, swings);

  const labels = [
    ...swings.highs,
    ...swings.lows,
  ].filter((point) => point.label).sort((a, b) => a.index - b.index);

  const breakoutLevels = [
    ...(swings.highs.length ? [{
      direction: 'bullish',
      price: swings.highs[swings.highs.length - 1].price,
      index: swings.highs[swings.highs.length - 1].index,
    }] : []),
    ...(swings.lows.length ? [{
      direction: 'bearish',
      price: swings.lows[swings.lows.length - 1].price,
      index: swings.lows[swings.lows.length - 1].index,
    }] : []),
  ];

  const analysis = {
    ready: true,
    trend,
    currentPrice: current.c,
    currentIndex,
    atr: swings.atr,
    swings,
    labels,
    trendlines,
    levels: {
      support,
      resistance,
      psychological,
      breakout: breakoutLevels,
    },
    pullbacks,
    candlestickPatterns,
    events,
    invalidation,
    confidence: calculateCompleteness(swings, validCandles),
    risk: null,
    confluences: null,
    candleCount: validCandles.length,
  };

  analysis.confluences = calculateConfluence(analysis);

  return analysis;
}

export default analyseMarketStructure;