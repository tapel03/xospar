import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { colors as c } from '../../../theme/tokens';
import { Frame } from '../../../navigation/Frame';
import CandleChart from '../../../components/charts/CandleChart';
import { Screen, PageTitle, T, Card, Row, Stat, CheckRow, AITag, Badge, Button, Disclaimer, Empty, money, signed, useLayout } from '../../../components/ui';
import { DirBadge, EdgeBadge } from '../../../components/domain';
import { fmtPrice, assetBy } from '../../../data/assets';
import { useAssetCandles } from '../../markets/hooks/useAssetCandles';
import { evaluateTrade } from '../../strategy/tradeChecks';
import { userApi } from '../../../services/userApi';
import { useStore } from '../../../app/store';

const RANGES = ['1m', '5m', '15m', '30m', '1H', '2H', '4H', '1D', '1W', '1M'];
const rangeFor = (tf) => { const x = String(tf || '').trim(); const hit = RANGES.find((r) => r.toLowerCase() === x.toLowerCase()); return hit || '1H'; };
const NEGATIVE_MOODS = ['Frustrated', 'Anxious', 'Bored', 'Angry', 'Fearful', 'Greedy', 'FOMO', 'Revenge', 'Impatient', 'Overconfident'];
const TITLES = {
  'valid-win': ['Valid winning trade', 'You followed your plan and the market paid you for it. Repeat the process, not the outcome.'],
  'valid-loss': ['Valid losing trade', 'You followed your rules. The loss came from the market, not from a mistake. Losses like this are part of a positive expectancy.'],
  bad: ['Trade outside your edge', 'The result is not the point: this trade broke at least one of your own rules, so it tells you nothing about your strategy.'],
};
const pad = (n) => String(n).padStart(2, '0');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const tsLabel = (ms) => { const d = new Date(ms); return `${pad(d.getDate())} ${MON[d.getMonth()]} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };

/** Review of a logged trade, from the user's strategies, risk settings and the trade's own notes. */
function reviewOf(t, { strategies, settings, trades }) {
  const { checks } = evaluateTrade({ asset: t.asset, strategy: t.strategy, setup: t.setup, risk: t.risk }, { strategies, settings, trades, excludeId: t.id, events: [] });
  const list = checks.filter((x) => ['Strategy', 'Risk', 'History'].includes(x.key));
  if (t.emotion) {
    const bad = NEGATIVE_MOODS.includes(t.emotion);
    list.push({ key: 'Emotional state', status: bad ? 'warn' : 'pass', detail: `Logged as ${String(t.emotion).toLowerCase()}.` });
  }
  if (t.stop && t.exit && t.dir) {
    const beyond = t.dir === 'Long' ? t.exit < t.stop : t.exit > t.stop;
    list.push({ key: 'Stop respected', status: beyond ? 'fail' : 'pass', detail: beyond ? 'Exit was beyond your stop, so the stop was moved or ignored.' : 'Exit was at or inside your stop.' });
  }
  const broke = list.some((x) => x.status === 'fail' && x.key !== 'History') || t.edge === 'no';
  const verdict = t.verdict && TITLES[t.verdict] ? t.verdict : broke ? 'bad' : Number(t.pnl) >= 0 ? 'valid-win' : 'valid-loss';
  return { checks: list, verdict, title: TITLES[verdict][0], body: TITLES[verdict][1] };
}

export default function TradeDetailScreen({ route, navigation }) {
  const { trades, strategies, settings, updateTrade, removeTrade, closePositions, sync } = useStore();
  const { wide } = useLayout();
  const t = trades.find((x) => x.id === route.params?.id);
  const liveCandles = useAssetCandles(t ? t.asset : 'EUR/USD', rangeFor(t && t.tf));
  const candles = liveCandles || [];

  // What happened: from the server (entry, exit and real calendar releases), or entry/exit on their own offline.
  const [serverCtx, setServerCtx] = useState(null);
  useEffect(() => {
    if (!t || sync.status !== 'live') return undefined;
    let live = true;
    userApi.tradeContext(t.id).then((r) => { if (live) setServerCtx(r.items || []); }).catch(() => {});
    return () => { live = false; };
  }, [t && t.id, sync.status]);
  if (!t) {
    return (
      <Frame active="journal">
        <Screen>
          <PageTitle onBack={() => navigation.goBack()} title="Trade not found" />
          <T muted>This trade is no longer in your journal.</T>
        </Screen>
      </Frame>
    );
  }
  const a = assetBy(t.asset);
  const isOpen = t.status === 'open' || String(t.date).includes('open');
  const rv = reviewOf(t, { strategies, settings, trades });
  const ctx = (serverCtx || [
    t.openedAt ? { ts: t.openedAt, kind: 'Entry', text: `${t.dir} ${t.asset} at ${fmtPrice(t.asset, t.entry)}.` } : null,
    t.closedAt ? { ts: t.closedAt, kind: 'Exit', text: `Closed at ${fmtPrice(t.asset, t.exit)}.` } : null,
  ].filter(Boolean)).map((e) => ({ ...e, time: e.time || (e.ts ? tsLabel(e.ts) : '') }));
  const hadRelease = ctx.some((e) => e.kind === 'Economic');
  const lines = [
    { id: 'e', price: t.entry, label: 'ENTRY', style: 'solid', weight: 1.5 },
    { id: 's', price: t.stop, label: 'STOP', style: 'dashed' },
    { id: 't', price: t.target, label: 'TARGET', style: 'dotted' },
    { id: 'x', price: t.exit, label: 'EXIT', style: 'solid', weight: 2.5 },
  ];

  const review = (
    <Card ai>
      <Row style={{ justifyContent: 'space-between' }}><T v="h2">Did this trade follow your edge?</T><AITag label="Trade review" /></Row>
      <View style={{ marginTop: 8 }}>{rv.checks.map((x, i) => <CheckRow key={x.key} status={x.status} label={x.key} detail={x.detail} last={i === rv.checks.length - 1} />)}</View>
      <View style={{ marginTop: 12, padding: 14, borderRadius: 12, borderWidth: rv.verdict === 'bad' ? 2 : 1, borderColor: rv.verdict === 'bad' ? c.text : c.borderStrong, borderStyle: rv.verdict === 'bad' ? 'dashed' : 'solid' }}>
        <T v="h3" bold>{rv.verdict === 'bad' ? '✕ ' : '✓ '}{rv.title}</T>
        <T v="small" muted style={{ marginTop: 4 }}>{rv.body}</T>
      </View>
      <Row style={{ marginTop: 12 }}><Button small variant="secondary" icon="message-square" label="Discuss with mentor" onPress={() => navigation.navigate('Main', { tab: 'mentor', prompt: `Review trade ${t.id}`, ts: Date.now() })} /></Row>
    </Card>
  );

  const happened = (
    <Card>
      <T v="h2">What happened?</T>
      <T v="small" muted style={{ marginBottom: 8 }}>{isOpen ? 'This trade is still open.' : `Your trade ${t.r < 0 ? 'lost' : 'made'} ${signed(t.r, 2, 'R')}.`} Here is the context around it.</T>
      {ctx.length === 0 ? <T v="small" muted>No timestamps were recorded for this trade.</T> : null}
      {ctx.map((e, i) => (
        <Row key={i} style={{ alignItems: 'flex-start', paddingVertical: 8 }} gap={12}>
          <View style={{ alignItems: 'center', width: 14 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, borderWidth: 1.5, borderColor: c.text, backgroundColor: e.kind === 'Entry' || e.kind === 'Exit' ? c.text : c.bg, marginTop: 4 }} />
            {i < ctx.length - 1 ? <View style={{ width: 1, flex: 1, minHeight: 28, backgroundColor: c.border }} /> : null}
          </View>
          <View style={{ flex: 1 }}>
            <T v="caption" muted><T v="caption" mono>{e.time}</T>  {e.kind}</T>
            <T v="small">{e.text}</T>
          </View>
        </Row>
      ))}
      {hadRelease ? <T v="small" bold style={{ marginTop: 8 }}>A scheduled release for this market landed during the trade.</T> : null}
      {sync.status === 'live' && !hadRelease && serverCtx ? <T v="caption" muted style={{ marginTop: 8 }}>No medium or high impact release for {t.asset} during the trade, as far as this week's calendar shows.</T> : null}
    </Card>
  );

  return (
    <Frame active="journal">
      <Screen>
        <PageTitle onBack={() => navigation.goBack()} kicker={`${t.id}, ${t.date}`} title={`${t.asset} ${t.dir.toLowerCase()}`} right={<><DirBadge dir={t.dir} /><EdgeBadge edge={t.edge} /></>} />
        <Card style={{ marginBottom: 16 }}>
          <Row style={{ flexWrap: 'wrap', gap: 20 }}>
            <Stat label="Result"><T v="h2" mono bold={t.pnl > 0}>{t.pnl > 0 ? '▲ ' : '▼ '}{money(t.pnl)}</T></Stat>
            <Stat label="R multiple" value={signed(t.r, 2, 'R')} />
            <Stat label="Entry" value={fmtPrice(t.asset, t.entry)} size="h3" />
            <Stat label="Exit" value={fmtPrice(t.asset, t.exit)} size="h3" />
            <Stat label="Stop" value={fmtPrice(t.asset, t.stop)} size="h3" />
            <Stat label="Target" value={fmtPrice(t.asset, t.target)} size="h3" />
            <Stat label="Size" value={t.size} size="h3" />
            <Stat label="Risk" value={`${t.risk}%`} size="h3" />
          </Row>
        </Card>
        <Card pad={8} style={{ marginBottom: 16 }}>
          <Row style={{ justifyContent: 'space-between', padding: 8 }}><T v="h3">{t.asset}, {rangeFor(t.tf)}</T><T v="caption" muted>Latest candles with your levels. Solid: entry and exit. Dashed: stop. Dotted: target.</T></Row>
          {candles.length ? (
            <CandleChart candles={candles} height={wide ? 360 : 280} decimals={a.dec} lines={lines.filter((l) => Number.isFinite(Number(l.price)))} zones={[]} />
          ) : (
            <View style={{ padding: 8 }}><Empty icon="bar-chart-2" title="Chart not available" body={`No candle data for ${t.asset} right now. Your levels are listed above.`} /></View>
          )}
        </Card>
        {wide ? <Row style={{ alignItems: 'flex-start', gap: 16 }}><View style={{ flex: 1 }}>{review}</View><View style={{ flex: 1 }}>{happened}</View></Row> : <View style={{ gap: 16 }}>{review}{happened}</View>}
        <Card style={{ marginTop: 16 }}>
          <T v="h2">Your notes</T>
          <Row style={{ flexWrap: 'wrap', marginTop: 8, gap: 20 }}>
            <Stat label="Strategy" value={t.strategy} size="h3" />
            <Stat label="Setup" value={t.setup} size="h3" />
            <Stat label="Session" value={t.session} size="h3" />
            <Stat label="Emotional state" value={t.emotion} size="h3" />
          </Row>
          <T v="caption" muted style={{ marginTop: 12 }}>Trade thesis</T>
          <T>{t.thesis || '—'}</T>
        </Card>
        <Row style={{ flexWrap: 'wrap', marginTop: 16 }} gap={8}>
          {t.review !== 'reviewed' ? <Button small icon="check" label="Mark reviewed" onPress={() => updateTrade(t.id, { review: 'reviewed' })} /> : <Badge kind="pass" label="Reviewed" />}
          {isOpen && sync.status === 'live' ? <Button small variant="secondary" icon="x-circle" label="Close at market" onPress={() => closePositions(t.id)} /> : null}
          <Button small variant="ghost" icon="trash-2" label="Delete trade" onPress={() => { removeTrade(t.id); navigation.goBack(); }} />
        </Row>
        <Disclaimer>AI reviews compare your trade to the rules you wrote. Edit your strategy if a rule no longer reflects how you trade.</Disclaimer>
      </Screen>
    </Frame>
  );
}
