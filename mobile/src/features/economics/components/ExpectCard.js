import React from 'react';
import { View, Pressable } from 'react-native';
import { colors as c } from '../../../theme/tokens';
import { T, Row, Button } from '../../../components/ui';
import OutlookArt, { BiasPill } from './OutlookArt';
import { MONTHS, MONTH_SHORT } from '../data/outlook';
import { outlookFor, defaultFocus, prevOf, setFocus } from '../data/outlookYears';

const H = 164; // card height. The picture fills the left side edge to edge.
const ART_W = 112;

/** Overview card: only the current month, laid out sideways (picture left, text right). */
export default function ExpectCard({ onOpen }) {
  const now = defaultFocus();
  const { year, month } = now;
  const m = outlookFor(year)[month];
  const open = (f) => { setFocus(f); if (onOpen) onOpen(); };

  return (
    <View>
      <Row style={{ justifyContent: 'space-between', marginBottom: 4 }}>
        <T v="h2">What to expect</T>
        <Pressable onPress={() => open(now)} hitSlop={10}><T v="small" muted style={{ textDecorationLine: 'underline' }}>Full outlook</T></Pressable>
      </Row>
      <T v="caption" muted style={{ marginBottom: 10 }}>A scenario for this month. A prediction, not an event that happened.</T>

      <View style={{ height: H, flexDirection: 'row', borderRadius: 18, borderWidth: 1, borderColor: c.borderStrong, backgroundColor: c.surface, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 3 }}>
        <Pressable onPress={() => open(now)} style={{ width: ART_W }} accessibilityRole="button" accessibilityLabel={`Open the full outlook for ${MONTHS[month]}`}>
          <OutlookArt theme={m.theme} height={H} radius={0} tag={false} label={MONTH_SHORT[month].toUpperCase()} style={{ width: ART_W, borderWidth: 0 }} />
        </Pressable>

        <View style={{ flex: 1, padding: 12, justifyContent: 'space-between' }}>
          <View style={{ gap: 3 }}>
            <Row style={{ justifyContent: 'space-between' }} gap={6}>
              <T v="caption" muted numberOfLines={1} style={{ flexShrink: 1 }}>{MONTHS[month]} {year} · this month</T>
              <T v="caption" muted>{m.tone}</T>
            </Row>
            <T v="h3" numberOfLines={1}>{m.title}</T>
            <T v="small" muted numberOfLines={3}>{m.summary}</T>
          </View>
          <Row style={{ justifyContent: 'space-between' }} gap={8}>
            <BiasPill bias={m.gold.bias} small />
            <Button small icon="arrow-right" label="Open" onPress={() => open(now)} />
          </Row>
        </View>
      </View>

      <Pressable onPress={() => open(prevOf(year, month))} hitSlop={8} style={{ alignSelf: 'flex-start', marginTop: 10 }}>
        <T v="small" style={{ textDecorationLine: 'underline' }}>How past months and years played out</T>
      </Pressable>
    </View>
  );
}