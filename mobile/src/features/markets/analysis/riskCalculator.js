// Deterministic risk calculations.
// No AI-generated monetary values are accepted here.
//
// The fixed risk base is settings.riskBase or settings.startingBalance.
// Live account equity is deliberately not used as the fallback.

const KNOWN_CONTRACTS = [
  'XAU/USD',
  'XAG/USD',
  'XPT/USD',
  'XPD/USD',
  'XCU/USD',
  'WTI',
];

export function calculateAnalysisRisk({
  symbol,
  asset,
  entry,
  invalidation,
  settings = {},
  valuePerUnit,
}) {
  const base = Number(settings.riskBase || settings.startingBalance);
  const riskPct = Number(settings.maxRisk);

  if (!(base > 0) || !(riskPct > 0) || !Number.isFinite(entry) || !Number.isFinite(invalidation)) {
    return {
      available: false,
      reason: 'Set a starting balance and a valid risk percentage to calculate risk.',
    };
  }

  const distance = Math.abs(entry - invalidation);

  if (!(distance > 0)) {
    return {
      available: false,
      reason: 'A valid structural invalidation level is not available.',
    };
  }

  const riskAmount = base * (riskPct / 100);
  const contractValueKnown = asset?.cat === 'Forex'
    || KNOWN_CONTRACTS.includes(symbol);

  let positionSize = null;

  // Position size is only estimated when the existing MarketPulse
  // risk utility can supply a recognised value-per-price-unit.
  if (contractValueKnown && Number.isFinite(valuePerUnit) && valuePerUnit > 0) {
    positionSize = riskAmount / (distance * valuePerUnit);
  }

  return {
    available: true,
    base,
    riskPct,
    riskAmount,
    entry,
    invalidation,
    stopDistance: distance,
    positionSize,
    positionSizeAvailable: Number.isFinite(positionSize),
    note: 'The invalidation level is structural. Actual stop execution can differ because of spread, slippage and market gaps.',
  };
}

export default calculateAnalysisRisk;