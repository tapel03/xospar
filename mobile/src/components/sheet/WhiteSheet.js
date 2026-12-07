import React from 'react';
import { View, Text, Pressable, Modal, ScrollView, TextInput, KeyboardAvoidingView, StyleSheet, useWindowDimensions } from 'react-native';
import { Icon } from '../ui';

/**
 * White surfaces for the trade flow. Same colours, fonts and corners as the "+" menu on the chart,
 * in dark mode too, so every step of placing a trade looks and behaves the same.
 */
export const W = {
  bg: '#FFFFFF',
  ink: '#0B0B0F',
  soft: '#F3F4F6',
  line: '#E5E7EB',
  muted: '#6B7280',
  red: '#D93025',
  green: '#1E8E3E',
  amber: '#B26A00',
  blue: '#1E7BE6',
  blueSoft: '#E8F0FD',
  scrim: 'rgba(0,0,0,0.55)',
};

/* ---------- text ---------- */
export const WLabel = ({ children, style }) => <Text style={[{ color: W.ink, fontSize: 13, fontWeight: '700' }, style]}>{children}</Text>;
export const WText = ({ children, style, muted, bold, size = 14, ...rest }) => (
  <Text {...rest} style={[{ color: muted ? W.muted : W.ink, fontSize: size, lineHeight: Math.round(size * 1.4), fontWeight: bold ? '700' : '400' }, style]}>{children}</Text>
);

/* ---------- sheet ---------- */
/**
 * One modal for every step. The height is fixed, so the steps never jump in size, and the backdrop is
 * dark enough that nothing shows through from behind. dialog: a small centred box instead (messages).
 */
export function WhiteSheet({ visible, onClose, title, children, footer, dialog }) {
  const { width, height } = useWindowDimensions();
  const wide = width >= 700;
  const sheetHeight = Math.min(Math.round(height * 0.92), Math.max(360, Math.round(height * 0.78)));
  const box = dialog
    ? { width: '100%', maxWidth: 380, maxHeight: '88%', borderRadius: 20 }
    : wide
      ? { width: 560, height: sheetHeight, borderRadius: 24 }
      : { width: '100%', height: sheetHeight, borderTopLeftRadius: 24, borderTopRightRadius: 24 };
  const centred = dialog || wide;
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <View style={{ flex: 1, justifyContent: centred ? 'center' : 'flex-end', alignItems: centred ? 'center' : 'stretch', padding: dialog ? 24 : 0 }}>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={[StyleSheet.absoluteFill, { backgroundColor: W.scrim }]} />
          <View style={[{ backgroundColor: W.bg, overflow: 'hidden' }, box]}>
            {dialog ? null : (
              <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 6, minHeight: 56, borderBottomWidth: 1, borderBottomColor: W.line }}>
                <Text numberOfLines={1} style={{ flex: 1, color: W.ink, fontSize: 18, fontWeight: '800' }}>{title}</Text>
                <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="x" size={20} color={W.ink} />
                </Pressable>
              </View>
            )}
            <ScrollView
              style={dialog ? undefined : { flex: 1 }}
              contentContainerStyle={{ padding: dialog ? 20 : 16, gap: 16 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {children}
            </ScrollView>
            {footer ? <View style={{ padding: dialog ? 20 : 16, paddingTop: dialog ? 0 : 16, borderTopWidth: dialog ? 0 : 1, borderTopColor: W.line }}>{footer}</View> : null}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/* ---------- controls (text only, no icons) ---------- */
export function WButton({ label, onPress, variant = 'primary', disabled, style }) {
  const primary = variant === 'primary';
  const ghost = variant === 'ghost';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        { height: 48, paddingHorizontal: 22, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: primary ? W.ink : ghost ? 'transparent' : W.soft, opacity: disabled ? 0.35 : pressed ? 0.8 : 1 },
        style,
      ]}
    >
      <Text style={{ color: primary ? '#FFFFFF' : W.ink, fontSize: 14, fontWeight: '800' }}>{label}</Text>
    </Pressable>
  );
}

export function WChip({ label, on, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      style={({ pressed }) => [{ minHeight: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: on ? W.ink : W.line, backgroundColor: on ? W.ink : W.bg, justifyContent: 'center' }, pressed && { opacity: 0.75 }]}
    >
      <Text style={{ color: on ? '#FFFFFF' : W.ink, fontSize: 13, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

export function WChipGroup({ label, options, value, onChange }) {
  return (
    <View style={{ gap: 8 }}>
      <WLabel>{label}</WLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {options.map((o) => <WChip key={o.value !== undefined ? o.value : o} label={o.label !== undefined ? o.label : o} on={value === (o.value !== undefined ? o.value : o)} onPress={() => onChange(o.value !== undefined ? o.value : o)} />)}
      </View>
    </View>
  );
}

export function WSegmented({ options, value, onChange, style }) {
  return (
    <View style={[{ flexDirection: 'row', backgroundColor: W.soft, borderRadius: 999, padding: 3, gap: 2, alignSelf: 'flex-start' }, style]}>
      {options.map((o) => {
        const on = o === value;
        return (
          <Pressable key={o} onPress={() => onChange(o)} accessibilityRole="button" accessibilityState={{ selected: on }} style={{ paddingHorizontal: 14, minHeight: 34, borderRadius: 999, justifyContent: 'center', backgroundColor: on ? W.ink : 'transparent' }}>
            <Text style={{ color: on ? '#FFFFFF' : W.ink, fontSize: 13, fontWeight: '700' }}>{o}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function WField({ label, hint, style, multiline, ...props }) {
  return (
    <View style={[{ gap: 6, flexGrow: 1, flexBasis: 150 }, style]}>
      {label ? <WLabel>{label}</WLabel> : null}
      <TextInput
        placeholderTextColor="#A8A8B0"
        multiline={multiline}
        style={[{ minHeight: 50, borderWidth: 1, borderColor: W.line, borderRadius: 14, paddingHorizontal: 14, color: W.ink, backgroundColor: W.bg, fontSize: 14 }, multiline && { minHeight: 88, textAlignVertical: 'top', paddingTop: 12 }]}
        {...props}
      />
      {hint ? <WText size={12} muted>{hint}</WText> : null}
    </View>
  );
}

export function WCard({ children, style }) {
  return <View style={[{ backgroundColor: W.soft, borderRadius: 16, borderWidth: 1, borderColor: W.line, padding: 14, gap: 8 }, style]}>{children}</View>;
}

export function WStat({ label, value }) {
  return (
    <View style={{ flexGrow: 1, flexBasis: 90 }}>
      <Text style={{ color: W.muted, fontSize: 12, fontWeight: '600' }}>{label}</Text>
      <Text style={{ color: W.ink, fontSize: 16, fontWeight: '800', marginTop: 2 }}>{value}</Text>
    </View>
  );
}

export function WKV({ k, v }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      <Text style={{ color: W.muted, fontSize: 13 }}>{k}</Text>
      <Text style={{ color: W.ink, fontSize: 13, fontWeight: '700', flexShrink: 1, textAlign: 'right' }}>{v}</Text>
    </View>
  );
}

export function WWarn({ lines }) {
  return (
    <View style={{ padding: 12, borderRadius: 14, borderWidth: 1, borderColor: W.red, backgroundColor: '#FDECEA', gap: 6 }}>
      {lines.map((x, i) => <Text key={i} style={{ color: W.red, fontSize: 13, lineHeight: 18 }}>{x}</Text>)}
    </View>
  );
}

/* ---------- small confirmation ---------- */
/** The box itself: a title, one line, then Cancel and the action, as plain text buttons. */
export function WConfirmBox({ title, message, cancelLabel = 'Cancel', confirmLabel = 'Place', onCancel, onConfirm }) {
  return (
    <View style={{ width: '100%', maxWidth: 340, backgroundColor: W.bg, borderRadius: 20, padding: 20, gap: 8 }} accessibilityViewIsModal>
      <Text style={{ color: W.ink, fontSize: 18, fontWeight: '800' }}>{title}</Text>
      {message ? <Text style={{ color: W.muted, fontSize: 14, lineHeight: 20 }}>{message}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
        <WButton variant="secondary" label={cancelLabel} onPress={onCancel} style={{ flex: 1 }} />
        <WButton label={confirmLabel} onPress={onConfirm} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

/** Same box laid over whatever is already on screen. Use it inside an open Modal (a second Modal would stack badly). */
export function WConfirmOverlay({ onCancel, ...rest }) {
  return (
    <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', padding: 24 }]}>
      <Pressable onPress={onCancel} accessibilityRole="button" accessibilityLabel="Cancel" style={[StyleSheet.absoluteFill, { backgroundColor: W.scrim }]} />
      <WConfirmBox onCancel={onCancel} {...rest} />
    </View>
  );
}

/* ---------- panels and rows for the insight pages (same look as the trade ticket) ---------- */
/** A white box with a thin border, like the "You risk" box on the trade ticket. */
export function WPanel({ children, style }) {
  return <View style={[{ backgroundColor: W.bg, borderRadius: 16, borderWidth: 1, borderColor: W.line, padding: 16, gap: 10 }, style]}>{children}</View>;
}

/** Small pill that says where something comes from (the news feed, the AI, candles). */
export function WTag({ label }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: W.line, borderRadius: 999, paddingHorizontal: 10, minHeight: 30, backgroundColor: W.soft }}>
      <Text style={{ color: W.blue, fontSize: 12, fontWeight: '800' }}>✦</Text>
      {label ? <Text style={{ color: W.ink, fontSize: 12, fontWeight: '600' }}>{label}</Text> : null}
    </View>
  );
}

/** Left label, right value. */
export function WRow({ k, v, mono, tone }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      <Text style={{ color: W.muted, fontSize: 13 }}>{k}</Text>
      <Text style={[{ color: tone || W.ink, fontSize: 13, fontWeight: '700', flexShrink: 1, textAlign: 'right' }, mono && { fontVariant: ['tabular-nums'] }]}>{v}</Text>
    </View>
  );
}

/** Progress bar. dashed: an outline only, used for values that move the opposite way. */
export function WBar({ value, max = 100, height = 6, dashed, style }) {
  const pct = Math.max(0, Math.min(1, value / max)) * 100;
  return (
    <View style={[{ height, backgroundColor: W.soft, borderRadius: height, overflow: 'hidden', borderWidth: 1, borderColor: W.line }, style]}>
      <View style={[{ width: `${pct}%`, height: '100%', backgroundColor: W.ink, borderRadius: height }, dashed && { backgroundColor: 'transparent', borderWidth: 1, borderColor: W.ink, borderStyle: 'dashed' }]} />
    </View>
  );
}

const MARK = { pass: ['✓', W.green], warn: ['!', W.amber], fail: ['✕', W.red], info: ['•', W.muted] };
/** One check: a small marker, the rule, and why. */
export function WCheckRow({ status = 'info', label, detail, last }) {
  const [glyph, col] = MARK[status] || MARK.info;
  const strong = status === 'warn' || status === 'fail';
  return (
    <View style={[{ flexDirection: 'row', gap: 12, paddingVertical: 11, alignItems: 'flex-start' }, !last && { borderBottomWidth: 1, borderBottomColor: W.line }]}>
      <View style={{ width: 26, height: 26, borderRadius: 8, borderWidth: 1.5, borderColor: col, backgroundColor: status === 'pass' ? `${col}1A` : 'transparent', alignItems: 'center', justifyContent: 'center', borderStyle: status === 'fail' ? 'dashed' : 'solid' }}>
        <Text style={{ color: col, fontWeight: '800', fontSize: 13 }}>{glyph}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: W.ink, fontSize: 14, fontWeight: strong ? '800' : '600', lineHeight: 20 }}>{label}</Text>
        {detail ? <Text style={{ color: W.muted, fontSize: 13, lineHeight: 18, marginTop: 2 }}>{detail}</Text> : null}
      </View>
    </View>
  );
}

/** Small grey note with an info mark. */
export function WNote({ children, style }) {
  return (
    <View style={[{ flexDirection: 'row', gap: 6, alignItems: 'flex-start' }, style]}>
      <Icon name="info" size={13} color={W.muted} style={{ marginTop: 2 }} />
      <Text style={{ color: W.muted, fontSize: 12, lineHeight: 17, flex: 1 }}>{children}</Text>
    </View>
  );
}

/** Nothing to show yet. */
export function WEmpty({ title, body }) {
  return (
    <View style={{ alignItems: 'center', padding: 28, gap: 6, borderWidth: 1, borderStyle: 'dashed', borderColor: W.line, borderRadius: 16 }}>
      <Text style={{ color: W.ink, fontSize: 15, fontWeight: '800' }}>{title}</Text>
      {body ? <Text style={{ color: W.muted, fontSize: 13, lineHeight: 19, textAlign: 'center', maxWidth: 320 }}>{body}</Text> : null}
    </View>
  );
}
