// Detects structural breaks using candle closes.
// A wick through a level is not treated as a confirmed break.

export function detectStructureEvents(candles, swings, trend) {
  if (!Array.isArray(candles) || candles.length < 2) return [];

  const latest = candles[candles.length - 1];
  const previous = candles[candles.length - 2];
  const highs = swings?.highs || [];
  const lows = swings?.lows || [];
  const events = [];

  const latestHigh = highs[highs.length - 1];
  const latestLow = lows[lows.length - 1];

  if (latestHigh && previous.c <= latestHigh.price && latest.c > latestHigh.price) {
    const direction = 'bullish';

    events.push({
      type: trend === 'bearish' ? 'choch' : 'bos',
      direction,
      level: latestHigh.price,
      index: Number.isFinite(latest.i) ? latest.i : candles.length - 1,
      close: latest.c,
      explanation: trend === 'bearish'
        ? 'Price closed above the latest confirmed swing high, suggesting a possible change of character.'
        : 'Price closed above the latest confirmed swing high, confirming a bullish break of structure.',
    });
  }

  if (latestLow && previous.c >= latestLow.price && latest.c < latestLow.price) {
    const direction = 'bearish';

    events.push({
      type: trend === 'bullish' ? 'choch' : 'bos',
      direction,
      level: latestLow.price,
      index: Number.isFinite(latest.i) ? latest.i : candles.length - 1,
      close: latest.c,
      explanation: trend === 'bullish'
        ? 'Price closed below the latest confirmed swing low, suggesting a possible change of character.'
        : 'Price closed below the latest confirmed swing low, confirming a bearish break of structure.',
    });
  }

  return events;
}

export default detectStructureEvents;