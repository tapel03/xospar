import React from 'react';
import { View, Pressable, ScrollView } from 'react-native';
import { colors as c } from '../../../theme/tokens';
import ToolIcon from './ToolIcon';
import useDragOffset from '../hooks/useDragOffset';

/** One tool on the rail. The tool in use is blue on a light blue square. */
function RailBtn({ id, label, on, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!on }}
      style={({ pressed }) => [{ width: 34, height: 32, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 }]}
    >
      <View style={{ width: 28, height: 28, borderRadius: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? `${c.blue}33` : 'transparent' }}>
        <ToolIcon id={id} size={18} color={on ? c.blue : c.black} />
      </View>
    </Pressable>
  );
}

/**
 * The vertical tool rail on the left of the chart, always open like the mobile TradingView chart:
 * a grip at the top to drag it anywhere, the tools you starred, and "···" at the bottom to open the Drawings sheet.
 * Tap the tool in use again to put it down. Scrolls when there are more tools than fit.
 * items: [{ id, label }]. maxH: the most height the rail may take. bounds: where the grip may take it.
 */
export default function DrawingRail({ items, tool, onPick, onMore, maxH, bounds, horizontal }) {
  const drag = useDragOffset(bounds);
  const listH = Math.max(80, (maxH || 400) - 24 - 32 - 8);
  if (horizontal) {
    // Sideways screen: one row across the top, grip on the left, "···" fixed on the right, tools scroll in between.
    return (
      <View style={{ position: 'absolute', left: 6, right: 6, top: 4, height: 38, flexDirection: 'row', alignItems: 'center', borderRadius: 6, borderWidth: 1, borderColor: '#FFFFFF', backgroundColor: 'rgba(255,255,255,0.93)', shadowColor: '#FFFFFF', shadowOpacity: 0.9, shadowRadius: 10, shadowOffset: { width: 0, height: 0 }, elevation: 12, overflow: 'hidden', transform: [{ translateY: drag.off.y }] }}>
        <View {...drag.handlers} accessibilityLabel="Move tool bar" style={{ width: 24, height: 34, alignItems: 'center', justifyContent: 'center', gap: 3 }}>
          {[0, 1].map((k) => (
            <View key={k} style={{ flexDirection: 'row', gap: 3 }}>
              {[0, 1, 2].map((q) => <View key={q} style={{ width: 3, height: 3, borderRadius: 2, backgroundColor: c.faint }} />)}
            </View>
          ))}
        </View>
        <ScrollView horizontal style={{ flex: 1 }} contentContainerStyle={{ alignItems: 'center' }} showsHorizontalScrollIndicator={false} bounces={false}>
          {items.map((t) => <RailBtn key={t.id} id={t.id} label={t.label} on={tool === t.id} onPress={() => onPick(t.id)} />)}
        </ScrollView>
        <Pressable onPress={onMore} accessibilityRole="button" accessibilityLabel="All drawing tools" style={({ pressed }) => [{ width: 38, height: 34, alignItems: 'center', justifyContent: 'center', borderLeftWidth: 1, borderLeftColor: c.border, opacity: pressed ? 0.6 : 1 }]}>
          <ToolIcon id="dots" size={18} color={c.black} />
        </Pressable>
      </View>
    );
  }
  return (
    <View style={{ position: 'absolute', left: 6, top: 4, width: 34, borderRadius: 6, borderWidth: 1, borderColor: '#FFFFFF', backgroundColor: 'rgba(255,255,255,0.93)', shadowColor: '#FFFFFF', shadowOpacity: 0.9, shadowRadius: 10, shadowOffset: { width: 0, height: 0 }, elevation: 12, overflow: 'hidden', transform: [{ translateX: drag.off.x }, { translateY: drag.off.y }] }}>
      <View {...drag.handlers} accessibilityLabel="Move tool bar" style={{ height: 24, alignItems: 'center', justifyContent: 'center', gap: 3 }}>
        {[0, 1].map((r) => (
          <View key={r} style={{ flexDirection: 'row', gap: 3 }}>
            {[0, 1, 2].map((k) => <View key={k} style={{ width: 3, height: 3, borderRadius: 2, backgroundColor: c.faint }} />)}
          </View>
        ))}
      </View>
      <ScrollView style={{ maxHeight: listH, width: 34, flexGrow: 0 }} contentContainerStyle={{ alignItems: 'center' }} showsVerticalScrollIndicator={false} bounces={false}>
        {items.map((t) => <RailBtn key={t.id} id={t.id} label={t.label} on={tool === t.id} onPress={() => onPick(t.id)} />)}
      </ScrollView>
      <Pressable onPress={onMore} accessibilityRole="button" accessibilityLabel="All drawing tools" style={({ pressed }) => [{ width: 34, height: 32, alignItems: 'center', justifyContent: 'center', borderTopWidth: 1, borderTopColor: c.border, opacity: pressed ? 0.6 : 1 }]}>
        <ToolIcon id="dots" size={18} color={c.black} />
      </Pressable>
    </View>
  );
}