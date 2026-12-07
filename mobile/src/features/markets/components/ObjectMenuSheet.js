import React, { useEffect, useState } from 'react';
import { View, Pressable, Text } from 'react-native';
import { Icon } from '../../../components/ui';
import { WhiteSheet, W, WText, WLabel, WButton, WChip } from '../../../components/sheet/WhiteSheet';
import ToolIcon from './ToolIcon';

/** One line in the menu: icon, words, and an arrow when it opens another list. */
function Item({ icon, label, sub, onPress, arrow, danger, on, disabled }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 52, paddingHorizontal: 4, borderTopWidth: 1, borderTopColor: W.line, opacity: disabled ? 0.35 : pressed ? 0.6 : 1 }]}
    >
      <View style={{ width: 28, alignItems: 'center' }}>{icon ? <Icon name={icon} size={19} color={danger ? W.red : W.ink} /> : null}</View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: danger ? W.red : W.ink, fontSize: 15, fontWeight: '600' }}>{label}</Text>
        {sub ? <WText size={12} muted>{sub}</WText> : null}
      </View>
      {on ? <Icon name="check" size={18} color={W.ink} /> : null}
      {arrow ? <Icon name="chevron-right" size={18} color={W.muted} /> : null}
    </Pressable>
  );
}

/**
 * The menu behind the "···" button of a selected drawing (the same list as the mobile TradingView chart):
 * Template, Visual order, Visibility on intervals, Object tree, Clone, Lock, Hide, Remove and Settings.
 * Template, Visual order, Visibility and Object tree open a second list inside this sheet.
 * startAt 'tree' (from the layers button) works with no drawing selected.
 * Handlers get the drawing id: onClone(id), onLock(id), onHide(id), onRemove(id), onOrder(id, how),
 * onSaveTemplate(id), onApplyTemplate(id), onResetStyle(id). onSettings() opens the settings of the selected one.
 */
export default function ObjectMenuSheet({
  visible, onClose, shape, shapes = [], tfs = [], hasTemplate, startAt = 'root',
  onSaveTemplate, onApplyTemplate, onResetStyle, onOrder, onClone, onLock, onHide, onRemove, onSettings,
  onEdit, onSelect, toolLabel,
}) {
  const [view, setView] = useState('root');
  useEffect(() => { if (visible) setView(startAt); }, [visible, startAt]);
  if (!shape && startAt !== 'tree') return null;

  const v = !shape && view === 'root' ? 'tree' : view;
  const name = (s) => s.label || toolLabel(s.kind);
  const titles = { root: shape ? name(shape) : 'Object tree', template: 'Template', order: 'Visual order', vis: 'Visibility on intervals', tree: 'Object tree' };
  const hiddenTfs = shape ? shape.hiddenTfs || [] : [];
  const toggleTf = (t) => onEdit(shape.id, { hiddenTfs: hiddenTfs.includes(t) ? hiddenTfs.filter((x) => x !== t) : [...hiddenTfs, t] });
  const done = (fn) => () => { onClose(); setTimeout(fn, 200); };
  const stay = (fn) => () => fn();

  const footer = v !== 'root' ? (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
      {shape ? <WButton variant="ghost" label="Back" onPress={() => setView('root')} /> : <View />}
      <WButton label="Close" onPress={onClose} />
    </View>
  ) : null;

  return (
    <WhiteSheet visible={visible} onClose={onClose} title={titles[v]} footer={footer}>
      {v === 'root' ? (
        <View>
          <Item icon="grid" label="Template" arrow onPress={() => setView('template')} />
          <Item icon="layers" label="Visual order" arrow onPress={() => setView('order')} />
          <Item icon="clock" label="Visibility on intervals" arrow onPress={() => setView('vis')} />
          <Item icon="list" label="Object tree…" onPress={() => setView('tree')} />
          <Item icon="copy" label="Clone" onPress={done(() => onClone(shape.id))} />
          <Item icon={shape.locked ? 'unlock' : 'lock'} label={shape.locked ? 'Unlock' : 'Lock'} onPress={done(() => onLock(shape.id))} />
          <Item icon="eye-off" label="Hide" onPress={done(() => onHide(shape.id))} />
          <Item icon="trash-2" label="Remove" danger onPress={done(() => onRemove(shape.id))} />
          <Item icon="settings" label="Settings…" onPress={done(onSettings)} />
        </View>
      ) : null}

      {v === 'template' ? (
        <View>
          <Item icon="save" label="Save as template" sub={`Every new ${name(shape).toLowerCase()} starts with this style`} onPress={done(() => onSaveTemplate(shape.id))} />
          <Item icon="download" label="Apply template" sub={hasTemplate ? 'Use the saved style on this drawing' : 'No template saved yet'} disabled={!hasTemplate} onPress={done(() => onApplyTemplate(shape.id))} />
          <Item icon="rotate-ccw" label="Reset style" sub="Back to the default colours and width" onPress={done(() => onResetStyle(shape.id))} />
        </View>
      ) : null}

      {v === 'order' ? (
        <View>
          <Item icon="chevrons-up" label="Bring to front" onPress={done(() => onOrder(shape.id, 'front'))} />
          <Item icon="chevron-up" label="Bring forward" onPress={done(() => onOrder(shape.id, 'forward'))} />
          <Item icon="chevron-down" label="Send backward" onPress={done(() => onOrder(shape.id, 'backward'))} />
          <Item icon="chevrons-down" label="Send to back" onPress={done(() => onOrder(shape.id, 'back'))} />
        </View>
      ) : null}

      {v === 'vis' ? (
        <View style={{ gap: 8 }}>
          <WLabel>Show this drawing on</WLabel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {tfs.map((x) => <WChip key={x} label={x} on={!hiddenTfs.includes(x)} onPress={() => toggleTf(x)} />)}
          </View>
          <WText size={12} muted>Turn an interval off to hide the drawing there. It stays saved and comes back on the intervals that are on.</WText>
        </View>
      ) : null}

      {v === 'tree' ? (
        shapes.length === 0 ? (
          <WText size={13} muted>Nothing drawn yet. Pick a tool on the left and draw on the chart.</WText>
        ) : (
          <View>
            {[...shapes].reverse().map((s) => (
              <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: W.line, opacity: s.hidden ? 0.5 : 1 }}>
                <Pressable onPress={() => { onClose(); onSelect(s.id); }} accessibilityRole="button" accessibilityLabel={`Select ${name(s)}`} style={({ pressed }) => [{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 }, pressed && { opacity: 0.6 }]}>
                  <View style={{ width: 28, alignItems: 'center' }}><ToolIcon id={s.kind} size={18} color={W.ink} /></View>
                  <WText size={15} style={{ flex: 1 }} numberOfLines={1}>{name(s)}{s.locked ? '  🔒' : ''}</WText>
                </Pressable>
                <Pressable onPress={stay(() => onEdit(s.id, { hidden: !s.hidden }))} hitSlop={6} accessibilityLabel={s.hidden ? `Show ${name(s)}` : `Hide ${name(s)}`} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={s.hidden ? 'eye-off' : 'eye'} size={17} color={W.muted} />
                </Pressable>
                <Pressable onPress={stay(() => onRemove(s.id))} hitSlop={6} accessibilityLabel={`Remove ${name(s)}`} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="trash-2" size={17} color={W.red} />
                </Pressable>
              </View>
            ))}
          </View>
        )
      ) : null}
    </WhiteSheet>
  );
}