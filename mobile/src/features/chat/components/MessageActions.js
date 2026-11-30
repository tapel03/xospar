import React from 'react';
import { Pressable } from 'react-native';
import { colors as c } from '../../../theme/tokens';
import { Row, Icon } from '../../../components/ui';

/**
 * The small icons under a chat message: copy, edit, try again. Pass items as
 * { icon, label, onPress, disabled }. Items that are null are skipped.
 */
export default function MessageActions({ items, align = 'flex-start' }) {
  const shown = (items || []).filter(Boolean);
  if (!shown.length) return null;
  return (
    <Row gap={4} style={{ justifyContent: align, marginTop: 2 }}>
      {shown.map((it) => (
        <Pressable
          key={it.label}
          onPress={it.onPress}
          disabled={it.disabled}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={it.label}
          style={({ pressed }) => [{ width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }, pressed && { backgroundColor: c.elevated2 }, it.disabled && { opacity: 0.35 }]}
        >
          <Icon name={it.icon} size={15} color={c.muted} />
        </Pressable>
      ))}
    </Row>
  );
}
