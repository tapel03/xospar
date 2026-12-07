import React, { useEffect, useState } from 'react';
import { View, Pressable } from 'react-native';
import { Icon } from '../../../components/ui';
import { WhiteSheet, W, WText, WLabel, WButton, WChip, WChipGroup, WSegmented, WField } from '../../../components/sheet/WhiteSheet';
import { useStore } from '../../../app/store';
import { assetBy, fmtPrice } from '../../../data/assets';

const CONDS = {
  zone: ['Enters zone', 'Exits zone', 'Returns to zone'],
  line: ['Reaches level', 'Crosses above', 'Crosses below', 'Breaks level', 'Returns to level'],
  price: ['Reaches price', 'Crosses above', 'Crosses below', 'Enters range', 'Exits range'],
};
const NOTIFY = ['In-app', 'Push', 'Sound', 'Email', 'SMS'];

/** One collapsible option. Closed: title and a one-line summary. Open: the full controls. */
function Option({ title, summary, open, onToggle, children }) {
  return (
    <View style={{ borderWidth: 1, borderColor: W.line, borderRadius: 14, backgroundColor: open ? W.bg : W.soft, overflow: 'hidden' }}>
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={title}
        style={({ pressed }) => [{ minHeight: 56, paddingHorizontal: 14, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 10 }, pressed && { opacity: 0.75 }]}>
        <View style={{ flex: 1 }}>
          <WLabel>{title}</WLabel>
          {!open && summary ? <WText size={12} muted style={{ marginTop: 2 }} numberOfLines={1}>{summary}</WText> : null}
        </View>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} color={W.muted} />
      </Pressable>
      {open ? <View style={{ paddingHorizontal: 14, paddingBottom: 14, paddingTop: 2, gap: 12 }}>{children}</View> : null}
    </View>
  );
}

/** Manual alerts never depend on AI: they fire on price alone. */
export default function CreateAlertSheet({ visible, onClose, asset = 'EUR/USD', drawing, onCreated, editing }) {
  const { addAlert, updateAlert, strategies } = useStore();
  const kind = drawing ? drawing.type : 'price';
  const [sym, setSym] = useState(asset);
  const [cond, setCond] = useState(CONDS[kind][0]);
  const [label, setLabel] = useState('');
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [strategy, setStrategy] = useState('None');
  const [notify, setNotify] = useState(['In-app', 'Push', 'Sound']);
  const [freq, setFreq] = useState('Alert once');
  const [exp, setExp] = useState('This week');
  const [priority, setPriority] = useState('Normal');
  const [tf, setTf] = useState('Any');
  const [notes, setNotes] = useState('');
  const [open, setOpen] = useState({ condition: true });
  const flip = (k) => setOpen((o) => ({ ...o, [k]: !o[k] }));

  useEffect(() => {
    if (!visible) return;
    setSym(editing ? editing.asset : asset);
    setCond(editing ? editing.condition : CONDS[kind][0]);
    setLabel(editing ? editing.label : kind === 'zone' ? 'MY BUY ZONE' : kind === 'line' ? 'MY LEVEL' : '');
    setStrategy(editing && editing.strategy ? editing.strategy : 'None');
    setNotify(editing && editing.notify ? String(editing.notify).split(' + ').filter((x) => NOTIFY.includes(x)) : ['In-app', 'Push', 'Sound']);
    setOpen({ condition: true });
  }, [visible, drawing, editing]);

  const d = assetBy(sym).dec;
  const target = kind === 'zone' ? `${drawing.low.toFixed(d)}–${drawing.high.toFixed(d)}`
    : kind === 'line' ? drawing.price.toFixed(d)
    : editing && !p1 ? editing.target
    : cond.includes('range') ? `${p1}–${p2}` : p1;
  const valid = kind !== 'price' || (p1 && (!cond.includes('range') || p2)) || (editing && !p1);

  const save = () => {
    const payload = {
      type: 'my', asset: sym, label: label || (kind === 'zone' ? 'MY ZONE' : 'MY LEVEL'), condition: cond, target,
      current: fmtPrice(sym, assetBy(sym).price), expires: exp, notify: notify.join(' + '),
      repeat: freq === 'Repeat alert', strategy: strategy === 'None' ? null : strategy, priority, timeframe: tf, notes,
    };
    if (editing) updateAlert(editing.id, payload); else addAlert(payload);
    onCreated && onCreated(payload);
    onClose();
  };

  const chips = (list, isOn, onPick) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{list.map((x) => <WChip key={x} label={x} on={isOn(x)} onPress={() => onPick(x)} />)}</View>
  );

  return (
    <WhiteSheet
      visible={visible}
      onClose={onClose}
      title={editing ? 'Edit alert' : 'Create alert'}
      footer={(
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <WButton variant="ghost" label="Cancel" onPress={onClose} />
          <WButton label={editing ? 'Save alert' : 'Create alert'} onPress={save} disabled={!valid} />
        </View>
      )}
    >
      <View style={{ flexDirection: 'row', gap: 10, padding: 12, borderRadius: 14, backgroundColor: W.soft, borderWidth: 1, borderColor: W.line, alignItems: 'flex-start' }}>
        <Icon name="bell" size={16} color={W.ink} />
        <WText size={13} style={{ flex: 1 }}>This alert fires on price alone. The AI is not involved in deciding when it triggers.</WText>
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ gap: 2 }}>
          <WText size={12} muted bold>Asset</WText>
          <WText size={20} bold>{sym}</WText>
        </View>
        <WText size={12} muted>now {fmtPrice(sym, assetBy(sym).price)}</WText>
      </View>

      <Option title="Condition" summary={`${cond}${target ? ` · ${target}` : ''}`} open={!!open.condition} onToggle={() => flip('condition')}>
        {chips(CONDS[kind], (x) => cond === x, setCond)}
        {kind !== 'price' ? <WText size={13} muted>{kind === 'zone' ? 'Zone' : 'Level'} from your drawing: <WText size={13} bold>{target}</WText></WText> : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 12 }}>
            <WField label={cond.includes('range') ? 'From price' : 'Price'} value={p1} onChangeText={setP1} keyboardType="decimal-pad" placeholder={editing ? editing.target : fmtPrice(sym, assetBy(sym).price)} />
            {cond.includes('range') ? <WField label="To price" value={p2} onChangeText={setP2} keyboardType="decimal-pad" placeholder="1.1660" /> : null}
          </View>
        )}
      </Option>

      <Option title="Label" summary={label || 'No label'} open={!!open.label} onToggle={() => flip('label')}>
        <WField value={label} onChangeText={setLabel} placeholder="MY BUY ZONE" style={{ flexBasis: 'auto' }} />
      </Option>

      <Option title="Link to my edge" summary={strategy === 'None' ? 'Not linked' : strategy} open={!!open.edge} onToggle={() => flip('edge')}>
        {chips(['None', ...strategies.map((s) => s.name)], (x) => strategy === x, setStrategy)}
        {strategy !== 'None' ? <WText size={12} muted>When this fires you'll see "{sym} has entered your {strategy} zone". It only means your own condition occurred.</WText> : null}
      </Option>

      <Option title="Notify me by" summary={notify.length ? notify.join(', ') : 'Nothing selected'} open={!!open.notify} onToggle={() => flip('notify')}>
        {chips(NOTIFY, (x) => notify.includes(x), (x) => setNotify(notify.includes(x) ? notify.filter((n) => n !== x) : [...notify, x]))}
      </Option>

      <Option title="Frequency and expiry" summary={`${freq} · expires ${exp.toLowerCase()}`} open={!!open.timing} onToggle={() => flip('timing')}>
        <View style={{ gap: 8 }}><WText size={12} muted bold>Frequency</WText><WSegmented options={['Alert once', 'Repeat alert']} value={freq} onChange={setFreq} /></View>
        <WChipGroup label="Expires" options={['Today', 'This week', 'Until cancelled']} value={exp} onChange={setExp} />
      </Option>

      <Option title="Priority and timeframe" summary={`${priority} priority · ${tf === 'Any' ? 'any timeframe' : tf}`} open={!!open.priority} onToggle={() => flip('priority')}>
        <View style={{ gap: 8 }}><WText size={12} muted bold>Priority</WText><WSegmented options={['Normal', 'High']} value={priority} onChange={setPriority} /></View>
        <WChipGroup label="Timeframe" options={['Any', '5m', '15m', '1H', '4H']} value={tf} onChange={setTf} />
      </Option>

      <Option title="Notes" summary={notes || 'No notes'} open={!!open.notes} onToggle={() => flip('notes')}>
        <WField value={notes} onChangeText={setNotes} multiline placeholder="What do you want to check when this fires?" style={{ flexBasis: 'auto' }} />
      </Option>
    </WhiteSheet>
  );
}
