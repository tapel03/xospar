// Pearson correlation of returns, from real candles. Pure functions, unit-tested.

/** Candles [{ time, close }] -> Map(time -> simple return vs the previous candle). */
export function returnsByTime(candles) {
  const sorted = [...candles].filter((k) => Number.isFinite(k.close) && k.time != null).sort((a, b) => (a.time < b.time ? -1 : 1));
  const out = new Map();
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1].close;
    if (prev) out.set(String(sorted[i].time), sorted[i].close / prev - 1);
  }
  return out;
}

/** Pearson r over the timestamps both series share. null when fewer than `minPoints` overlap. */
export function pearson(a, b, minPoints = 8) {
  const xs = []; const ys = [];
  for (const [t, x] of a) { const y = b.get(t); if (y !== undefined) { xs.push(x); ys.push(y); } }
  const n = xs.length;
  if (n < minPoints) return null;
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let sxy = 0; let sxx = 0; let syy = 0;
  for (let i = 0; i < n; i++) { const dx = xs[i] - mx; const dy = ys[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
  if (!sxx || !syy) return null;
  return Math.max(-1, Math.min(1, Math.round((sxy / Math.sqrt(sxx * syy)) * 100) / 100));
}

/** Full symmetric matrix; diagonal 1, null where there is not enough shared data. */
export function correlationMatrix(seriesList) {
  const r = seriesList.map((s) => returnsByTime(s));
  return r.map((a, i) => r.map((b, j) => (i === j ? 1 : pearson(a, b))));
}
