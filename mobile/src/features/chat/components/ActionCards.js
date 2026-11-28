import React from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { colors as c } from '../../../theme/tokens';
import { T, Card, Row, Chip, Button, Icon } from '../../../components/ui';
import { useStore } from '../../../app/store';
import { riskBaseOf, usd } from '../../trading/risk';

const ICONS = { calendar: 'calendar', news: 'file-text', map: 'map', markets: 'bar-chart', chart: 'bar-chart', journal: 'book-open', trade: 'book-open', strategy: 'layers', analytics: 'pie-chart', alerts: 'bell' };

/** The saved shape matches what the Strategy screen creates, so it can be edited there as usual. */
export function strategyFromDraft(d) {
  const join = (a) => (a || []).join('\n');
  const form = {
    name: d.name, types: d.marketTypes, instruments: d.markets.join(', '), tfs: d.timeframes, session: d.session, aiText: '',
    entry: join(d.entry), exit: join(d.exit), risk: d.risk, indicators: join(d.indicators), structure: join(d.structure),
    confirmations: join(d.confirmations), forbidden: join(d.forbidden), psych: join(d.psych),
  };
  const pct = /(\d+(?:\.\d+)?)\s*%/.exec(d.risk || '');
  return {
    id: `s${Date.now()}`, name: d.name, status: 'Active', setups: [], version: 'v1, drafted with the mentor', stats: { trades: 0, winRate: 0, avgR: 0 },
    markets: d.markets, marketTypes: d.marketTypes, instruments: d.markets,
    timeframes: d.timeframes.length ? d.timeframes.join(' / ') : '—', risk: pct ? `${pct[1]}%` : (d.risk || '1%').split('\n')[0],
    session: d.session || 'Any session', conditions: [...d.entry, ...(d.confirmations || [])], invalid: d.forbidden || [], rules: form, attachments: [],
  };
}

/** The strategy a risk card names: exact name first, then a close match. */
export function findStrategy(strategies, name) {
  const want = String(name || '').toLowerCase().trim();
  if (!want) return null;
  const live = (strategies || []).filter((s) => !s.deletedAt);
  return live.find((s) => String(s.name).toLowerCase() === want)
    || live.find((s) => String(s.name).toLowerCase().includes(want) || want.includes(String(s.name).toLowerCase())) || null;
}

const trim = (v) => String(Number(Number(v).toFixed(4)));

/** "I risk 5% of my initial amount": shows what will change and applies it only when the user taps Apply. */
function RiskDraft({ draft, onApply }) {
  const { settings, strategies, account } = useStore();
  const saved = riskBaseOf(settings, account.equity);
  const base = draft.base || saved;
  const strat = draft.scope === 'strategy' ? findStrategy(strategies, draft.strategy) : null;
  const missing = draft.scope === 'strategy' && !strat;
  const money = (pct) => (base ? ` (about ${usd((pct / 100) * base)})` : '');
  const nowTrade = draft.scope === 'strategy' ? (Number(strat && strat.riskPct) > 0 ? Number(strat.riskPct) : Number(settings.maxRisk)) : Number(settings.maxRisk);
  const rows = [['Applies to', draft.scope === 'strategy' ? (strat ? strat.name : `${draft.strategy} (not found)`) : 'All trades (your Settings)']];
  if (draft.tradePct != null) rows.push(['Risk per trade', `${trim(nowTrade)}% → ${trim(draft.tradePct)}%${money(draft.tradePct)}`]);
  if (draft.dailyPct != null) rows.push(['Daily loss limit', `${trim(settings.maxDailyLoss)}% → ${trim(draft.dailyPct)}%${money(draft.dailyPct)}`]);
  if (draft.base != null) rows.push(['Initial amount', `${usd(saved)} → ${usd(draft.base)}`]);
  return (
    <Card style={{ gap: 10 }}>
      <Row gap={8}><Icon name="shield" size={15} color={c.muted} /><T v="h3" style={{ flex: 1 }}>Update risk</T></Row>
      {rows.map(([k, v]) => (
        <Row key={k} gap={10} style={{ alignItems: 'flex-start' }}><T v="caption" muted style={{ width: 104 }}>{k}</T><T v="small" style={{ flex: 1 }}>{v}</T></Row>
      ))}
      {draft.scope === 'strategy' && strat && !(Number(strat.riskPct) > 0) ? <T v="caption" muted>This strategy was using the Settings limit. It will now have its own.</T> : null}
      {missing ? <T v="caption" muted>There is no strategy with that name. Check the name, or create the strategy first.</T> : null}
      {draft.applied
        ? <Button small variant="secondary" icon="check" label="Applied" disabled />
        : <Button small icon="check" label="Apply" disabled={missing} onPress={onApply} />}
    </Card>
  );
}

const SECTIONS = [['entry', 'Entry'], ['confirmations', 'Confirmations'], ['exit', 'Exit'], ['structure', 'Market structure'], ['indicators', 'Indicators'], ['forbidden', 'Forbidden'], ['psych', 'Mindset']];

function StrategyDraft({ draft, onSave }) {
  const nav = useNavigation();
  const facts = [['Markets', draft.markets.join(', ')], ['Timeframes', draft.timeframes.join(' / ') || '—'], ['Session', draft.session || 'Any'], ['Risk', draft.risk || '—']];
  return (
    <Card style={{ gap: 10 }}>
      <Row gap={8}><Icon name="layers" size={15} color={c.muted} /><T v="h3" style={{ flex: 1 }}>{draft.name}</T></Row>
      {facts.map(([k, v]) => (
        <Row key={k} gap={10} style={{ alignItems: 'flex-start' }}><T v="caption" muted style={{ width: 80 }}>{k}</T><T v="small" style={{ flex: 1 }}>{v}</T></Row>
      ))}
      {SECTIONS.map(([k, label]) => (draft[k] && draft[k].length ? (
        <View key={k} style={{ gap: 3 }}>
          <T v="label" muted>{label}</T>
          {draft[k].map((x, i) => <T key={i} v="small">• {x}</T>)}
        </View>
      ) : null))}
      {draft.saved
        ? <Button small variant="secondary" icon="check" label="Saved. Open strategies" onPress={() => nav.navigate('Main', { tab: 'strategy', ts: Date.now() })} />
        : <Button small icon="check" label="Save strategy" onPress={onSave} />}
    </Card>
  );
}

export default function ActionCards({ actions, onSaveStrategy, onApplyRisk }) {
  const nav = useNavigation();
  if (!actions || !actions.length) return null;
  const open = (a) => {
    if (a.to === 'chart') nav.navigate('AssetDetail', { sym: a.sym });
    else if (a.to === 'trade') nav.navigate('TradeDetail', { id: a.id });
    else nav.navigate('Main', { tab: a.to, ts: Date.now() });
  };
  const links = actions.filter((a) => a.type === 'open');
  return (
    <View style={{ gap: 10, marginTop: 12 }}>
      {actions.map((a, i) => (a.type === 'strategy' ? <StrategyDraft key={i} draft={a} onSave={() => onSaveStrategy(i)} />
        : a.type === 'risk' ? <RiskDraft key={i} draft={a} onApply={() => onApplyRisk && onApplyRisk(i)} /> : null))}
      {links.length ? (
        <Row style={{ flexWrap: 'wrap' }} gap={6}>{links.map((a, i) => <Chip key={i} icon={ICONS[a.to]} label={a.label} onPress={() => open(a)} />)}</Row>
      ) : null}
    </View>
  );
}
