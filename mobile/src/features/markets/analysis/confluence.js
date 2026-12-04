// Scores independently detected conditions.
// This is a checklist score, NOT a probability of a winning trade.

const DEFAULT_WEIGHTS = {
  trend: 2,
  pullback: 2,
  keyLevel: 1,
  trendline: 1,
  candlestick: 2,
  structureBreak: 2,
};

export function calculateConfluence(analysis, options = {}) {
  const weights = { ...DEFAULT_WEIGHTS, ...options };
  const direction = analysis?.trend === 'bullish'
    ? 'bullish'
    : analysis?.trend === 'bearish'
      ? 'bearish'
      : null;

  if (!direction) {
    return {
      direction: null,
      score: 0,
      maximum: Object.values(weights).reduce((sum, value) => sum + value, 0),
      conditions: [],
      explanation: 'No directional trend is confirmed.',
    };
  }

  const conditions = [];
  const add = (key, label, active, detail) => {
    conditions.push({
      key,
      label,
      active: !!active,
      points: active ? weights[key] : 0,
      detail: detail || '',
    });
  };

  add(
    'trend',
    'Directional market structure',
    analysis.trend === direction,
    `The current structure is ${direction}.`,
  );

  const pullbackAligned = (
    analysis.pullbacks?.direction === direction
    && ['in_progress', 'approaching_level'].includes(analysis.pullbacks?.status)
  );

  add(
    'pullback',
    'Trend-aligned pullback',
    pullbackAligned,
    analysis.pullbacks?.explanation,
  );

  const levels = analysis.levels || {};
  const currentPrice = analysis.currentPrice;
  const nearbyLevel = [...(levels.support || []), ...(levels.resistance || [])]
    .some((level) => Number.isFinite(currentPrice)
      && Number.isFinite(level.price)
      && Math.abs(currentPrice - level.price) <= (analysis.atr || 0) * 0.5);

  add('keyLevel', 'Price near a key level', nearbyLevel);

  const trendline = direction === 'bullish'
    ? analysis.trendlines?.support
    : analysis.trendlines?.resistance;

  add('trendline', 'Trendline confluence', !!trendline);

  const pattern = (analysis.candlestickPatterns || [])
    .some((item) => item.direction === direction);

  add('candlestick', 'Matching candlestick confirmation', pattern);

  const structureBreak = (analysis.events || [])
    .some((item) => item.direction === direction && item.type === 'bos');

  add('structureBreak', 'Confirmed break of structure', structureBreak);

  const score = conditions.reduce((sum, item) => sum + item.points, 0);
  const maximum = Object.values(weights).reduce((sum, value) => sum + value, 0);

  return {
    direction,
    score,
    maximum,
    conditions,
    explanation: `${conditions.filter((item) => item.active).length} of ${conditions.length} conditions currently align with the ${direction} direction.`,
  };
}

export default calculateConfluence;