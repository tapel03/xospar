import React, { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { colors as c } from '../../../theme/tokens';
import { Icon } from '../../../components/ui';

/* The colour menu of the mobile TradingView chart: a grey row, a row of bright colours, five rows of tints and
   shades, a "+" for any colour, and an opacity slider. It is a white card in both themes, like the original. */
const hexToRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const mix = (hex, to, t) => {
  const a = hexToRgb(hex); const b = hexToRgb(to);
  const m = (i) => Math.round(a[i] + (b[i] - a[i]) * t).toString(16).padStart(2, '0');
  return `#${m(0)}${m(1)}${m(2)}`.toUpperCase();
};
const GRAYS = ['#FFFFFF', '#D1D4DC', '#B2B5BE', '#9598A1', '#787B86', '#5D606B', '#434651', '#2A2E39', '#131722', '#000000'];
const BRIGHT = ['#F23645', '#FF9800', '#FFEB3B', '#4CAF50', '#089981', '#00BCD4', '#2962FF', '#673AB7', '#9C27B0', '#E91E63'];
export const PALETTE_ROWS = [
  GRAYS,
  BRIGHT,
  BRIGHT.map((h) => mix(h, '#FFFFFF', 0.8)),
  BRIGHT.map((h) => mix(h, '#FFFFFF', 0.6)),
  BRIGHT.map((h) => mix(h, '#FFFFFF', 0.35)),
  BRIGHT.map((h) => mix(h, '#000000', 0.2)),
  BRIGHT.map((h) => mix(h, '#000000', 0.45)),
];

/** Opacity slider: touch or drag anywhere on the bar. value is 0 to 1. */
function OpacitySlider({ value, onChange }) {
  const [w, setW] = useState(0);
  const set = (e) => { if (w) onChange(Math.max(0, Math.min(1, e.nativeEvent.locationX / w))); };
  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={{ flex: 1, height: 32, justifyContent: 'center' }}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={set}
      onResponderMove={set}
      accessibilityRole="adjustable"
      accessibilityLabel="Opacity"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
    >
      <View pointerEvents="none" style={{ height: 8, borderRadius: 4, backgroundColor: '#E6E8EB', borderWidth: 1, borderColor: '#D5D9DE', overflow: 'hidden' }}>
        <View style={{ width: `${Math.round(value * 100)}%`, height: 8, backgroundColor: c.blue }} />
      </View>
      <View pointerEvents="none" style={{ position: 'absolute', left: Math.max(0, Math.min(w, value * w)) - 11, top: 5, width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF', borderWidth: 2, borderColor: c.blue }} />
    </View>
  );
}

/**
 * value: the colour now. opacity (0 to 1) and onOpacity show the slider. onNone adds a "no colour" cell (for fills).
 * onCustom opens a full colour picker. onPick gets an upper-case hex string.
 */
export default function ColorPalette({ value, onPick, opacity, onOpacity, onCustom, onNone, noneOn }) {
  const cur = String(value || '').slice(0, 7).toUpperCase();
  return (
    <View style={{ width: 300, maxWidth: '100%', padding: 12, gap: 8, borderRadius: 14, borderWidth: 1, borderColor: '#D5D9DE', backgroundColor: '#FFFFFF', shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6 }}>
      {PALETTE_ROWS.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row', gap: 5 }}>
          {row.map((hex) => {
            const on = !noneOn && cur === hex.toUpperCase();
            return (
              <Pressable
                key={hex}
                onPress={() => onPick(hex)}
                accessibilityRole="button"
                accessibilityLabel={`Colour ${hex}`}
                style={{ flex: 1, aspectRatio: 1, borderRadius: 4, backgroundColor: hex, borderWidth: on ? 2.5 : 1, borderColor: on ? '#2962FF' : 'rgba(0,0,0,0.14)' }}
              />
            );
          })}
        </View>
      ))}

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}>
        {onCustom ? (
          <Pressable onPress={onCustom} accessibilityRole="button" accessibilityLabel="Custom colour" style={{ width: 34, height: 34, borderRadius: 6, borderWidth: 1, borderColor: '#B8BEC6', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="plus" size={18} color="#434651" />
          </Pressable>
        ) : null}
        {onNone ? (
          <Pressable onPress={onNone} accessibilityRole="button" accessibilityLabel="No fill" style={{ width: 34, height: 34, borderRadius: 6, borderWidth: noneOn ? 2.5 : 1, borderColor: noneOn ? '#2962FF' : '#B8BEC6', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="slash" size={16} color="#787B86" />
          </Pressable>
        ) : null}
      </View>

      {onOpacity ? (
        <View style={{ gap: 2 }}>
          <Text style={{ color: '#787B86', fontSize: 12 }}>Opacity</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <OpacitySlider value={opacity == null ? 1 : opacity} onChange={onOpacity} />
            <Text style={{ width: 42, textAlign: 'right', color: '#2A2E39', fontSize: 13, fontWeight: '600' }}>{Math.round((opacity == null ? 1 : opacity) * 100)}%</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}