import { calculateAnalysisRisk } from '../riskCalculator';

describe('calculateAnalysisRisk', () => {
  test('calculates monetary risk from the fixed starting balance', () => {
    const result = calculateAnalysisRisk({
      symbol: 'EUR/USD',
      asset: { cat: 'Forex' },
      entry: 1.1,
      invalidation: 1.09,
      settings: {
        startingBalance: 10000,
        maxRisk: 1,
      },
      valuePerUnit: 100000,
    });

    expect(result.available).toBe(true);
    expect(result.base).toBe(10000);
    expect(result.riskAmount).toBe(100);
    expect(result.stopDistance).toBeCloseTo(0.01);
    expect(result.positionSize).toBeCloseTo(0.1);
  });

  test('uses riskBase when it is configured', () => {
    const result = calculateAnalysisRisk({
      symbol: 'EUR/USD',
      asset: { cat: 'Forex' },
      entry: 1.1,
      invalidation: 1.09,
      settings: {
        riskBase: 20000,
        startingBalance: 10000,
        maxRisk: 1,
      },
      valuePerUnit: 100000,
    });

    expect(result.base).toBe(20000);
    expect(result.riskAmount).toBe(200);
  });

  test('does not calculate position size without known contract specifications', () => {
    const result = calculateAnalysisRisk({
      symbol: 'UNKNOWN',
      asset: { cat: 'Other' },
      entry: 100,
      invalidation: 95,
      settings: {
        startingBalance: 10000,
        maxRisk: 1,
      },
      valuePerUnit: 1,
    });

    expect(result.available).toBe(true);
    expect(result.positionSizeAvailable).toBe(false);
    expect(result.positionSize).toBeNull();
  });

  test('rejects missing invalidation levels', () => {
    const result = calculateAnalysisRisk({
      symbol: 'EUR/USD',
      asset: { cat: 'Forex' },
      entry: 1.1,
      invalidation: 1.1,
      settings: {
        startingBalance: 10000,
        maxRisk: 1,
      },
      valuePerUnit: 100000,
    });

    expect(result.available).toBe(false);
  });
});