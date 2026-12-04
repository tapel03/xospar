import { detectCandlestickPatterns } from '../candlestickPatterns';

describe('detectCandlestickPatterns', () => {
  test('detects bullish engulfing', () => {
    const candles = [
      { i: 0, o: 10, h: 10.5, l: 7.5, c: 8 },
      { i: 1, o: 7.8, h: 10.5, l: 7.5, c: 10.2 },
    ];

    const result = detectCandlestickPatterns(candles);

    expect(result.some((item) => item.type === 'bullish_engulfing')).toBe(true);
  });

  test('detects bearish engulfing', () => {
    const candles = [
      { i: 0, o: 8, h: 10.5, l: 7.5, c: 10 },
      { i: 1, o: 10.2, h: 10.5, l: 7.5, c: 7.8 },
    ];

    const result = detectCandlestickPatterns(candles);

    expect(result.some((item) => item.type === 'bearish_engulfing')).toBe(true);
  });

  test('detects a hammer', () => {
    const candles = [
      { i: 0, o: 10, h: 10.3, l: 8.5, c: 10.2 },
    ];

    const result = detectCandlestickPatterns(candles);

    expect(result.some((item) => item.type === 'hammer')).toBe(true);
  });

  test('ignores invalid OHLC candles', () => {
    const candles = [
      { i: 0, o: 10, h: 8, l: 12, c: 11 },
    ];

    expect(detectCandlestickPatterns(candles)).toEqual([]);
  });
});