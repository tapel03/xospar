import React from 'react';
import { View, Pressable, Text } from 'react-native';
import { colors as c } from '../../theme/tokens';
import { Sheet, T, Row, Button, Icon } from '../ui';

/** The "Filter · n" button used on Journal, Events map, News and Alerts. */
export function FilterButton({ count = 0, onPress }) {
  return <Button small variant="secondary" icon="filter" label={count ? `Filter · ${count}` : 'Filter'} onPress={onPress} />;
}

/** Choice chip for filters. When selected it is filled solid. No tick icon. */
function FillChip({ label, icon, on, onPress }) {
  const fg = on ? c.btnText : c.text;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: on ? c.btn : c.borderStrong, backgroundColor: on ? c.btn : 'transparent' }, pressed && { opacity: 0.7 }]}
    >
      {icon ? <Icon name={icon} size={14} color={fg} /> : null}
      <Text style={{ color: fg, fontSize: 13, fontWeight: on ? '800' : '500' }}>{label}</Text>
    </Pressable>
  );
}

/**
 * One filter sheet for every screen.
 * groups: [{ key, title, options: string[], value, onChange, multi?, icons?: { [option]: featherIconName } }]
 * multi groups take an array as value, single groups take a string.
 */
export default function FilterSheet({ visible, onClose, title = 'Filter', groups, onReset }) {
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={title}
      footer={(
        <Row style={{ justifyContent: 'space-between' }}>
          <Button variant="ghost" label="Reset" onPress={onReset} />
          <Button label="Done" icon="check" onPress={onClose} />
        </Row>
      )}
    >
      {groups.map((g) => (
        <View key={g.key} style={{ gap: 8 }}>
          <T v="label">{g.title}</T>
          <Row style={{ flexWrap: 'wrap' }} gap={6}>
            {g.options.map((o) => {
              const on = g.multi ? g.value.includes(o) : g.value === o;
              const press = () => (g.multi ? g.onChange(on ? g.value.filter((x) => x !== o) : [...g.value, o]) : g.onChange(o));
              return <FillChip key={o} label={o} icon={g.icons ? g.icons[o] : undefined} on={on} onPress={press} />;
            })}
          </Row>
        </View>
      ))}
    </Sheet>
  );
}