import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { colors as c } from '../../../theme/tokens';
import { Sheet, T, Row, Segmented, Field, Button, Chip } from '../../../components/ui';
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

  const inputs = isPos ? (
    <>
      <Row style={{ alignItems: 'flex-start' }} gap={12}>
        <Field label="Account size ($)" value={account} onChangeText={setAccount} keyboardType="decimal-pad" />
        <Field label="Risk (%)" value={risk} onChangeText={setRisk} keyboardType="decimal-pad" />
      </Row>
      <Field label="Entry price" value={entry} onChangeText={setEntry} keyboardType="decimal-pad" style={FS} />
      <Row style={{ alignItems: 'flex-start' }} gap={12}>
        <Field label="Target price" value={target} onChangeText={setTarget} keyboardType="decimal-pad" hint={posOk ? `${Math.round(Math.abs(t - e) / tick)} points` : undefined} />
        <Field label="Stop price" value={stop} onChangeText={setStop} keyboardType="decimal-pad" hint={posOk ? `${Math.round(dist / tick)} points` : undefined} />
      </Row>
      <View style={{ padding: 12, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.elevated, gap: 6 }}>
        <Row style={{ justifyContent: 'space-between' }}><T v="small" muted>Lot size</T><T v="small" mono>{lot > 0 ? `${lot.toFixed(sizeDec(a))} ${sizeUnit(a)}` : '—'}</T></Row>
        <Row style={{ justifyContent: 'space-between' }}><T v="small" muted>You risk</T><T v="small" mono style={{ color: c.red }}>{posOk ? `−${usd(riskMoney)}` : '—'}</T></Row>
        <Row style={{ justifyContent: 'space-between' }}><T v="small" muted>You could make</T><T v="small" mono style={{ color: c.green }}>{lot > 0 ? `+${usd(rewardMoney)}` : '—'}</T></Row>
        <Row style={{ justifyContent: 'space-between' }}><T v="small" muted>Reward : risk</T><T v="small" mono>{rr > 0 ? `${rr.toFixed(2)} : 1` : '—'}</T></Row>
      </View>
    </>
  ) : kind === 'text' ? (
    <Field label="Text" value={note} onChangeText={setNote} style={FS} />
  ) : NO_PRICE.includes(kind) ? (
    <T small muted>This drawing has no price to type in. Move it by dragging it on the chart.</T>
  ) : (
    <>
      {prices.map((v, k) => (
        <Field key={k} label={pts.length === 1 ? 'Price' : `Point ${k + 1} price`} value={v} onChangeText={(x) => setPrices((p) => p.map((o, m) => (m === k ? x : o)))} keyboardType="decimal-pad" style={FS} />
      ))}
      {pts.length > 6 ? <T v="caption" muted>Only the first 6 points are listed.</T> : null}
    </>
  );

  const style = (
    <>
      {isPos ? (
        <>
          <View style={{ gap: 8 }}><T v="label">Target colour</T><Swatches value={val('targetColor', c.green)} onPick={(hex) => setStyle({ targetColor: hex })} /></View>
          <View style={{ gap: 8 }}><T v="label">Stop colour</T><Swatches value={val('stopColor', c.red)} onPick={(hex) => setStyle({ stopColor: hex })} /></View>
        </>
      ) : kind !== 'text' ? (
        <View style={{ gap: 8 }}><T v="label">Line colour</T><Swatches value={val('color', c.lavender)} onPick={(hex) => setStyle({ color: hex })} /></View>
      ) : null}
      {fillable ? (
        <View style={{ gap: 8 }}>
          <T v="label">Fill colour</T>
          <Swatches value={val('fillColor', val('color', c.lavender))} onPick={(hex) => setStyle({ fillColor: hex, fillOn: true })} none noneOn={fillOff} onNone={() => setStyle({ fillOn: false })} />
        </View>
      ) : null}
      {kind !== 'text' ? (
        <>
          <View style={{ gap: 8 }}>
            <T v="label">Line width</T>
            <Row style={{ flexWrap: 'wrap' }} gap={6}>{WIDTHS.map((x) => <Chip key={x} label={`${x}px`} on={Math.round(val('width', 1.75)) === x} onPress={() => setStyle({ width: x })} />)}</Row>
          </View>
          <View style={{ gap: 8 }}>
            <T v="label">Line style</T>
            <Row style={{ flexWrap: 'wrap' }} gap={6}>{DASHES.map(([k, l]) => <Chip key={k} label={l} on={val('dash', 'solid') === k} onPress={() => setStyle({ dash: k })} />)}</Row>
          </View>
        </>
      ) : null}
      {kind !== 'text' ? <Field label="Text on the drawing (optional)" value={note} onChangeText={setNote} style={FS} /> : null}
    </>
  );

  const visibility = (
    <View style={{ gap: 8 }}>
      <T v="label">Show this drawing on</T>
      <Row style={{ flexWrap: 'wrap' }} gap={6}>
        {tfs.map((x) => <Chip key={x} label={x} on={!hidden.includes(x)} onPress={() => toggleTf(x)} />)}
      </Row>
      <T v="caption" muted>Turn a timeframe off to hide the drawing there. It stays saved and comes back when you switch to a timeframe that is on.</T>
    </View>
  );

  return (
    <Sheet
      tall
      visible={visible}
      onClose={onClose}
      title={shape.label || 'Drawing'}
      footer={(
        <View style={{ gap: 8 }}>
          {err ? <T v="small" bold>⚠  {err}</T> : null}
          <Row style={{ justifyContent: 'space-between' }}>
            <Row gap={6}>
              <Button small variant="ghost" icon="trash-2" label="Delete" onPress={() => { onDelete(); onClose(); }} />
              {onAlert ? <Button small variant="secondary" icon="bell" label="Alert" onPress={onAlert} /> : null}
            </Row>
            <Row gap={6}>
              <Button variant="ghost" label="Cancel" onPress={onClose} />
              <Button label="Ok" onPress={ok} />
            </Row>
          </Row>
        </View>
      )}
    >
      <Segmented options={TABS} value={tab} onChange={(x) => { setTab(x); setErr(''); }} />
      {tab === 'Inputs' ? inputs : tab === 'Style' ? style : visibility}
    </Sheet>
  );
}