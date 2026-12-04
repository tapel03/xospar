// Detects confirmed swing highs and lows.
// A swing is confirmed only after the configured number of candles
// have formed on its right side.

const DEFAULT_SETTINGS = {
  leftBars: 4,
  rightBars: 4,
  atrPeriod: 14,
  atrMultiplier: 0.5,
};

export function calculateATR(candles, period = 14) {
  if (!Array.isArray(candles) || candles.length < 2) return 0;

  const ranges = [];

  for (let i = 1; i < candles.length; i += 1) {
    const candle = candles[i];
    const previous = candles[i - 1];

    const range = Math.max(
      candle.h - candle.l,
      Math.abs(candle.h - previous.c),
      Math.abs(candle.l - previous.c),
    );

    if (Number.isFinite(range)) ranges.push(range);
  }

  const recent = ranges.slice(-period);

  if (!recent.length) return 0;

  return recent.reduce((sum, value) => sum + value, 0) / recent.length;
}

function isSwingHigh(candles, index, leftBars, rightBars) {
  const price = candles[index].h;

  for (let i = index - leftBars; i <= index + rightBars; i += 1) {
    if (i === index) continue;
    if (candles[i].h >= price) return false;
  }

  return true;
}

function isSwingLow(candles, index, leftBars, rightBars) {
  const price = candles[index].l;

  for (let i = index - leftBars; i <= index + rightBars; i += 1) {
    if (i === index) continue;
    if (candles[i].l <= price) return false;
  }

  return true;
}

function filterInsignificantSwings(points, minimumMovement) {
  if (points.length <= 1 || minimumMovement <= 0) return points;

  const filtered = [points[0]];

  for (let i = 1; i < points.length; i += 1) {
    const previous = filtered[filtered.length - 1];
    const current = points[i];

    if (Math.abs(current.price - previous.price) >= minimumMovement) {
      filtered.push(current);
    }
  }

  return filtered;
}

function classifySwings(points, type) {
  return points.map((point, index) => {
    if (index === 0) {
      return { ...point, label: null };
    }

    const previous = points[index - 1];
    const higher = point.price > previous.price;

    return {
      ...point,
      label: type === 'high'
        ? (higher ? 'HH' : 'LH')
        : (higher ? 'HL' : 'LL'),
      previousPrice: previous.price,
    };
  });
}

export function detectSwings(candles, options = {}) {
  const config = { ...DEFAULT_SETTINGS, ...options };

  if (!Array.isArray(candles)) {
    return { highs: [], lows: [], atr: 0 };
  }

  const valid = candles.filter((candle) => (
    Number.isFinite(candle?.h)
    && Number.isFinite(candle?.l)
    && Number.isFinite(candle?.c)
  ));

  const required = config.leftBars + config.rightBars + 1;

  if (valid.length < required) {
    return { highs: [], lows: [], atr: calculateATR(valid, config.atrPeriod) };
  }

  const atr = calculateATR(valid, config.atrPeriod);
  const minimumMovement = atr * config.atrMultiplier;
  const highs = [];
  const lows = [];

  // The final rightBars candles are not confirmed swing candidates yet.
  for (
    let i = config.leftBars;
    i < valid.length - config.rightBars;
    i += 1
  ) {
    const candle = valid[i];

    if (isSwingHigh(valid, i, config.leftBars, config.rightBars)) {
      highs.push({
        index: Number.isFinite(candle.i) ? candle.i : i,
        candleIndex: i,
        price: candle.h,
        time: candle.time,
        type: 'high',
      });
    }

    if (isSwingLow(valid, i, config.leftBars, config.rightBars)) {
      lows.push({
        index: Number.isFinite(candle.i) ? candle.i : i,
        candleIndex: i,
        price: candle.l,
        time: candle.time,
        type: 'low',
      });
    }
  }

  // Filter each swing series independently. Alternating swing structure
  // is preserved by keeping highs and lows in separate collections.
  const filteredHighs = filterInsignificantSwings(highs, minimumMovement);
  const filteredLows = filterInsignificantSwings(lows, minimumMovement);

  return {
    highs: classifySwings(filteredHighs, 'high'),
    lows: classifySwings(filteredLows, 'low'),
    atr,
  };
}

export default detectSwings;