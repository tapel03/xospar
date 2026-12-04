// Runs the deterministic analysis engine.
// This service contains no React code and can be tested independently.

import { analyseMarketStructure } from '../analysis/marketStructure';
import { calculateAnalysisRisk } from '../analysis/riskCalculator';

export function runMarketAnalysis({
  symbol,
  timeframe,
  candles,
  asset,
  settings,
  valuePerUnit,
  options = {},
}) {
  const technical = analyseMarketStructure(candles, options);

  if (!technical.ready) return technical;

  // Risk is calculated only from the fixed starting balance/risk base
  // and the structural invalidation level.
  if (technical.invalidation) {
    technical.risk = calculateAnalysisRisk({
      symbol,
      asset,
      entry: technical.currentPrice,
      invalidation: technical.invalidation.price,
      settings,
      valuePerUnit,
    });
  } else {
    technical.risk = {
      available: false,
      reason: 'No directional structural invalidation level is available.',
    };
  }

  return {
    ...technical,
    symbol,
    timeframe,
    analysedAt: new Date().toISOString(),
  };
}

export default runMarketAnalysis;