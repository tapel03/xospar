import React from 'react';
import { View } from 'react-native';
import { Frame } from '../../../navigation/Frame';
import { Screen, PageTitle, T, Card, Row, CheckRow, AITag, Button, Disclaimer, useLayout } from '../../../components/ui';
import { evaluateTrade, summarize, strategyFor } from '../tradeChecks';
import { useEconomicCalendar } from '../../calendar/hooks/useEconomicCalendar';
import { useStore } from '../../../app/store';

export { evaluateTrade };

export default function TradeCheckScreen({ route, navigation }) {
  const { strategies, settings, positions, trades } = useStore();
  const { events } = useEconomicCalendar();
  const st = strategyFor(route.params?.draft?.strategy, strategies);
  const d = route.params?.draft || { asset: route.params?.asset || st?.markets?.[0] || 'EUR/USD', strategy: st?.name, setup: st?.setups?.[0], risk: String(settings.maxRisk ?? 1) };
  const { checks, s, asset } = evaluateTrade(d, { strategies, settings, events, positions, trades });
  const { wide } = useLayout();
  const { fails, warns, verdict, advice } = summarize(checks);
  return (
    <Frame active="journal">
      <Screen>
        <PageTitle onBack={() => navigation.goBack()} kicker={s ? `${asset}, ${s.name}` : asset} title="AI trade check" right={<AITag label="Pre-trade check" />} />
        <View style={{ flexDirection: wide ? 'row' : 'column', gap: 16, alignItems: 'flex-start' }}>
          <Card style={{ flex: 1, alignSelf: 'stretch' }}>
            <T v="h2">Trade alignment</T>
            <View style={{ marginTop: 8 }}>{checks.map((x, i) => <CheckRow key={x.key} status={x.status} label={`${x.key}`} detail={`${x.q} ${x.detail}`} last={i === checks.length - 1} />)}</View>
          </Card>
          <Card ai style={{ flex: wide ? 0.8 : undefined, alignSelf: 'stretch' }}>
            <T v="h2">{fails ? '✕ ' : warns ? '⚠ ' : '✓ '}{verdict}</T>
            <T v="small" muted style={{ marginTop: 4 }}>{checks.length - fails - warns} passed, {warns} cautions, {fails} conflicts.</T>
            <T style={{ marginTop: 12 }}>{advice}</T>
            <View style={{ gap: 8, marginTop: 16 }}>
              <Button label="Continue to trade entry" onPress={() => navigation.navigate('AddTrade', { draft: d })} />
              <Button variant="secondary" icon="message-square" label="Ask the mentor why" onPress={() => navigation.navigate('Main', { tab: 'mentor', prompt: 'Does this trade fit my edge?', ts: Date.now() })} />
            </View>
            <Disclaimer>The check informs your decision. It does not make it.</Disclaimer>
          </Card>
        </View>
      </Screen>
    </Frame>
  );
}
