// Creates trendline definitions from confirmed market structure.
// Coordinates use candle indices and prices, matching CandleChart's
// existing drawing format.

function lineFromPoints(points, direction) {
  if (!Array.isArray(points) || points.length < 2) return null;

  const selected = points.slice(-3);

  return {
    id: `analysis-${direction}-trendline`,
    kind: 'trend',
    direction,
    points: selected.map((point) => ({
      i: point.index,
      p: point.price,
    })),
    start: selected[0],
    end: selected[selected.length - 1],
  };
}

export function detectTrendlines(swings, trend) {
  const highs = swings?.highs || [];
  const lows = swings?.lows || [];

  if (trend === 'bullish') {
    return {
      support: lineFromPoints(
        lows.filter((point) => point.label === 'HL'),
        'bullish',
      ),
      resistance: lineFromPoints(
        highs.filter((point) => point.label === 'HH'),
        'bullish',
      ),
    };
  }

  if (trend === 'bearish') {
    return {
      support: lineFromPoints(
        lows.filter((point) => point.label === 'LL'),
        'bearish',
      ),
      resistance: lineFromPoints(
        highs.filter((point) => point.label === 'LH'),
        'bearish',
      ),
    };
  }

  return { support: null, resistance: null };
}

export default detectTrendlines;