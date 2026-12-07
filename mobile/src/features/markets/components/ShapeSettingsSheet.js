import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { colors as c } from '../../../theme/tokens';
import { WhiteSheet, W, WText, WLabel, WButton, WChip, WSegmented, WField } from '../../../components/sheet/WhiteSheet';
import { vpu, sizeDec, sizeUnit, usd } from '../../trading/risk';
import { Swatches, WIDTHS, DASHES, FILLABLE, POSITIONS } from './ShapeStyleBar';

const FS = { flexBasis: 'auto', flexGrow: 0 };
const TABS = ['Inputs', 'Style', 'Visibility'];
const num = (s) => parseFloat(String(s).replace(',', '.'));
const NO_PRICE = ['brush', 'vline', 'tmeasure'];

/**
 * The "more" dialog of a selected drawing, with the same three tabs as TradingView:
 * Inputs (prices, or account / risk / entry / target / stop for position boxes),
 * Style (colours, width, line style, text) and Visibility (which timeframes show it).
 * Nothing is saved until Ok is pressed.
 * onApply(patch) saves the changes. onAlert is given for horizontal lines and rectangles.
 */
export default function ShapeSettingsSheet({ visible, onClose, shape, asset, tfs = [], defaultAccount = 1000, onApply, onDelete, onAlert }) {
  const [tab, setTab] = useState('Inputs');
  const [err, setErr] = useState('');
  const [st, setSt] = useState({});
  const [hidden, setHidden] = useState([]);
  const [note, setNote] = useState('');
  const [prices, setPrices] = useState([]);
  const [entry, setEntry] = useState('');
  const [target, setTarget] = useState('');
  const [stop, setStop] = useState('');
  const [account, setAccount] = useState('');
  const [risk, setRisk] = useState('');

  const a = asset;
  const fx = (v) => Number(v).toFixed(a.dec);
  const kind = shape ? shape.kind : '';
  const isPos = POSITIONS.includes(kind);
  const pts = shape ? shape.pts || [] : [];

  useEffect(() => {
    if (!visible || !shape) return;
    const p0 = shape.pts[0]; const p1 = shape.pts[shape.pts.length - 1];
    setTab('Inputs'); setErr(''); setSt({});
    setHidden(shape.hiddenTfs || []);
    setNote(shape.kind === 'text' ? shape.text || '' : shape.note || '');
    if (POSITIONS.includes(shape.kind)) {
      const isLong = shape.kind === 'long' ? true : shape.kind === 'short' ? false : p1.p >= p0.p;
      const d = Math.abs(p1.p - p0.p);
      const stopP = shape.stop != null ? shape.stop : (isLong ? p0.p - d / 2 : p0.p + d / 2);
      setEntry(fx(p0.p)); setTarget(fx(p1.p)); setStop(fx(stopP));
      setAccount(String(shape.account != null ? shape.account : Math.round(defaultAccount)));
      setRisk(String(shape.riskPct != null ? shape.riskPct : 1));
    } else {
      setPrices(shape.pts.slice(0, 6).map((q) => fx(q.p)));
    }
  }, [visible, shape && shape.id]);

  if (!shape) return null;

  const val = (k, d) => (st[k] !== undefined ? st[k] : shape[k] !== undefined ? shape[k] : d);
  const setStyle = (patch) => setSt((p) => ({ ...p, ...patch }));
  const fillable = FILLABLE.includes(kind) && !isPos;
  const fillOff = val('fillOn', true) === false;

  // Position maths: risk money comes from the account and the risk %, the lot size from the stop distance.
  const e = num(entry); const t = num(target); const s = num(stop); const acc = num(account); const rk = num(risk);
  const posOk = [e, t, s, acc, rk].every((x) => isFinite(x) && x > 0);
  const isLong = kind === 'long' ? true : kind === 'short' ? false : t >= e;
  const dist = Math.abs(e - s);
  const riskMoney = posOk ? (acc * rk) / 100 : 0;
  const lot = posOk && dist > 0 ? riskMoney / (dist * vpu(a)) : 0;
  const rewardMoney = lot * Math.abs(t - e) * vpu(a);
  const rr = dist > 0 ? Math.abs(t - e) / dist : 0;
  const tick = Math.pow(10, -a.dec);

  const ok = () => {
    const patch = { ...st };
    if (isPos) {
      if (!posOk) { setErr('Enter a number above 0 in every field.'); return; }
      const dirOk = isLong ? t > e && s < e : t < e && s > e;
      if (!dirOk) { setErr(isLong ? 'For a buy: stop below entry, target above it.' : 'For a sell: stop above entry, target below it.'); return; }
      patch.pts = [{ ...pts[0], p: e }, { ...pts[pts.length - 1], p: t }];
      patch.stop = s;
      patch.account = acc;
      patch.riskPct = rk;
    } else if (!NO_PRICE.includes(kind) && kind !== 'text') {
      patch.pts = pts.map((q, k) => {
        const v = k < prices.length ? num(prices[k]) : NaN;
        return isFinite(v) && v > 0 ? { ...q, p: v } : q;
      });
    }
    if (kind === 'text') patch.text = note.trim() || 'Note';
    else patch.note = note.trim();
    patch.hiddenTfs = hidden;
    onApply(patch);
    onClose();
  };

  const toggleTf = (x) => setHidden((h) => (h.includes(x) ? h.filter((y) => y !== x) : [...h, x]));

  const row = { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 12 };
  const wrap = { flexDirection: 'row', flexWrap: 'wrap', gap: 6 };
  const kv = (k, v, color) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      <WText size={13} muted>{k}</WText>
      <WText size={13} bold style={color ? { color } : null}>{v}</WText>
    </View>
  );

  const inputs = isPos ? (
    <>
      <View style={row}>
        <WField label="Account size ($)" value={account} onChangeText={setAccount} keyboardType="decimal-pad" />
        <WField label="Risk (%)" value={risk} onChangeText={setRisk} keyboardType="decimal-pad" />
      </View>
      <WField label="Entry price" value={entry} onChangeText={setEntry} keyboardType="decimal-pad" style={FS} />
      <View style={row}>
        <WField label="Target price" value={target} onChangeText={setTarget} keyboardType="decimal-pad" hint={posOk ? `${Math.round(Math.abs(t - e) / tick)} points` : undefined} />
        <WField label="Stop price" value={stop} onChangeText={setStop} keyboardType="decimal-pad" hint={posOk ? `${Math.round(dist / tick)} points` : undefined} />
      </View>
      <View style={{ padding: 14, borderRadius: 16, borderWidth: 1, borderColor: W.line, backgroundColor: W.soft, gap: 8 }}>
        {kv('Lot size', lot > 0 ? `${lot.toFixed(sizeDec(a))} ${sizeUnit(a)}` : '—')}
        {kv('You risk', posOk ? `−${usd(riskMoney)}` : '—', W.red)}
        {kv('You could make', lot > 0 ? `+${usd(rewardMoney)}` : '—', '#1E8E3E')}
        {kv('Reward : risk', rr > 0 ? `${rr.toFixed(2)} : 1` : '—')}
      </View>
    </>
  ) : kind === 'text' ? (
    <WField label="Text" value={note} onChangeText={setNote} style={FS} />
  ) : NO_PRICE.includes(kind) ? (
    <WText size={13} muted>This drawing has no price to type in. Move it by dragging it on the chart.</WText>
  ) : (
    <>
      {prices.map((v, k) => (
        <WField key={k} label={pts.length === 1 ? 'Price' : `Point ${k + 1} price`} value={v} onChangeText={(x) => setPrices((p) => p.map((o, m) => (m === k ? x : o)))} keyboardType="decimal-pad" style={FS} />
      ))}
      {pts.length > 6 ? <WText size={12} muted>Only the first 6 points are listed.</WText> : null}
    </>
  );

  const style = (
    <>
      {isPos ? (
        <>
          <View style={{ gap: 8 }}><WLabel>Target colour</WLabel><Swatches white value={val('targetColor', c.green)} onPick={(hex) => setStyle({ targetColor: hex })} /></View>
          <View style={{ gap: 8 }}><WLabel>Stop colour</WLabel><Swatches white value={val('stopColor', c.red)} onPick={(hex) => setStyle({ stopColor: hex })} /></View>
        </>
      ) : kind !== 'text' ? (
        <View style={{ gap: 8 }}><WLabel>Line colour</WLabel><Swatches white value={val('color', c.lavender)} onPick={(hex) => setStyle({ color: hex })} /></View>
      ) : null}
      {fillable ? (
        <View style={{ gap: 8 }}>
          <WLabel>Fill colour</WLabel>
          <Swatches white value={val('fillColor', val('color', c.lavender))} onPick={(hex) => setStyle({ fillColor: hex, fillOn: true })} none noneOn={fillOff} onNone={() => setStyle({ fillOn: false })} />
        </View>
      ) : null}
      {kind !== 'text' ? (
        <>
          <View style={{ gap: 8 }}>
            <WLabel>Line width</WLabel>
            <View style={wrap}>{WIDTHS.map((x) => <WChip key={x} label={`${x}px`} on={Math.round(val('width', 1.75)) === x} onPress={() => setStyle({ width: x })} />)}</View>
          </View>
          <View style={{ gap: 8 }}>
            <WLabel>Line style</WLabel>
            <View style={wrap}>{DASHES.map(([k, l]) => <WChip key={k} label={l} on={val('dash', 'solid') === k} onPress={() => setStyle({ dash: k })} />)}</View>
          </View>
        </>
      ) : null}
      {kind !== 'text' ? <WField label="Text on the drawing (optional)" value={note} onChangeText={setNote} style={FS} /> : null}
    </>
  );

  const visibility = (
    <View style={{ gap: 8 }}>
      <WLabel>Show this drawing on</WLabel>
      <View style={wrap}>
        {tfs.map((x) => <WChip key={x} label={x} on={!hidden.includes(x)} onPress={() => toggleTf(x)} />)}
      </View>
      <WText size={12} muted>Turn a timeframe off to hide the drawing there. It stays saved and comes back when you switch to a timeframe that is on.</WText>
    </View>
  );

  return (
    <WhiteSheet
      visible={visible}
      onClose={onClose}
      title={shape.label || 'Drawing'}
      footer={(
        <View style={{ gap: 10 }}>
          {err ? <WText size={13} bold style={{ color: W.red }}>{err}</WText> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <WButton variant="ghost" label="Delete" onPress={() => { onDelete(); onClose(); }} style={{ paddingHorizontal: 14 }} />
              {onAlert ? <WButton variant="secondary" label="Alert" onPress={onAlert} style={{ paddingHorizontal: 16 }} /> : null}
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <WButton variant="ghost" label="Cancel" onPress={onClose} />
              <WButton label="Ok" onPress={ok} />
            </View>
          </View>
        </View>
      )}
    >
      <WSegmented options={TABS} value={tab} onChange={(x) => { setTab(x); setErr(''); }} />
      {tab === 'Inputs' ? inputs : tab === 'Style' ? style : visibility}
    </WhiteSheet>
  );
}
