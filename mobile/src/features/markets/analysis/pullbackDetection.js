// Detects countertrend movement without automatically calling it a reversal.

export function detectPullback(candles, swings, trend, atr = 0) {
  if (!Array.isArray(candles) || candles.length < 5) {
    return { status: 'unclear', direction: null, explanation: 'Not enough candles.' };
  }

  const latest = candles[candles.length - 1];
  const highs = swings?.highs || [];
  const lows = swings?.lows || [];
  const tolerance = atr > 0 ? atr * 0.5 : 0;

  if (trend === 'bullish') {
    const latestHigh = highs[highs.length - 1];
    const latestHigherLow = [...lows].reverse().find((point) => point.label === 'HL');

    if (!latestHigh || !latestHigherLow) {
      return { status: 'unclear', direction: 'bullish', explanation: 'Waiting for confirmed higher-high and higher-low structure.' };
    }

    const recentMove = latestHigh.price - latest.c;
    const approaching = Math.abs(latest.c - latestHigherLow.price) <= tolerance
      || latest.c <= latestHigherLow.price + tolerance;

    if (latest.c < latestHigherLow.price) {
      return {
        status: 'invalidated',
        direction: 'bullish',
        referenceLevel: latestHigherLow.price,
        explanation: 'Price has closed below the latest confirmed higher low.',
      };
    }

    if (approaching) {
      return {
        status: 'approaching_level',
        direction: 'bullish',
        referenceLevel: latestHigherLow.price,
        fromSwing: latestHigh,
        explanation: 'Price is approaching the latest higher-low support area.',
      };
    }

    if (recentMove > tolerance) {
      return {
        status: 'in_progress',
        direction: 'bullish',
        referenceLevel: latestHigherLow.price,
        fromSwing: latestHigh,
        explanation: 'Price is retracing against the established uptrend.',
      };
    }

    return {
      status: 'none',
      direction: 'bullish',
      referenceLevel: latestHigherLow.price,
      explanation: 'No meaningful bullish-trend pullback is currently detected.',
    };
  }

  if (trend === 'bearish') {
    const latestLow = lows[lows.length - 1];
    const latestLowerHigh = [...highs].reverse().find((point) => point.label === 'LH');

    if (!latestLow || !latestLowerHigh) {
      return { status: 'unclear', direction: 'bearish', explanation: 'Waiting for confirmed lower-low and lower-high structure.' };
    }

    const recentMove = latest.c - latestLow.price;
    const approaching = Math.abs(latest.c - latestLowerHigh.price) <= tolerance
      || latest.c >= latestLowerHigh.price - tolerance;

    if (latest.c > latestLowerHigh.price) {
      return {
        status: 'invalidated',
        direction: 'bearish',
        referenceLevel: latestLowerHigh.price,
        explanation: 'Price has closed above the latest confirmed lower high.',
      };
    }

    if (approaching) {
      return {
        status: 'approaching_level',
        direction: 'bearish',
        referenceLevel: latestLowerHigh.price,
        fromSwing: latestLow,
        explanation: 'Price is approaching the latest lower-high resistance area.',
      };
    }

    if (recentMove > tolerance) {
      return {
        status: 'in_progress',
        direction: 'bearish',
        referenceLevel: latestLowerHigh.price,
        fromSwing: latestLow,
        explanation: 'Price is retracing against the established downtrend.',
      };
    }

    return {
      status: 'none',
      direction: 'bearish',
      referenceLevel: latestLowerHigh.price,
      explanation: 'No meaningful bearish-trend pullback is currently detected.',
    };
  }

  return {
    status: 'none',
    direction: null,
    explanation: 'A directional trend is not established, so no trend pullback is classified.',
  };
}

export default detectPullback;