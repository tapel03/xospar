// The asset screen's analysis sections, all built from real data:
// - brief: structure and levels worked out from this market's own candles, plus the live calendar
// - scenarios: written on request by the AI (the backend tries each configured provider in turn)
// - my edge: the user's own strategies checked against this market
// - correlations: from /v1/correlation (real candle returns)
// - sentiment: the news-based market mood from /v1/mood
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text } from 'react-native';
import { signed } from '../../../components/ui';
import { W, WText, WLabel, WButton, WChip, WPanel, WTag, WRow, WBar, WCheckRow, WNote, WEmpty } from '../../../components/sheet/WhiteSheet';
import { parseMarkdown, parseInline } from '../../chat/markdown';
import { aiApi } from '../../chat/aiApi';
import { marketsApi } from '../marketsApi';
import { assetBy, fmtPrice } from '../../../data/assets';
import { useStore } from '../../../app/store';
import { useEconomicCalendar } from '../../calendar/hooks/useEconomicCalendar';
import { evaluateTrade, currenciesOf } from '../../strategy/tradeChecks';
import { riskLimitFor } from '../../trading/risk';
import { friendlyError } from '../../../utils/errorMessages';
import { featureFlags } from '../../../app/config';

/** The AI's written text in the white style: headings, paragraphs, bullets, numbered steps and notes. */
const Inline = ({ text }) => parseInline(text).map((r, i) => (
  <Text key={i} style={[r.bold && { fontWeight: '800' }, r.italic && { fontStyle: 'italic' }]}>{r.text}</Text>
));
function LightBlock({ b }) {
  if (b.type === 'heading') return <Text style={{ color: W.ink, fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 4 }}><Inline text={b.text} /></Text>;
  if (b.type === 'rule') return <View style={{ height: 1, backgroundColor: W.line }} />;
  if (b.type === 'bullets' || b.type === 'steps') {
    return (
      <View style={{ gap: 8 }}>
        {b.items.map((x, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
            {b.type === 'steps'
              ? <View style={{ width: 22, height: 22, borderRadius: 7, backgroundColor: W.soft, borderWidth: 1, borderColor: W.line, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: W.ink, fontSize: 11, fontWeight: '800' }}>{i + 1}</Text></View>
              : <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: W.muted, marginTop: 8 }} />}
            <Text style={{ flex: 1, color: W.ink, fontSize: 14, lineHeight: 20 }}><Inline text={x} /></Text>
          </View>
        ))}
      </View>
    );
  }
  if (b.type === 'callout') {
    const warn = b.tone === 'warning';
    return (
      <View style={{ borderWidth: 1, borderRadius: 14, padding: 12, gap: 8, borderColor: warn ? W.red : W.line, backgroundColor: warn ? '#FDECEA' : W.soft }}>
        {b.title ? <Text style={{ color: warn ? W.red : W.ink, fontSize: 12, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6 }}><Inline text={b.title} /></Text> : null}
        {b.blocks.map((x, i) => <LightBlock key={i} b={x} />)}
      </View>
    );
  }
  if (b.type === 'table') {
    return (
      <View style={{ borderWidth: 1, borderColor: W.line, borderRadius: 12, overflow: 'hidden' }}>
        {[b.header, ...b.rows].map((row, i) => (
          <View key={i} style={{ flexDirection: 'row', borderTopWidth: i ? 1 : 0, borderTopColor: W.line, backgroundColor: i ? W.bg : W.soft }}>
            {row.map((v, k) => <Text key={k} style={{ flex: 1, padding: 8, color: i ? W.ink : W.muted, fontSize: 12.5, fontWeight: i ? '400' : '700' }}>{String(v).replace(/\*\*/g, '')}</Text>)}
          </View>
        ))}
      </View>
    );
  }
  if (b.type === 'chart') return null;
  return <Text style={{ color: W.ink, fontSize: 14, lineHeight: 20 }}><Inline text={b.text} /></Text>;
}
function LightText({ text }) {
  return <View style={{ gap: 12 }}>{parseMarkdown(text).map((b, i) => <LightBlock key={i} b={b} />)}</View>;
}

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
      <WPanel>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <WText size={18} bold>Market brief</WText>
          <WTag label={`From ${tf} candles`} />
        </View>
        {brief ? (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 24, marginTop: 4 }}>
              <View><WText size={12} muted>Structure</WText><WText size={15} bold>{brief.structure}</WText></View>
              <View><WText size={12} muted>Last 20 candles</WText><WText size={15} bold style={{ color: brief.move >= 0 ? W.green : W.red }}>{brief.move >= 0 ? '▲ ' : '▼ '}{signed(brief.move, 2, '%')}</WText></View>
              <View><WText size={12} muted>Event risk (48h)</WText><WText size={15} bold>{coming.some((e) => e.impact === 'High') ? '⚠ High' : coming.length ? 'Medium' : 'Low'}</WText></View>
            </View>
            <View style={{ marginTop: 8, gap: 8 }}>
              <WRow k="Resistance" v={brief.resistance.length ? brief.resistance.map(fp).join(', ') : `None above; range high ${fp(brief.hi)}`} mono />
              <WRow k="Support" v={brief.support.length ? brief.support.map(fp).join(', ') : `None below; range low ${fp(brief.lo)}`} mono />
              <WRow k="Avg candle range" v={fp(brief.atr)} mono />
            </View>
          </>
        ) : (
          <WText size={13} muted>Not enough candle data for {sym} on this timeframe to work out structure and levels.</WText>
        )}
        {coming.length ? (
          <View style={{ marginTop: 6, gap: 4 }}>
            <WText size={12} muted bold>Coming up</WText>
            {coming.slice(0, 4).map((e) => <WText key={e.id} size={13}>{e.day} {e.time} · {e.label} ({e.ccy}, {e.impact.toLowerCase()})</WText>)}
          </View>
        ) : null}
      </WPanel>
      <WPanel>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <WText size={18} bold>Scenarios</WText>
          <WTag label="AI" />
        </View>
        {ai.text ? <LightText text={ai.text} /> : null}
        {ai.error ? <WText size={13} muted>{ai.error}</WText> : null}
        {!ai.text ? <WText size={13} muted>The AI writes bullish, bearish and neutral scenarios from the levels and events above.</WText> : null}
        <View style={{ flexDirection: 'row', marginTop: 4 }}>
          <WButton label={ai.loading ? 'Writing…' : ai.text ? 'Write again' : 'Write scenarios'} onPress={ai.loading ? undefined : askAi} />
        </View>
      </WPanel>
      <WNote>Scenarios describe what would need to happen, not what will happen. Analysis for education, not financial advice.</WNote>
    </View>
  );
}

/* ---------------- My edge ---------------- */
export function MyEdge({ sym }) {
  const { strategies, settings, positions, trades } = useStore();
  const { events } = useEconomicCalendar();
  const [sid, setSid] = useState((strategies.find((x) => (x.markets || []).includes(sym)) || strategies[0] || {}).id);
  const s = strategies.find((x) => x.id === sid) || strategies[0];
  if (!s) return <WEmpty title="No strategy yet" body="Write a strategy on the Strategy / Edge page to check this market against your own rules." />;
  const { checks } = evaluateTrade({ asset: sym, strategy: s.name, setup: (s.setups || [])[0], risk: riskLimitFor(settings, strategies, s.name) }, { strategies, settings, events, positions, trades });
  const auto = checks.filter((x) => ['Strategy', 'Upcoming event', 'Correlation', 'Exposure'].includes(x.key));
  const fails = auto.filter((x) => x.status === 'fail').length;
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{strategies.map((x) => <WChip key={x.id} label={x.name} on={s.id === x.id} onPress={() => setSid(x.id)} />)}</View>
      <WPanel style={{ gap: 4 }}>
        <WText size={18} bold>Does {sym} fit {s.name} right now?</WText>
        <View style={{ marginTop: 4 }}>
          {auto.map((x, i) => <WCheckRow key={x.key} status={x.status} label={x.key} detail={x.detail} last={i === auto.length - 1 && !s.session} />)}
          {s.session ? <WCheckRow status="info" label="Session" detail={s.session} last /> : null}
        </View>
        {(s.conditions || []).length ? (
          <>
            <WLabel style={{ marginTop: 10, color: W.muted }}>Your entry conditions — check these on the chart</WLabel>
            {(s.conditions || []).map((cond, i, arr) => <WCheckRow key={cond} status="info" label={cond} last={i === arr.length - 1 && !(s.invalid || []).length} />)}
          </>
        ) : null}
        {(s.invalid || []).length ? (
          <>
            <WLabel style={{ marginTop: 10, color: W.muted }}>Stay out if</WLabel>
            {s.invalid.map((x, i) => <WCheckRow key={x} status="info" label={x} last={i === s.invalid.length - 1} />)}
          </>
        ) : null}
        <WText size={13} bold style={{ marginTop: 10 }}>{fails ? `${fails} of your rules rule this out right now.` : 'Nothing in your rules rules this out. Confirm your entry conditions on the chart.'}</WText>
      </WPanel>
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
  const note = (text) => (
    <WPanel>
      <WText size={18} bold>{sym} correlations</WText>
      <WText size={13} muted>{text}</WText>
    </WPanel>
  );
  if (data.status !== 'ready') {
    return note(data.status === 'building' ? `Working out correlations from live prices… ${data.progress || 0}%`
      : data.status === 'error' ? data.error
      : data.status === 'off' ? 'Correlations need the backend.'
      : 'Loading…');
  }
  const idx = data.symbols.indexOf(key);
  if (!(data.available || []).some(Boolean)) return note("Price history is not available right now, so correlations can't be worked out.");
  if (idx < 0) return note(`Correlations are worked out for the major forex pairs, gold, silver and the dollar index. ${sym} is not one of them.`);
  const rows = data.symbols.map((s2, j) => ({ s2, v: data.matrix[idx][j], j })).filter((r) => r.j !== idx && Number.isFinite(r.v)).sort((x, y) => Math.abs(y.v) - Math.abs(x.v));
  return (
    <WPanel>
      <WText size={18} bold>{data.symbols[idx]} correlations, 30 days</WText>
      {!rows.length ? <WText size={13} muted>Not enough price history for {sym} yet.</WText> : null}
      <View style={{ marginTop: 6, gap: 12 }}>
        {rows.map(({ s2, v }) => (
          <View key={s2} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <WText size={13} bold style={{ width: 80 }}>{s2}</WText>
            <WBar value={Math.abs(v)} max={1} style={{ flex: 1 }} dashed={v < 0} />
            <WText size={13} style={{ width: 52, textAlign: 'right' }}>{signed(v)}</WText>
          </View>
        ))}
      </View>
      <WNote style={{ marginTop: 6 }}>From daily returns over the last 30 days. Solid bars move together; dashed bars move opposite.</WNote>
    </WPanel>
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
    <WPanel>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <WText size={18} bold>Market mood</WText>
        <WTag label="From the news feed" />
      </View>
      {!mood ? <WText size={13} muted>{err || 'Loading…'}</WText> : (
        <>
          <WText size={16} bold>{mood.mood}</WText>
          {mood.description ? <WText size={13} muted>{mood.description}</WText> : null}
          <View style={{ marginTop: 6, gap: 12 }}>
            {(mood.metrics || []).map((m) => (
              <View key={m.label} style={{ gap: 6 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><WText size={13}>{m.label}</WText><WText size={13} muted>{m.value}</WText></View>
                <WBar value={m.value} />
              </View>
            ))}
          </View>
          <WNote style={{ marginTop: 6 }}>Scored from the tone and themes of recent market headlines. It is not positioning data.</WNote>
        </>
      )}
    </WPanel>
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