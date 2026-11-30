// Turns this week's economic calendar into events on the map: each release is placed at the home of
// the currency's central bank / statistics office. Only real calendar releases are shown.

const PLACES = {
  USD: ['Washington, DC', 38.9, -77.04], EUR: ['Frankfurt', 50.11, 8.68], GBP: ['London', 51.51, -0.13],
  JPY: ['Tokyo', 35.68, 139.69], CAD: ['Ottawa', 45.42, -75.7], AUD: ['Sydney', -33.87, 151.21],
  NZD: ['Wellington', -41.29, 174.78], CHF: ['Bern', 46.95, 7.45], CNY: ['Beijing', 39.9, 116.4],
  ZAR: ['Pretoria', -25.75, 28.19],
};

// How each kind of release usually travels through markets (general relationships, not predictions).
const CHAINS = {
  cb: ['Rate decision or guidance', 'Rate expectations', 'Bond yields', 'Currency'],
  inflation: ['Inflation print', 'Rate expectations', 'Bond yields', 'Currency and gold'],
  jobs: ['Jobs data', 'Growth and wage outlook', 'Rate expectations', 'Currency and indices'],
  speech: ['Policymaker remarks', 'Shift in rate expectations', 'Currency'],
  energy: ['Inventory or supply data', 'Oil prices', 'Oil-linked currencies (CAD)'],
  economic: ['Data release', 'Growth outlook', 'Rate expectations', 'Currency'],
};

export function categoryOf(e) {
  const label = String(e.label || '');
  if (/crude|oil|natural gas|inventories/i.test(label)) return 'energy';
  if (e.type === 'Central Bank' || /rate decision|policy rate|monetary policy|fomc|minutes/i.test(label)) return 'cb';
  if (e.type === 'Inflation' || /cpi|ppi|pce|inflation/i.test(label)) return 'inflation';
  if (e.type === 'Employment' || /payroll|employment|unemployment|jobless|claims/i.test(label)) return 'jobs';
  if (e.type === 'Speeches' || /speaks|speech|testif/i.test(label)) return 'speech';
  return 'economic';
}

/** @param events localised calendar events (useEconomicCalendar().events) */
export function mapEventsFrom(events, now = Date.now()) {
  const list = (events || []).filter((e) => e.impact !== 'Holiday' && PLACES[e.ccy || e.tag] && e.ts >= now - 24 * 3600000 && e.ts <= now + 7 * 24 * 3600000);
  const perCity = {};
  return list.map((e) => {
    const ccy = e.ccy || e.tag;
    const [location, lat, lng] = PLACES[ccy];
    // Spread several releases from one city in a small circle so each pin can be tapped.
    const n = (perCity[ccy] = (perCity[ccy] || 0) + 1) - 1;
    const ang = n * 2.4; const r = n ? 0.8 + n * 0.15 : 0;
    const cat = categoryOf(e);
    const affected = e.affects && e.affects.length ? e.affects : [ccy];
    return {
      id: e.id, cat, title: e.label, location, lat: lat + r * Math.sin(ang), lng: lng + r * Math.cos(ang),
      time: `${e.day} ${e.time}`, ts: e.ts, severity: ['High', 'Medium', 'Low'].includes(e.impact) ? e.impact : 'Low',
      recent: Math.abs(e.ts - now) < 3 * 3600000, past: e.ts < now,
      chain: [e.label, ...CHAINS[cat].slice(1)], affected, chartSym: affected.find((s) => s.includes('/')) || 'EUR/USD',
      updates: [e.actual ? `Actual ${e.actual}` : null, e.forecast ? `Forecast ${e.forecast}` : null, e.previous ? `Previous ${e.previous}` : null].filter(Boolean),
      about: e.about || null, history: [],
    };
  });
}
