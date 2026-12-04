// The asset screen's analysis sections, all built from real data:
// - brief: structure and levels worked out from this market's own candles, plus the live calendar
// - scenarios: written on request by the AI (the backend tries each configured provider in turn)
// - my edge: the user's own strategies checked against this market
// - correlations: from /v1/correlation (real candle returns)
// - sentiment: the news-based market mood from /v1/mood
import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { T, Card, Row, Button, AITag, CheckRow, Disclaimer, Chip, Bar, Empty, signed } from '../../../components/ui';
import { KV } from '../../../components/domain';
import RichText from '../../chat/components/RichText';
import { aiApi } from '../../chat/aiApi';
import { marketsApi } from '../marketsApi';
import { assetBy, fmtPrice } from '../../../data/assets';
import { useStore } from '../../../app/store';
import { useEconomicCalendar } from '../../calendar/hooks/useEconomicCalendar';
import { evaluateTrade, currenciesOf } from '../../strategy/tradeChecks';
import { riskLimitFor } from '../../trading/risk';
import { friendlyError } from '../../../utils/errorMessages';
import { featureFlags } from '../../../app/config';

const sma = (xs, n) => (xs.length >= n ? xs.slice(-n).reduce((s, x) => s + x, 0) / n : null);

/** Structure and swing levels from candles ({ o, h, l, c }). Null if there are too few candles. */
export function computeBrief(candles) {
  const list = (candles || []).filter((k) => Number.isFinite(k.c));
  if (list.length < 20) return null;
  const closes = list.map((k) => k.c);
  const last = closes[closes.length - 1];
  const fast = sma(closes, 20); const slow = sma(closes, Math.min(50, closes.length));
  const first = closes[Math.max(0, closes.length - 20)];
  const move = ((last - first) / first) * 100;
  const structure = fast > slow && last > fast ? 'Trending up' : fast < slow && last < fast ? 'Trending down' : 'Ranging';
  // Swing points: a high (low) higher (lower) than the two candles either side.
  const highs = []; const lows = [];
  for (let i = 2; i < list.length - 2; i++) {
    const k = list[i];
    if (k.h >= list[i - 1].h && k.h >= list[i - 2].h && k.h >= list[i + 1].h && k.h >= list[i + 2].h) highs.push(k.h);
    if (k.l <= list[i - 1].l && k.l <= list[i - 2].l && k.l <= list[i + 1].l && k.l <= list[i + 2].l) lows.push(k.l);
  }
  const above = [...new Set(highs.filter((h) => h > last))].sort((a, b) => a - b).slice(0, 2);
  const below = [...new Set(lows.filter((l) => l < last))].sort((a, b) => b - a).slice(0, 2);
  const hi = Math.max(...list.map((k) => k.h)); const lo = Math.min(...list.map((k) => k.l));
  const ranges = list.slice(-14).map((k) => k.h - k.l);
  const atr = ranges.reduce((s, x) => s + x, 0) / ranges.length;
  return { last, structure, move, resistance: above, support: below, hi, lo, atr, count: list.length };
}

function eventsFor(sym, events, hours = 48) {
  const now = Date.now();
  const ccys = currenciesOf(sym);
  return (events || []).filter((e) => e.ts >= now - 30 * 60000 && e.ts <= now + hours * 3600000 && ['High', 'Medium'].includes(e.impact)
    && ((e.affects || []).includes(sym) || ccys.includes(e.ccy || e.tag))).sort((a, b) => a.ts - b.ts);
}

/* ---------------- AI brief ---------------- */
export function AIBrief({ sym, candles, tf }) {
  const a = assetBy(sym);
  const { events } = useEconomicCalendar();
  const brief = useMemo(() => computeBrief(candles), [candles]);
  const coming = useMemo(() => eventsFor(sym, events), [sym, events]);
  const [ai, setAi] = useState({ loading: false, text: '', error: '' });
  useEffect(() => { setAi({ loading: false, text: '', error: '' }); }, [sym]);

  const fp = (p) => fmtPrice(sym, p);
  const askAi = () => {
    if (!featureFlags.useBackend) { setAi({ loading: false, text: '', error: 'The AI needs the backend, and it is switched off in this build.' }); return; }
    setAi({ loading: true, text: '', error: '' });
    const facts = [
      `Market: ${sym} (${a.name}). Timeframe ${tf}.`,
      Number.isFinite(a.price) ? `Live price ${fp(a.price)}${Number.isFinite(a.chg) ? `, ${signed(a.chg, 2, '%')} today` : ''}.` : '',
      brief ? `From the last ${brief.count} candles: ${brief.structure.toLowerCase()}, ${signed(brief.move, 2, '%')} over 20 candles, range ${fp(brief.lo)}–${fp(brief.hi)}, average candle range ${fp(brief.atr)}.` : 'No candle data available.',
      brief?.resistance.length ? `Swing highs above: ${brief.resistance.map(fp).join(', ')}.` : '',
      brief?.support.length ? `Swing lows below: ${brief.support.map(fp).join(', ')}.` : '',
      coming.length ? `Scheduled releases in the next 48h: ${coming.slice(0, 4).map((e) => `${e.label} (${e.ccy}, ${e.impact}, ${e.day} ${e.time})`).join('; ')}.` : 'No high or medium impact releases for this market in the next 48 hours.',
    ].filter(Boolean).join('\n');
    aiApi.chat({
      persona: 'asset', context: { symbol: sym },
      messages: [{ role: 'user', text: `${facts}\n\nUsing only these facts, write three short scenarios for ${sym}: bullish, bearish and neutral. For each give the conditions, the invalidation level and the main risk. Education only, no trade recommendation.` }],
    }).then((r) => setAi({ loading: false, text: r.reply, error: '' }))
      .catch((err) => setAi({ loading: false, text: '', error: friendlyError(err, 'ai') }));
  };

  return (
    <View style={{ gap: 12 }}>
      <Card ai>
        <Row style={{ justifyContent: 'space-between' }}><T v="h2">Market brief</T><AITag label={`From ${tf} candles`} /></Row>
        {brief ? (
          <>
            <Row style={{ flexWrap: 'wrap', marginTop: 12 }} gap={24}>
              <View><T v="caption" muted>Structure</T><T v="h3">{brief.structure}</T></View>
              <View><T v="caption" muted>Last 20 candles</T><T v="h3">{brief.move >= 0 ? '▲ ' : '▼ '}{signed(brief.move, 2, '%')}</T></View>
              <View><T v="caption" muted>Event risk (48h)</T><T v="h3">{coming.some((e) => e.impact === 'High') ? '⚠ High' : coming.length ? 'Medium' : 'Low'}</T></View>
            </Row>
            <View style={{ marginTop: 16, gap: 8 }}>
              <KV k="Resistance" v={brief.resistance.length ? brief.resistance.map(fp).join(', ') : `None above; range high ${fp(brief.hi)}`} mono />
              <KV k="Support" v={brief.support.length ? brief.support.map(fp).join(', ') : `None below; range low ${fp(brief.lo)}`} mono />
              <KV k="Avg candle range" v={fp(brief.atr)} mono />
            </View>
          </>
        ) : (
          <T v="small" muted style={{ marginTop: 8 }}>Not enough candle data for {sym} on this timeframe to work out structure and levels.</T>
        )}
        {coming.length ? (
          <View style={{ marginTop: 12, gap: 4 }}>
            <T v="caption" muted>Coming up</T>
            {coming.slice(0, 4).map((e) => <T key={e.id} v="small">{e.day} {e.time} · {e.label} ({e.ccy}, {e.impact.toLowerCase()})</T>)}
          </View>
        ) : null}
      </Card>
      <Card>
        <Row style={{ justifyContent: 'space-between' }}><T v="h2">Scenarios</T><AITag /></Row>
        {ai.text ? <View style={{ marginTop: 8 }}><RichText text={ai.text} /></View> : null}
        {ai.error ? <T v="small" muted style={{ marginTop: 8 }}>{ai.error}</T> : null}
        {!ai.text ? <T v="small" muted style={{ marginTop: 8 }}>The AI writes bullish, bearish and neutral scenarios from the levels and events above.</T> : null}
        <Row style={{ marginTop: 12 }}>
          <Button small icon="cpu" label={ai.loading ? 'Writing…' : ai.text ? 'Write again' : 'Write scenarios'} onPress={ai.loading ? undefined : askAi} />
        </Row>
      </Card>
      <Disclaimer>Scenarios describe what would need to happen, not what will happen. Analysis for education, not financial advice.</Disclaimer>
    </View>
  );
}

/* ---------------- My edge ---------------- */
export function MyEdge({ sym }) {
  const { strategies, settings, positions, trades } = useStore();
  const { events } = useEconomicCalendar();
  const [sid, setSid] = useState((strategies.find((x) => (x.markets || []).includes(sym)) || strategies[0] || {}).id);
  const s = strategies.find((x) => x.id === sid) || strategies[0];
  if (!s) return <Empty icon="layers" title="No strategy yet" body="Write a strategy on the Strategy / Edge page to check this market against your own rules." />;
  const { checks } = evaluateTrade({ asset: sym, strategy: s.name, setup: (s.setups || [])[0], risk: riskLimitFor(settings, strategies, s.name) }, { strategies, settings, events, positions, trades });
  const auto = checks.filter((x) => ['Strategy', 'Upcoming event', 'Correlation', 'Exposure'].includes(x.key));
  const fails = auto.filter((x) => x.status === 'fail').length;
  return (
    <View style={{ gap: 12 }}>
      <Row style={{ flexWrap: 'wrap' }}>{strategies.map((x) => <Chip key={x.id} label={x.name} on={s.id === x.id} onPress={() => setSid(x.id)} />)}</Row>
      <Card>
        <T v="h2">Does {sym} fit {s.name} right now?</T>
        <View style={{ marginTop: 8 }}>
          {auto.map((x) => <CheckRow key={x.key} status={x.status} label={x.key} detail={x.detail} />)}
          {s.session ? <CheckRow status="info" label="Session" detail={s.session} /> : null}
        </View>
        {(s.conditions || []).length ? (
          <>
            <T v="label" muted style={{ marginTop: 12 }}>Your entry conditions — check these on the chart</T>
            {(s.conditions || []).map((cond, i, arr) => <CheckRow key={cond} status="info" label={cond} last={i === arr.length - 1 && !(s.invalid || []).length} />)}
          </>
        ) : null}
        {(s.invalid || []).length ? (
          <>
            <T v="label" muted style={{ marginTop: 12 }}>Stay out if</T>
            {s.invalid.map((x, i) => <CheckRow key={x} status="info" label={x} last={i === s.invalid.length - 1} />)}
          </>
        ) : null}
        <T v="small" style={{ marginTop: 12 }} bold>{fails ? `${fails} of your rules rule this out right now.` : 'Nothing in your rules rules this out. Confirm your entry conditions on the chart.'}</T>
      </Card>
    </View>
  );
}

/* ---------------- Correlations ---------------- */
export function useCorrelation(period = '30D') {
  const [state, setState] = useState({ status: 'loading' });
  useEffect(() => {
    if (!featureFlags.useBackend) { setState({ status: 'off' }); return undefined; }
    let live = true; let timer = null; let tries = 0;
    const load = () => marketsApi.correlation(period).then((r) => {
      if (!live) return;
      setState(r);
      if (r.status === 'building' && tries++ < 240) timer = setTimeout(load, 5000);
    }).catch((err) => { if (live) setState({ status: 'error', error: friendlyError(err) }); });
    load();
    return () => { live = false; clearTimeout(timer); };
  }, [period]);
  return state;
}

export function Correlations({ sym }) {
  const data = useCorrelation('30D');
  const key = sym.replace('/', '').replace('XAGUSD', 'SILVER');
  if (data.status !== 'ready') {
    return (
      <Card>
        <T v="h2">{sym} correlations</T>
        <T v="small" muted style={{ marginTop: 8 }}>
          {data.status === 'building' ? `Working out correlations from live prices… ${data.progress || 0}%`
            : data.status === 'error' ? data.error
            : data.status === 'off' ? 'Correlations need the backend.'
            : 'Loading…'}
        </T>
      </Card>
    );
  }
  const idx = data.symbols.indexOf(key);
  if (!(data.available || []).some(Boolean)) return <Card><T v="h2">{sym} correlations</T><T v="small" muted style={{ marginTop: 8 }}>Price history is not available right now, so correlations can't be worked out.</T></Card>;
  if (idx < 0) return <Card><T v="h2">{sym} correlations</T><T v="small" muted style={{ marginTop: 8 }}>Correlations are worked out for the major forex pairs, gold, silver and the dollar index. {sym} is not one of them.</T></Card>;
  const rows = data.symbols.map((s2, j) => ({ s2, v: data.matrix[idx][j], j })).filter((r) => r.j !== idx && Number.isFinite(r.v)).sort((x, y) => Math.abs(y.v) - Math.abs(x.v));
  return (
    <Card>
      <T v="h2">{data.symbols[idx]} correlations, 30 days</T>
      {!rows.length ? <T v="small" muted style={{ marginTop: 8 }}>Not enough price history for {sym} yet.</T> : null}
      <View style={{ marginTop: 12, gap: 10 }}>
        {rows.map(({ s2, v }) => (
          <Row key={s2} gap={12}>
            <T v="small" style={{ width: 80 }}>{s2}</T>
            <Bar value={Math.abs(v)} max={1} style={{ flex: 1 }} dashed={v < 0} />
            <T v="small" mono style={{ width: 52, textAlign: 'right' }}>{signed(v)}</T>
          </Row>
        ))}
      </View>
      <Disclaimer>From daily returns over the last 30 days. Solid bars move together; dashed bars move opposite.</Disclaimer>
    </Card>
  );
}

/* ---------------- Sentiment ---------------- */
export function Sentiment() {
  const [mood, setMood] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!featureFlags.useBackend) return undefined;
    let live = true;
    marketsApi.mood().then((m) => { if (live) { if (m && m.mood) setMood(m); else setErr('Not enough news in the last few hours to read the mood.'); } })
      .catch((e) => { if (live) setErr(friendlyError(e)); });
    return () => { live = false; };
  }, []);
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}><T v="h2">Market mood</T><AITag label="From the news feed" /></Row>
      {!mood ? <T v="small" muted style={{ marginTop: 8 }}>{err || 'Loading…'}</T> : (
        <>
          <T v="h3" style={{ marginTop: 8 }}>{mood.mood}</T>
          {mood.description ? <T v="small" muted style={{ marginTop: 4 }}>{mood.description}</T> : null}
          <View style={{ marginTop: 12, gap: 12 }}>
            {(mood.metrics || []).map((m) => (
              <View key={m.label}><Row style={{ justifyContent: 'space-between' }}><T v="small">{m.label}</T><T v="small" muted>{m.value}</T></Row><Bar value={m.value} style={{ marginTop: 6 }} /></View>
            ))}
          </View>
          <Disclaimer>Scored from the tone and themes of recent market headlines. It is not positioning data.</Disclaimer>
        </>
      )}
    </Card>
  );
}

/** Real calendar releases placed on the chart, at the candle nearest to their time. */
export function eventMarkers(candles, events, sym) {
  if (!candles?.length || !events?.length || !Number.isFinite(candles[0].time)) return [];
  const t0 = candles[0].time; const t1 = candles[candles.length - 1].time;
  const step = candles.length > 1 ? (t1 - t0) / (candles.length - 1) : 1;
  const ccys = currenciesOf(sym);
  return events
    .filter((e) => e.ts >= t0 && e.ts <= t1 + step && ['High', 'Medium'].includes(e.impact) && ((e.affects || []).includes(sym) || ccys.includes(e.ccy || e.tag)))
    .map((e, n) => {
      let i = 0; let best = Infinity;
      candles.forEach((k, j) => { const d = Math.abs(k.time - e.ts); if (d < best) { best = d; i = j; } });
      return { id: `ev${n}-${e.id}`, i, letter: 'E', title: `${e.label} (${e.ccy || e.tag})`, detail: [e.impact + ' impact', e.note].filter(Boolean).join(' · ') };
    });
}