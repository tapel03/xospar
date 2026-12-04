import React, { useEffect, useRef, useState } from 'react';
import { View, ScrollView, Pressable, Animated, PanResponder, StyleSheet } from 'react-native';
import { colors as c } from '../../../../theme/tokens';
import { T, Icon } from '../../../../components/ui';

const HEADER_H = 44;
const MARGIN = 8;

/**
 * A small panel that floats over the chart instead of covering it. Drag it by its top bar, shrink it to just the
 * bar with the chevron, or close it with the X (the chip on the chart brings it back). Everything outside the
 * panel still reaches the chart, so you can keep pan, zoom and draw while it is open.
 */
export default function AnalysisFloatingPanel({ visible, title, onClose, children }) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [collapsed, setCollapsed] = useState(false);
  const pos = useRef(new Animated.ValueXY({ x: MARGIN, y: 0 })).current;
  const at = useRef({ x: MARGIN, y: null });            // where the panel is now (top-left)
  const live = useRef({ box, panelW: 0, panelH: 0 });   // latest sizes, for the drag handlers

  const panelW = Math.min(Math.max(box.w - MARGIN * 2, 0), 400);
  const panelH = collapsed ? HEADER_H : Math.max(HEADER_H + 80, Math.min(box.h * 0.55, 400));
  live.current = { box, panelW, panelH };

  const clamp = (x, y) => ({
    x: Math.max(0, Math.min(x, Math.max(0, live.current.box.w - live.current.panelW))),
    y: Math.max(0, Math.min(y, Math.max(0, live.current.box.h - live.current.panelH))),
  });
  const place = (x, y) => { const p = clamp(x, y); at.current = p; pos.setValue(p); };

  // First time the size is known: sit at the bottom, centred.
  useEffect(() => {
    if (!box.w || !box.h) return;
    if (at.current.y == null) place((box.w - panelW) / 2, box.h - panelH - 12);
    else place(at.current.x, at.current.y);
  }, [box.w, box.h]); // eslint-disable-line react-hooks/exhaustive-deps

  // Shrinking or growing keeps the bottom edge where it was, so it does not jump.
  const toggle = () => {
    const nextH = collapsed ? Math.max(HEADER_H + 80, Math.min(box.h * 0.55, 400)) : HEADER_H;
    const bottom = (at.current.y ?? 0) + panelH;
    setCollapsed(!collapsed);
    live.current.panelH = nextH;
    place(at.current.x, bottom - nextH);
  };

  const drag = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { pos.setOffset({ x: at.current.x, y: at.current.y ?? 0 }); pos.setValue({ x: 0, y: 0 }); },
    onPanResponderMove: Animated.event([null, { dx: pos.x, dy: pos.y }], { useNativeDriver: false }),
    onPanResponderRelease: (_, g) => { pos.flattenOffset(); place(at.current.x + g.dx, (at.current.y ?? 0) + g.dy); },
    onPanResponderTerminate: () => { pos.flattenOffset(); place(at.current.x, at.current.y ?? 0); },
  })).current;

  if (!visible) return null;

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {box.w > 0 ? (
        <Animated.View
          style={{
            position: 'absolute', left: 0, top: 0, width: panelW, height: panelH,
            transform: pos.getTranslateTransform(),
            borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.elevated, overflow: 'hidden',
            shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 10,
          }}
        >
          <View {...drag.panHandlers} style={{ height: HEADER_H, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8, backgroundColor: c.elevated2, borderBottomWidth: collapsed ? 0 : 1, borderBottomColor: c.border }}>
            <Icon name="move" size={14} color={c.muted} />
            <T v="h3" numberOfLines={1} style={{ flex: 1 }}>{title}</T>
            <Pressable onPress={toggle} hitSlop={10} accessibilityRole="button" accessibilityLabel={collapsed ? 'Expand analysis' : 'Shrink analysis'}>
              <Icon name={collapsed ? 'chevron-up' : 'chevron-down'} size={18} />
            </Pressable>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close analysis">
              <Icon name="x" size={18} />
            </Pressable>
          </View>
          {collapsed ? null : (
            <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 10 }}>
              {children}
            </ScrollView>
          )}
        </Animated.View>
      ) : null}
    </View>
  );
}