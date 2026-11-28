// Pulls the ```action blocks out of a model reply. Only known shapes with valid values get through,
// so the app never has to trust raw model output.
import { getAsset } from '../../../db/seeds/assets.js';

const DESTINATIONS = ['calendar', 'news', 'map', 'markets', 'journal', 'strategy', 'analytics', 'alerts', 'chart', 'trade'];
const TIMEFRAMES = ['1m', '5m', '15m', '1H', '4H', '1D', '1W'];
const LISTS = ['entry', 'exit', 'structure', 'confirmations', 'forbidden', 'psych', 'indicators'];
const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const list = (v, n = 8) => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).map((x) => str(x, 160)).filter(Boolean).slice(0, n);

function clean(a) {
  if (a?.type === 'open') {
    if (!DESTINATIONS.includes(a.to)) return null;
    const out = { type: 'open', to: a.to, label: str(a.label, 48) || 'Open' };
    if (a.to === 'chart') { if (!getAsset(String(a.sym))) return null; out.sym = a.sym; }
    if (a.to === 'trade') { if (!a.id) return null; out.id = str(String(a.id), 60); }
    return out;
  }
  if (a?.type === 'risk') {
    // Percent of the user's initial amount (the "risk base" in Settings), or the initial amount itself.
    const pct = (v, max) => { const n = Number(v); return Number.isFinite(n) && n > 0 && n <= max ? Math.round(n * 10000) / 10000 : null; };
    const base = Number(a.base);
    const out = {
      type: 'risk', scope: a.scope === 'strategy' ? 'strategy' : 'all', strategy: str(a.strategy, 60),
      tradePct: pct(a.tradePct, 25), dailyPct: pct(a.dailyPct, 50), base: Number.isFinite(base) && base > 0 && base <= 1e9 ? Math.round(base * 100) / 100 : null,
    };
    if (out.scope === 'strategy') { if (!out.strategy) return null; out.dailyPct = null; out.base = null; }   // daily loss and the initial amount belong to the whole account
    else out.strategy = '';
    return out.tradePct !== null || out.dailyPct !== null || out.base !== null ? out : null;
  }
  if (a?.type === 'strategy') {
    const out = {
      type: 'strategy', name: str(a.name, 60), markets: list(a.markets, 20).filter((m) => getAsset(m)),
      timeframes: list(a.timeframes).filter((t) => TIMEFRAMES.includes(t)), session: str(a.session, 40), risk: list(a.risk, 4).join('\n'),
    };
    for (const k of LISTS) out[k] = list(a[k]);
    // The Strategy screen groups by market type (Forex, Commodities, ...).
    out.marketTypes = [...new Set(out.markets.map((m) => getAsset(m).cat))];
    return out.name && out.markets.length && out.entry.length ? out : null;
  }
  return null;
}

export function splitActions(reply) {
  const actions = [];
  let dropped = false;
  const take = (whole, body) => {
    let parsed = null;
    try { parsed = clean(JSON.parse(body)); } catch { /* not valid JSON */ }
    if (parsed && actions.length < 4) actions.push(parsed); else dropped = true;
    return '';
  };
  let text = String(reply || '').replace(/```action\s*([\s\S]*?)```/g, take);
  // A reply cut off in the middle of a block must not show raw JSON.
  text = text.replace(/```action[\s\S]*$/, () => { dropped = true; return ''; }).replace(/\n{3,}/g, '\n\n').trim();
  if (dropped) text += `${text ? '\n\n' : ''}_One suggested item could not be prepared. Ask me to try again._`;
  return { text, actions };
}
