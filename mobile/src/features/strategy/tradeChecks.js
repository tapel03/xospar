// Checks a trade (planned or logged) against the user's own data: their written strategies, their
// risk settings, their open positions, their journal history and the real economic calendar.
// Nothing here is invented: when the data for a check is missing the check says so.
import { findAsset } from '../../data/assets';
import { riskLimitFor } from '../trading/risk';

const CCY_RE = /^([A-Z]{3})\/([A-Z]{3})$/;
/** Currencies an instrument moves with. EUR/USD -> [EUR, USD]; XAU/USD -> [USD]; US500 -> [USD]. */
export function currenciesOf(sym) {
  const s = String(sym || '').toUpperCase();
  const m = CCY_RE.exec(s);
  if (m) return [m[1], m[2]].filter((c) => !['XAU', 'XAG', 'XPT', 'XPD', 'XCU', 'BTC', 'ETH'].includes(c));
  if (/^(US500|NAS100|US30|US2000|WTI|DXY)$/.test(s) || s.endsWith('/USD')) return ['USD'];
  if (/^(GER40|FRA40)$/.test(s)) return ['EUR'];
  if (s === 'UK100') return ['GBP'];
  if (s === 'JPN225') return ['JPY'];
  return [];
}

const affects = (e, sym) => (Array.isArray(e.affects) && e.affects.includes(sym)) || currenciesOf(sym).includes(e.ccy || e.tag);
const isClosed = (t) => !(t.status === 'open' || String(t.date || '').includes('open'));
const avg = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
const r2 = (x) => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(2)}R`;
const mins = (ms) => { const m = Math.round(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`; };

/** The strategy a draft refers to, or the user's first active one. Null if they have none. */
export function strategyFor(name, strategies = []) {
  return strategies.find((x) => x.name === name) || strategies.find((x) => x.status === 'Active') || strategies[0] || null;
}

/**
 * @param d        { asset, strategy, setup, risk, dir }
 * @param ctx      { strategies, settings, events (economic calendar, with ts), positions, trades, now, excludeId }
 * @returns        { checks: [{ key, q, status: 'pass'|'warn'|'fail', detail }], s, setup, asset, risk }
 */
export function evaluateTrade(d = {}, ctx = {}) {
  const { strategies = [], settings = {}, events = null, positions = [], trades = [], now = Date.now(), excludeId = null } = ctx;
  const maxPositions = Number(settings.maxPositions) || 3;
  const maxCorrelated = Number(settings.maxCorrelated) || 2;
  const s = strategyFor(d.strategy, strategies);
  const maxRisk = riskLimitFor(settings, strategies, s && s.name);   // the strategy's own limit if it has one
  const ownLimit = !!s && Number(s.riskPct) > 0;
  const asset = d.asset || (s && s.markets && s.markets[0]) || 'EUR/USD';
  const setup = d.setup || (s && s.setups && s.setups[0]) || '';
  const risk = parseFloat(d.risk ?? maxRisk);
  const checks = [];

  // 1. Strategy fit
  if (!s) {
    checks.push({ key: 'Strategy', q: 'Does this setup match my strategy?', status: 'warn', detail: 'You have not written a strategy yet, so there are no rules to check against. Add one under Strategy / Edge.' });
  } else {
    const setups = s.setups || []; const markets = s.markets || [];
    const setupOk = !setups.length || setups.includes(setup);
    const marketOk = !markets.length || markets.includes(asset);
    checks.push({
      key: 'Strategy', q: 'Does this setup match my strategy?', status: setupOk && marketOk ? 'pass' : 'fail',
      detail: !setupOk ? `${setup || 'This setup'} is not in ${s.name} (allowed: ${setups.join(', ')}).`
        : !marketOk ? `${asset} is not one of ${s.name}'s markets (${markets.join(', ')}).`
        : `${setup || 'The setup'} on ${asset} is part of ${s.name}.`,
    });
  }

  // 2. Risk
  checks.push({
    key: 'Risk', q: 'Is risk within my rules?', status: Number.isFinite(risk) && risk <= maxRisk ? 'pass' : 'fail',
    detail: Number.isFinite(risk) ? `${risk}% planned vs your ${maxRisk}% maximum${ownLimit ? ` for ${s.name}` : ''}.` : 'No risk percentage entered.',
  });

  // 3. Scheduled releases (real calendar)
  if (!Array.isArray(events) || !events.length) {
    checks.push({ key: 'Upcoming event', q: 'Are there major upcoming events?', status: 'warn', detail: 'The economic calendar is not available right now, so upcoming releases could not be checked.' });
  } else {
    const soon = events.filter((e) => e.ts && e.ts >= now - 15 * 60000 && e.ts <= now + 60 * 60000 && ['High', 'Medium'].includes(e.impact) && affects(e, asset))
      .sort((a, b) => a.ts - b.ts);
    const high = soon.find((e) => e.impact === 'High');
    const first = high || soon[0];
    checks.push({
      key: 'Upcoming event', q: 'Are there major upcoming events?', status: high ? 'fail' : soon.length ? 'warn' : 'pass',
      detail: first
        ? `${first.label} (${first.ccy || first.tag}, ${first.impact.toLowerCase()} impact) ${first.ts > now ? `in ${mins(first.ts - now)}` : 'just released'}.`
        : `No high or medium impact release for ${asset} in the next hour.`,
    });
  }

  // 4. Correlation / currency overlap with open positions
  const mine = currenciesOf(asset);
  const open = positions.filter((p) => p.tradeId !== excludeId);
  const overlap = open.filter((p) => currenciesOf(p.asset || p.sym).some((c) => mine.includes(c)));
  checks.push({
    key: 'Correlation', q: 'Is it correlated with an open position?',
    status: overlap.length >= maxCorrelated ? 'fail' : overlap.length ? 'warn' : 'pass',
    detail: !open.length ? 'No open positions.'
      : overlap.length ? `Shares a currency with ${overlap.map((p) => p.asset || p.sym).join(', ')} (your limit is ${maxCorrelated} related positions).`
      : `None of your ${open.length} open position${open.length === 1 ? '' : 's'} share a currency with ${asset}.`,
  });

  // 5. Exposure
  checks.push({
    key: 'Exposure', q: 'Am I overexposed?', status: open.length + 1 > maxPositions ? 'fail' : 'pass',
    detail: `This would be position ${open.length + 1} of your ${maxPositions} maximum.`,
  });

  // 6 + 7. Journal history for this setup
  const past = trades.filter((t) => t.id !== excludeId && isClosed(t) && Number.isFinite(Number(t.r)) && (!setup || t.setup === setup));
  const sameAsset = past.filter((t) => t.asset === asset);
  const losers = past.filter((t) => Number(t.r) < 0);
  if (past.length < 3) {
    checks.push({ key: 'History', q: 'How has this setup done for me before?', status: 'warn', detail: `Only ${past.length} closed ${setup || 'similar'} trade${past.length === 1 ? '' : 's'} in your journal. Not enough to judge yet.` });
  } else {
    const a = avg(past.map((t) => Number(t.r)));
    checks.push({
      key: 'History', q: 'How has this setup done for me before?', status: a < 0 ? 'fail' : a < 0.2 ? 'warn' : 'pass',
      detail: `${past.length} closed ${setup} trades: ${past.length - losers.length} won, average ${r2(a)}${sameAsset.length ? ` (${sameAsset.length} on ${asset}, average ${r2(avg(sameAsset.map((t) => Number(t.r))))})` : ''}.`,
    });
  }

  return { checks, s, setup, asset, risk };
}

/** Plain-language verdict for a set of checks. */
export function summarize(checks) {
  const fails = checks.filter((x) => x.status === 'fail');
  const warns = checks.filter((x) => x.status === 'warn');
  const verdict = fails.length ? 'Not aligned with your edge' : warns.length ? 'Aligned, with cautions' : 'Fully aligned with your edge';
  const advice = fails.length
    ? `This trade conflicts with: ${fails.map((x) => x.key.toLowerCase()).join(', ')}. If you take it, it will be logged as off-edge so it does not distort your strategy statistics.`
    : warns.length
      ? `The setup fits your rules. Watch: ${warns.map((x) => x.detail.replace(/\.$/, '')).join('; ')}.`
      : 'Every check passed against your own rules and history.';
  return { fails: fails.length, warns: warns.length, verdict, advice };
}

export const knownAsset = (sym) => Boolean(findAsset(sym));
