import { detectSwings } from '../swingDetection';

const candles = [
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

describe('detectSwings', () => {
  test('detects confirmed swing highs', () => {
    const result = detectSwings(candles, {
      leftBars: 1,
      rightBars: 1,
      atrMultiplier: 0,
    });

    expect(result.highs.length).toBeGreaterThanOrEqual(3);
    expect(result.highs[0].price).toBe(15);
  });

  test('detects confirmed swing lows', () => {
    const result = detectSwings(candles, {
      leftBars: 1,
      rightBars: 1,
      atrMultiplier: 0,
    });

    expect(result.lows.length).toBeGreaterThanOrEqual(2);
    expect(result.lows[0].price).toBe(7);
  });

  test('classifies higher highs and higher lows', () => {
    const result = detectSwings(candles, {
      leftBars: 1,
      rightBars: 1,
      atrMultiplier: 0,
    });

    expect(result.highs[1].label).toBe('HH');
    expect(result.lows[1].label).toBe('HL');
  });

  test('returns empty swings when there are insufficient candles', () => {
    const result = detectSwings(candles.slice(0, 2), {
      leftBars: 2,
      rightBars: 2,
    });

    expect(result.highs).toEqual([]);
    expect(result.lows).toEqual([]);
  });
});