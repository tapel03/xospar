import { analyseMarketStructure } from '../marketStructure';

const bullishCandles = [
  { i: 0, o: 9, h: 11, l: 8, c: 10 },
  { i: 1, o: 12, h: 15, l: 9, c: 13 },
  { i: 2, o: 9, h: 12, l: 7, c: 10 },
  { i: 3, o: 11, h: 13, l: 10, c: 12 },
  { i: 4, o: 13, h: 16, l: 11, c: 14 },
  { i: 5, o: 10, h: 14, l: 9, c: 11 },
  { i: 6, o: 14, h: 17, l: 12, c: 15 },
  { i: 7, o: 11, h: 15, l: 10, c: 12 },
  { i: 8, o: 15, h: 18, l: 13, c: 16 },
  { i: 9, o: 12, h: 16, l: 11, c: 13 },
];

const bearishCandles = bullishCandles.map((candle) => ({
  ...candle,
  h: 30 - candle.l,
  l: 30 - candle.h,
  o: 30 - candle.o,
  c: 30 - candle.c,
}));

const settings = {
  swingSettings: {
    leftBars: 1,
    rightBars: 1,
    atrMultiplier: 0,
  },
};

describe('analyseMarketStructure', () => {
  test('identifies an uptrend', () => {
    const result = analyseMarketStructure(bullishCandles, settings);

    expect(result.ready).toBe(true);
    expect(result.trend).toBe('bullish');
  });

  test('identifies a downtrend', () => {
    const result = analyseMarketStructure(bearishCandles, settings);

    expect(result.ready).toBe(true);
    expect(result.trend).toBe('bearish');
  });

  test('does not force a trend with insufficient candles', () => {
    const result = analyseMarketStructure(bullishCandles.slice(0, 5));

    expect(result.ready).toBe(false);
    expect(result.reason).toBeTruthy();
  });

  test('returns the expected reusable analysis fields', () => {
    const result = analyseMarketStructure(bullishCandles, settings);

    expect(result).toHaveProperty('swings');
    expect(result).toHaveProperty('labels');
    expect(result).toHaveProperty('trendlines');
    expect(result).toHaveProperty('levels');
    expect(result).toHaveProperty('pullbacks');
    expect(result).toHaveProperty('candlestickPatterns');
    expect(result).toHaveProperty('confluences');
    expect(result).toHaveProperty('events');
    expect(result).toHaveProperty('invalidation');
    expect(result).toHaveProperty('confidence');
    expect(result).toHaveProperty('risk');
  });
});