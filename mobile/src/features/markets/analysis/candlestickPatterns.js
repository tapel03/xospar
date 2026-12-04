// Deterministic OHLC candlestick pattern recognition.
// These patterns are confirmations only. They do not determine trend.

const body = (candle) => Math.abs(candle.c - candle.o);
const range = (candle) => Math.max(0, candle.h - candle.l);
const upperWick = (candle) => candle.h - Math.max(candle.o, candle.c);
const lowerWick = (candle) => Math.min(candle.o, candle.c) - candle.l;
const bullish = (candle) => candle.c > candle.o;
const bearish = (candle) => candle.c < candle.o;

function validCandle(candle) {
  return candle
    && Number.isFinite(candle.o)
    && Number.isFinite(candle.h)
    && Number.isFinite(candle.l)
    && Number.isFinite(candle.c)
    && candle.h >= Math.max(candle.o, candle.c)
    && candle.l <= Math.min(candle.o, candle.c);
}

function detectEngulfing(previous, current) {
  if (bearish(previous) && bullish(current)) {
    const engulfed = current.o <= previous.c && current.c >= previous.o;

    if (engulfed && body(current) > body(previous)) {
      return 'bullish_engulfing';
    }
  }

  if (bullish(previous) && bearish(current)) {
    const engulfed = current.o >= previous.c && current.c <= previous.o;

    if (engulfed && body(current) > body(previous)) {
      return 'bearish_engulfing';
    }
  }

  return null;
}

function detectHammer(candle) {
  const fullRange = range(candle);
  if (!fullRange) return false;

  return (
    lowerWick(candle) >= body(candle) * 2
    && upperWick(candle) <= fullRange * 0.2
    && body(candle) <= fullRange * 0.35
  );
}

function detectShootingStar(candle) {
  const fullRange = range(candle);
  if (!fullRange) return false;

  return (
    upperWick(candle) >= body(candle) * 2
    && lowerWick(candle) <= fullRange * 0.2
    && body(candle) <= fullRange * 0.35
  );
}

function detectMorningStar(first, middle, last) {
  const firstBody = body(first);
  const middleBody = body(middle);

  return (
    bearish(first)
    && firstBody > range(first) * 0.5
    && middleBody < firstBody * 0.5
    && bullish(last)
    && last.c > (first.o + first.c) / 2
  );
}

function detectEveningStar(first, middle, last) {
  const firstBody = body(first);
  const middleBody = body(middle);

  return (
    bullish(first)
    && firstBody > range(first) * 0.5
    && middleBody < firstBody * 0.5
    && bearish(last)
    && last.c < (first.o + first.c) / 2
  );
}

function detectThreeWhiteSoldiers(a, b, c) {
  return (
    bullish(a)
    && bullish(b)
    && bullish(c)
    && b.c > a.c
    && c.c > b.c
    && b.o >= a.o
    && c.o >= b.o
  );
}

function detectThreeBlackCrows(a, b, c) {
  return (
    bearish(a)
    && bearish(b)
    && bearish(c)
    && b.c < a.c
    && c.c < b.c
    && b.o <= a.o
    && c.o <= b.o
  );
}

export function detectCandlestickPatterns(candles) {
  if (!Array.isArray(candles) || candles.length < 1) return [];

  const patterns = [];
  const start = Math.max(0, candles.length - 5);

  for (let i = start; i < candles.length; i += 1) {
    const current = candles[i];

    if (!validCandle(current)) continue;

    if (i >= 1 && validCandle(candles[i - 1])) {
      const engulfing = detectEngulfing(candles[i - 1], current);

      if (engulfing) {
        patterns.push({
          type: engulfing,
          direction: engulfing.startsWith('bullish') ? 'bullish' : 'bearish',
          index: Number.isFinite(current.i) ? current.i : i,
          price: current.c,
          confirmed: true,
        });
      }
    }

    if (detectHammer(current)) {
      patterns.push({
        type: 'hammer',
        direction: 'bullish',
        index: Number.isFinite(current.i) ? current.i : i,
        price: current.c,
        confirmed: true,
      });
    }

    if (detectShootingStar(current)) {
      patterns.push({
        type: 'shooting_star',
        direction: 'bearish',
        index: Number.isFinite(current.i) ? current.i : i,
        price: current.c,
        confirmed: true,
      });
    }

    if (i >= 2) {
      const first = candles[i - 2];
      const middle = candles[i - 1];

      if (!validCandle(first) || !validCandle(middle)) continue;

      if (detectMorningStar(first, middle, current)) {
        patterns.push({
          type: 'morning_star',
          direction: 'bullish',
          index: Number.isFinite(current.i) ? current.i : i,
          price: current.c,
          confirmed: true,
        });
      }

      if (detectEveningStar(first, middle, current)) {
        patterns.push({
          type: 'evening_star',
          direction: 'bearish',
          index: Number.isFinite(current.i) ? current.i : i,
          price: current.c,
          confirmed: true,
        });
      }

      if (detectThreeWhiteSoldiers(first, middle, current)) {
        patterns.push({
          type: 'three_white_soldiers',
          direction: 'bullish',
          index: Number.isFinite(current.i) ? current.i : i,
          price: current.c,
          confirmed: true,
        });
      }

      if (detectThreeBlackCrows(first, middle, current)) {
        patterns.push({
          type: 'three_black_crows',
          direction: 'bearish',
          index: Number.isFinite(current.i) ? current.i : i,
          price: current.c,
          confirmed: true,
        });
      }
    }
  }

  return patterns;
}

export default detectCandlestickPatterns;