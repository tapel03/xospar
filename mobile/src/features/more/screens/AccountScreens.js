import React, { useState } from 'react';
import { View } from 'react-native';
import { colors as c, themed } from '../../../theme/tokens';
import { Screen, PageTitle, T, Card, Row, Grid, Segmented, Toggle, Badge, Bar, Divider, AITag, CheckRow, Metric, Disclaimer, useLayout } from '../../../components/ui';
import { Frame } from '../../../navigation/Frame';
import { useStore } from '../../../app/store';

/* ---------------- Performance review ---------------- */
// Everything here is worked out from the journal for the chosen period. Nothing is pre-written.
const DAY = 86400000;
const NEGATIVE_MOODS = ['Frustrated', 'Anxious', 'Bored', 'Angry', 'Fearful', 'Greedy', 'FOMO', 'Revenge', 'Impatient', 'Overconfident'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const usd = (v) => `${v >= 0 ? '+' : '−'}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const rr = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}R`;
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const closedAtOf = (t) => Number(t.closedAt) || Number(t.openedAt) || Number(t.createdAt) || null;
const isClosed = (t) => !(t.status === 'open' || String(t.date || '').includes('open'));
const startOfWeek = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.getTime(); };

/** Best and worst group of trades by average R (groups with at least 2 trades). */
function rankBy(list, key) {
  const g = {};
  list.forEach((t) => { const k = t[key]; if (k) (g[k] ||= []).push(Number(t.r) || 0); });
  const rows = Object.entries(g).filter(([, rs]) => rs.length >= 2).map(([k, rs]) => ({ k, n: rs.length, avgR: avg(rs) })).sort((x, y) => y.avgR - x.avgR);
  return { best: rows[0] || null, worst: rows.length > 1 ? rows[rows.length - 1] : null };
}

export function buildReview(trades, settings, period, now = Date.now()) {
  const from = period === 'Week' ? startOfWeek(now) : new Date(new Date(now).getFullYear(), new Date(now).getMonth(), 1).getTime();
  const list = trades.filter((t) => isClosed(t) && closedAtOf(t) && closedAtOf(t) >= from && closedAtOf(t) <= now);
  const d0 = new Date(from); const d1 = new Date(now);
  const range = period === 'Week' ? `${d0.getDate()} ${MON[d0.getMonth()]} – ${d1.getDate()} ${MON[d1.getMonth()]} ${d1.getFullYear()}` : `${MON[d0.getMonth()]} ${d0.getFullYear()}`;
  const maxRisk = Number(settings.maxRisk) || 1;
  const pnl = list.reduce((x, t) => x + (Number(t.pnl) || 0), 0);
  const onEdge = list.filter((t) => t.edge === 'yes');
  const offEdge = list.filter((t) => t.edge === 'no');
  const inRisk = list.filter((t) => !Number.isFinite(Number(t.risk)) || Number(t.risk) <= (Number.isFinite(Number(t.riskLimit)) ? Number(t.riskLimit) : maxRisk));
  const moody = list.filter((t) => NEGATIVE_MOODS.includes(t.emotion));
  const setups = rankBy(list, 'setup');
  const sessions = rankBy(list, 'session');
  const well = []; const wrong = []; const recs = [];
  if (onEdge.length) well.push(`${onEdge.length} trade${onEdge.length === 1 ? '' : 's'} followed your rules, averaging ${rr(avg(onEdge.map((t) => Number(t.r) || 0)))}.`);
  if (list.length && inRisk.length === list.length) well.push(`Every trade risked ${maxRisk}% or less.`);
  if (setups.best && setups.best.avgR > 0) well.push(`${setups.best.k} was your best setup (${rr(setups.best.avgR)} over ${setups.best.n} trades).`);
  if (offEdge.length) {
    const cost = offEdge.reduce((x, t) => x + (Number(t.pnl) || 0), 0);
    wrong.push(`${offEdge.length} trade${offEdge.length === 1 ? '' : 's'} broke your rules (${usd(cost)}).`);
    if (cost < 0) recs.push(['Cut the off-edge trades', `They cost ${usd(cost)} this ${period.toLowerCase()}. Run the pre-trade check before entering.`]);
  }
  if (inRisk.length < list.length) wrong.push(`${list.length - inRisk.length} trade${list.length - inRisk.length === 1 ? '' : 's'} risked more than your ${maxRisk}% limit.`);
  if (moody.length) {
    const lost = moody.filter((t) => Number(t.pnl) < 0).length;
    wrong.push(`${moody.length} trade${moody.length === 1 ? ' was' : 's were'} logged with a negative mood; ${lost} lost.`);
    if (lost >= 2) recs.push(['Pause after a bad feeling', `${lost} of ${moody.length} trades taken while ${[...new Set(moody.map((t) => t.emotion.toLowerCase()))].join(' or ')} lost.`]);
  }
  if (setups.worst && setups.worst.avgR < 0) recs.push([`Review ${setups.worst.k}`, `It averaged ${rr(setups.worst.avgR)} over ${setups.worst.n} trades.`]);
  if (sessions.best && sessions.worst && sessions.best.avgR - sessions.worst.avgR > 0.5) recs.push([`Favour ${sessions.best.k}`, `${sessions.best.k} averaged ${rr(sessions.best.avgR)} vs ${rr(sessions.worst.avgR)} in ${sessions.worst.k}.`]);
  const emotion = moody.length ? `${moody.length} of ${list.length} trades logged as ${[...new Set(moody.map((t) => t.emotion.toLowerCase()))].join(', ')}.` : list.some((t) => t.emotion) ? 'No negative moods logged.' : 'No moods logged. Add one when you journal a trade to see patterns.';
  const sessionText = sessions.best ? `Best session: ${sessions.best.k} (${rr(sessions.best.avgR)}, ${sessions.best.n} trades).` : 'Not enough trades per session to compare.';
  // Adherence for the last five weeks.
  const progress = Array.from({ length: 5 }, (_, i) => {
    const ws = startOfWeek(now) - (4 - i) * 7 * DAY; const we = ws + 7 * DAY;
    const wk = trades.filter((t) => isClosed(t) && closedAtOf(t) >= ws && closedAtOf(t) < we);
    const d = new Date(ws);
    return { w: `${d.getDate()} ${MON[d.getMonth()]}`, a: wk.length ? Math.round((wk.filter((t) => t.edge === 'yes').length / wk.length) * 100) : null, current: i === 4 };
  });
  return {
    range, list, pnl, progress,
    adherence: list.length ? Math.round((onEdge.length / list.length) * 100) : 0,
    risk: list.length ? Math.round((inRisk.length / list.length) * 100) : 0,
    well, wrong, recs,
    best: setups.best ? `${setups.best.k} (${rr(setups.best.avgR)} avg, ${setups.best.n} trades)` : '—',
    mistake: offEdge.length ? `${[...new Set(offEdge.map((t) => t.setup).filter(Boolean))].slice(0, 2).join(', ') || 'Off-edge trades'} outside your rules (${offEdge.length} of ${list.length})` : inRisk.length < list.length ? 'Risking above your limit' : '—',
    emotion, sessionText,
  };
}

export function ReviewScreen({ navigation, route }) {
  const [period, setPeriod] = useState(route.params?.period || 'Week');
  const { settings, setSetting, account, trades } = useStore();
  const { wide } = useLayout();
  const r = buildReview(trades, settings, period);
  const ddLimit = 10; const dd = Math.abs(Number(account.drawdown) || 0);
  const base = Number(account.balance) || Number(account.equity) || 0;
  const dailyUsed = base > 0 && account.day < 0 ? (Math.abs(account.day) / base) * 100 : 0;
  const dailyRemaining = Math.max(0, settings.maxDailyLoss - dailyUsed);
  const maxRisk = Number(settings.maxRisk) || 1;
  const steps = [
    { risk: `${+(maxRisk * 0.5).toFixed(2)}%`, cond: 'Now, until 3 on-edge trades', done: true },
    { risk: `${+(maxRisk * 0.75).toFixed(2)}%`, cond: 'After 3 on-edge trades and drawdown under 3%' },
    { risk: `${maxRisk}%`, cond: `After 5 more on-edge trades at ${+(maxRisk * 0.75).toFixed(2)}%` },
  ];
  const coolingUntil = Number(settings.coolingUntil) || 0;
  const cooling = coolingUntil > Date.now();
  const List = ({ items, glyph, empty }) => (items.length ? items.map((x) => <Row key={x} style={{ alignItems: 'flex-start' }} gap={8}><T v="small" bold style={{ width: 14 }}>{glyph}</T><T v="small" style={{ flex: 1 }}>{x}</T></Row>) : <T v="small" muted>{empty}</T>);
  const col = { flexGrow: 1, flexBasis: wide ? 320 : '100%', gap: 8 };
  const maxBar = 100;

  return (
    <Frame active="analytics">
      <Screen>
        <PageTitle onBack={() => navigation.goBack()} kicker={r.range} title="Your trading review" right={<Segmented options={['Week', 'Month']} value={period} onChange={setPeriod} />} />
        {!r.list.length ? (
          <Card style={{ marginBottom: 16 }}><T v="small" muted>No closed trades this {period.toLowerCase()} yet. The review fills in from your journal as you close trades.</T></Card>
        ) : null}
        <Grid style={{ marginBottom: 16 }}>
          <Metric label="P&L" value={usd(r.pnl)} />
          <Metric label="Trades" value={`${r.list.length}`} />
          <Metric label="Strategy adherence" value={`${r.adherence}%`} sub={<Bar value={r.adherence} style={{ marginTop: 8 }} />} />
          <Metric label="Risk discipline" value={`${r.risk}%`} sub={<Bar value={r.risk} style={{ marginTop: 8 }} />} />
        </Grid>
        <Grid>
          <Card style={col}><T v="h3">✓ What went well</T><List items={r.well} glyph="✓" empty="Nothing to show yet." /></Card>
          <Card style={col}><T v="h3">✕ What went wrong</T><List items={r.wrong} glyph="✕" empty="No rule breaks found." /></Card>
          <Card style={col}><T v="caption" muted>Most profitable setup</T><T v="h3">▲ {r.best}</T><Divider style={{ marginVertical: 4 }} /><T v="caption" muted>Most common mistake</T><T v="h3">⚠ {r.mistake}</T></Card>
          <Card style={col}><T v="caption" muted>Emotional patterns</T><T v="small">{r.emotion}</T><Divider style={{ marginVertical: 4 }} /><T v="caption" muted>Sessions</T><T v="small">{r.sessionText}</T></Card>
        </Grid>

        <Card ai style={{ marginTop: 16, gap: 8 }}>
          <Row gap={8}><AITag label="From your journal" /><T v="h3">Recommendations</T></Row>
          {r.recs.length ? r.recs.map(([label, detail], i) => <CheckRow key={label} status="info" label={label} detail={detail} last={i === r.recs.length - 1} />)
            : <T v="small" muted>{r.list.length ? 'No clear problem patterns in this period. Keep following your rules.' : 'Recommendations appear once there are trades to learn from.'}</T>}
          <Disclaimer>Suggestions only. Your rules change only when you edit them.</Disclaimer>
        </Card>

        <Card style={{ marginTop: 16 }}>
          <T v="h3" style={{ marginBottom: 12 }}>Adherence over time</T>
          <Row style={{ alignItems: 'flex-end', height: 120 }} gap={12}>
            {r.progress.map((p) => (
              <View key={p.w} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
                <T v="caption" mono>{p.a === null ? '—' : `${p.a}%`}</T>
                <View style={{ width: '100%', maxWidth: 48, height: Math.max(2, ((p.a || 0) / maxBar) * 90), borderRadius: 6, backgroundColor: p.current ? 'transparent' : c.text, borderWidth: 1, borderColor: c.text, borderStyle: p.current ? 'dashed' : 'solid', opacity: p.a === null ? 0.3 : 1 }} />
                <T v="caption" muted>{p.w}</T>
              </View>
            ))}
          </Row>
        </Card>

        <Card style={{ marginTop: 16, gap: 12, borderWidth: dd >= 3 ? 2 : 1, borderColor: dd >= 3 ? c.text : c.border }}>
          <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}><T v="h2">{dd >= 3 ? '⚠ Recovery plan' : 'Risk limits'}</T>{dd >= 3 ? <Badge kind="warn" label="Drawdown period" /> : null}</Row>
          <View style={{ gap: 6 }}>
            <Row style={{ justifyContent: 'space-between' }}><T v="small" muted>Drawdown vs limit</T><T v="small" mono bold>{dd.toFixed(1)}% of {ddLimit}%</T></Row>
            <Bar value={dd} max={ddLimit} height={10} />
          </View>
          <View style={{ gap: 6 }}>
            <Row style={{ justifyContent: 'space-between' }}><T v="small" muted>Daily loss remaining today</T><T v="small" mono bold>{dailyRemaining.toFixed(1)}% of {settings.maxDailyLoss}%</T></Row>
            <Bar value={dailyRemaining} max={settings.maxDailyLoss} height={10} dashed />
          </View>
          {dd >= 3 ? (
            <>
              <T v="label" style={{ marginTop: 4 }}>Suggested risk step-down</T>
              {steps.map((x, i) => (
                <Row key={x.cond} gap={12} style={{ alignItems: 'flex-start' }}>
                  <View style={[st.ms, x.done && { backgroundColor: c.white }]}><T v="caption" bold style={{ color: x.done ? c.black : c.text }}>{i + 1}</T></View>
                  <View style={{ flex: 1 }}><T v="h3" mono>{x.risk} per trade</T><T v="small" muted>{x.cond}</T></View>
                </Row>
              ))}
            </>
          ) : null}
          <Divider />
          <Toggle label="Cooling-off mode" detail="For 24 hours, logging a new trade asks you to confirm first. Journal, charts and alerts stay available." value={cooling} onChange={(v) => setSetting('coolingUntil', v ? Date.now() + DAY : 0)} />
          {cooling ? <Badge kind="solid" glyph="✓" label={`Cooling off until ${new Date(coolingUntil).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`} /> : null}
          <Disclaimer>You set the limits. The plan is a suggestion based on your own risk settings and history.</Disclaimer>
        </Card>
      </Screen>
    </Frame>
  );
}

const st = themed(() => ({
  ms: { width: 26, height: 26, borderRadius: 13, borderWidth: 1, borderColor: c.text, alignItems: 'center', justifyContent: 'center' },
}));