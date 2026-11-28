import React from 'react';
import { View, Text } from 'react-native';
import { colors as c } from '../../../theme/tokens';
import { Icon } from '../../../components/ui';

const AMBER = '#F5B54A';
const BLUE = '#4F8CF7';

/** Colours are read when used, so they follow the light/dark theme. */
export const themeMeta = (k) => ({
  war: { color: c.red, icons: ['shield', 'alert-triangle', 'crosshair'] },
  election: { color: c.lavender, icons: ['users', 'flag', 'check-square'] },
  ai: { color: BLUE, icons: ['cpu', 'zap', 'database'] },
  climate: { color: c.green, icons: ['cloud-rain', 'sun', 'wind'] },
  rates: { color: AMBER, icons: ['percent', 'trending-down', 'dollar-sign'] },
  energy: { color: AMBER, icons: ['droplet', 'zap', 'activity'] },
  trade: { color: c.lavender, icons: ['anchor', 'package', 'globe'] },
  markets: { color: c.green, icons: ['bar-chart-2', 'trending-up', 'pie-chart'] },
}[k] || { color: c.muted, icons: ['globe', 'activity', 'bar-chart-2'] });

const SKYLINE = [10, 18, 12, 24, 14, 20, 9, 16, 22, 11, 17, 13];

/**
 * A poster-style picture for one theme (war, elections, AI, rates...): rings, a big icon, two small icons and a skyline strip.
 * It is an illustration of a SCENARIO, so it carries a small "Scenario" tag.
 * label: optional big faint word behind the picture (for example "JAN").
 */
export default function OutlookArt({ theme, height = 120, label, tag = true, radius = 14, style }) {
  const t = themeMeta(theme);
  const k = height / 120;
  const main = Math.round(height * 0.44);
  const small = Math.max(22, Math.round(height * 0.2));
  return (
    <View style={[{ height, borderRadius: radius, overflow: 'hidden', backgroundColor: `${t.color}1F`, borderWidth: 1, borderColor: `${t.color}44` }, style]}>
      <View pointerEvents="none" style={{ position: 'absolute', right: -height * 0.28, top: -height * 0.32, width: height * 1.4, height: height * 1.4, borderRadius: height * 0.7, borderWidth: 1.5, borderColor: `${t.color}40` }} />
      <View pointerEvents="none" style={{ position: 'absolute', right: -height * 0.05, top: -height * 0.1, width: height * 0.95, height: height * 0.95, borderRadius: height * 0.475, borderWidth: 1, borderColor: `${t.color}30` }} />

      {label ? (
        <Text pointerEvents="none" numberOfLines={1} style={{ position: 'absolute', left: 10, bottom: -height * 0.1, fontSize: height * 0.5, lineHeight: height * 0.6, fontWeight: '900', letterSpacing: -2, color: t.color, opacity: 0.14 }}>{label}</Text>
      ) : null}

      {/* skyline strip */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'flex-end', gap: 3, paddingLeft: 8, opacity: 0.16 }}>
        {SKYLINE.map((h, i) => <View key={i} style={{ width: Math.max(4, 6 * k), height: h * k * 1.2, backgroundColor: c.text, borderTopLeftRadius: 2, borderTopRightRadius: 2 }} />)}
      </View>

      {/* two small icons */}
      <View pointerEvents="none" style={{ position: 'absolute', left: '12%', top: '16%', width: small, height: small, borderRadius: small / 2, backgroundColor: c.bg, borderWidth: 1, borderColor: `${t.color}66`, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={t.icons[1]} size={Math.round(small * 0.5)} color={t.color} />
      </View>
      <View pointerEvents="none" style={{ position: 'absolute', left: '34%', bottom: '18%', width: small, height: small, borderRadius: small / 2, backgroundColor: c.bg, borderWidth: 1, borderColor: `${t.color}66`, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={t.icons[2]} size={Math.round(small * 0.5)} color={t.color} />
      </View>

      {/* the main icon */}
      <View pointerEvents="none" style={{ position: 'absolute', right: '12%', top: (height - main) / 2, width: main, height: main, borderRadius: main / 2, backgroundColor: t.color, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={t.icons[0]} size={Math.round(main * 0.5)} color="#FFFFFF" />
      </View>

      {tag && height >= 100 ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 10, top: 10, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: c.bg, borderWidth: 1, borderColor: `${t.color}66` }}>
          <Text style={{ fontSize: 9, fontWeight: '800', letterSpacing: 0.8, color: t.color }}>SCENARIO</Text>
        </View>
      ) : null}
    </View>
  );
}

/** Small pill for the gold bias: Supportive (green), Neutral (grey) or Cautious (red). */
export function BiasPill({ bias, small }) {
  const col = bias === 'Supportive' ? c.green : bias === 'Cautious' ? c.red : c.muted;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingHorizontal: small ? 7 : 10, paddingVertical: small ? 2 : 4, borderRadius: 999, backgroundColor: `${col}22`, borderWidth: 1, borderColor: `${col}55` }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: col }} />
      <Text style={{ color: col, fontSize: small ? 11 : 12, fontWeight: '700' }}>{small ? bias : `Gold: ${bias.toLowerCase()}`}</Text>
    </View>
  );
}