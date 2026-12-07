import React, { useEffect, useState } from 'react';
import { View, Pressable, Text, TextInput } from 'react-native';
import { Icon } from '../ui';
import { WhiteSheet, W, WText, WLabel, WButton, WCard, WStat } from './WhiteSheet';
import { assetBy } from '../../data/assets';
import { vpu } from '../../features/trading/risk';
import { useStore } from '../../app/store';

/**
 * Manage one open position: see what it is doing, move the stop loss and take profit, or close it.
 * Used from the chart (tap the position's entry line) and from Overview (the red dot at the end of the row).
 *
 * Looks like the sheets used to place a trade (WhiteSheet), so opening and closing a trade feel the same.
 *
 * position: a row from store.positions (optionally with stop / target already filled in), or null to hide the sheet.
 * Stop and target are stored on the journal trade the position came from, so editing them is an updateTrade.
 * Closing goes through closePositions(tradeId), the same call "Close at market" uses on the trade page.
 */

const GREEN = '#1E8E3E';
const usd = (v) => `${Number(v) < 0 ? '−' : ''}$${Math.abs(Number(v)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return Number.isFinite(n) ? n : null; };

/** A labelled price field in the same white style as the trade entry form, with arrows to nudge the price. */
function StepField({ label, value, onChange, onStep, hint }) {
  return (
    <View style={{ gap: 6 }}>
      <WLabel>{label}</WLabel>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 50, borderWidth: 1, borderColor: hint ? W.red : W.line, borderRadius: 14, backgroundColor: W.bg, paddingLeft: 14 }}>
        <TextInput
          value={value}
          onChangeText={onChange}
          keyboardType="decimal-pad"
          selectTextOnFocus
          accessibilityLabel={label}
          style={{ flex: 1, color: W.ink, fontSize: 14, paddingVertical: 12 }}
        />
        <Pressable onPress={() => onStep(-1)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${label} down`} style={{ width: 44, height: 48, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="chevron-down" size={18} color={W.ink} />
        </Pressable>
        <Pressable onPress={() => onStep(1)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${label} up`} style={{ width: 44, height: 48, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="chevron-up" size={18} color={W.ink} />
        </Pressable>
      </View>
      {hint ? <WText size={12} style={{ color: W.red }}>{hint}</WText> : null}
    </View>
  );
}

export default function PositionSheet({ position, onClose }) {
  const { trades, updateTrade, closePositions } = useStore();
  const p = position || null;
  const trade = p && p.tradeId ? trades.find((t) => t.id === p.tradeId) : null;
  const a = p ? assetBy(p.asset || p.sym) : null;
  const dec = p && p.dec != null ? p.dec : a ? a.dec : 2;
  const step = Math.pow(10, -dec);
  const long = !!p && p.dir === 'Long';

  const storedSl = p ? (num(p.stop) != null ? num(p.stop) : trade ? num(trade.stop) : null) : null;
  const storedTp = p ? (num(p.target) != null ? num(p.target) : trade ? num(trade.target) : null) : null;
  const canEdit = !!trade;

  const [sl, setSl] = useState('');
  const [tp, setTp] = useState('');
  const [confirming, setConfirming] = useState(false);
  const pid = p ? p.id : null;
  useEffect(() => {
    setSl(storedSl != null ? storedSl.toFixed(dec) : '');
    setTp(storedTp != null ? storedTp.toFixed(dec) : '');
    setConfirming(false);
  }, [pid]); // eslint-disable-line react-hooks/exhaustive-deps

  const price = p ? num(p.price) : null;
  const entry = p ? num(p.entry) : null;
  const slN = num(sl);
  const tpN = num(tp);

  // Stop loss sits on the losing side of the market, take profit on the winning side.
  const slErr = slN == null ? 'Enter a stop loss price.' : price != null && (long ? slN >= price : slN <= price) ? `Stop loss must be ${long ? 'below' : 'above'} the current price.` : null;
  const tpErr = tpN == null ? 'Enter a take profit price.' : price != null && (long ? tpN <= price : tpN >= price) ? `Take profit must be ${long ? 'above' : 'below'} the current price.` : null;
  const dirty = slN !== storedSl || tpN !== storedTp;

  const size = p ? num(p.size) || 0 : 0;
  const v = a ? vpu(a, entry) : 1;
  const risk = slN != null && entry != null ? Math.abs(entry - slN) * size * v : null;
  const reward = tpN != null && entry != null ? Math.abs(tpN - entry) * size * v : null;

  const bump = (cur, set, dir) => {
    const base = num(cur) != null ? num(cur) : price != null ? price : entry != null ? entry : 0;
    set(Math.max(0, base + dir * step).toFixed(dec));
  };

  const pnl = p ? Number(p.pnl) || 0 : 0;
  const col = pnl >= 0 ? GREEN : W.red;
  const name = p ? p.sym || String(p.asset || '').replace('/', '') : '';

  const save = () => {
    if (!trade || slErr || tpErr) return;
    updateTrade(trade.id, { stop: Number(slN.toFixed(dec)), target: Number(tpN.toFixed(dec)) });
    onClose();
  };
  const closeNow = () => {
    if (!p) return;
    closePositions(p.tradeId || p.id);
    setConfirming(false);
    onClose();
  };

  if (!p) return <WhiteSheet visible={false} onClose={onClose} title="" />;

  // Step 2: a small confirmation box, same as the one used when placing a trade.
  if (confirming) {
    return (
      <WhiteSheet
        visible
        dialog
        onClose={() => setConfirming(false)}
        footer={(
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <WButton variant="secondary" label="Keep open" onPress={() => setConfirming(false)} style={{ flex: 1 }} />
            <WButton label="Close position" onPress={closeNow} style={{ flex: 1, backgroundColor: W.red }} />
          </View>
        )}
      >
        <View style={{ gap: 6 }}>
          <WText size={18} bold>Close {name}?</WText>
          <WText size={14} muted>It will be closed at the market price and {usd(pnl)} will be locked in.</WText>
        </View>
      </WhiteSheet>
    );
  }

  const footer = (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
      <WButton variant="secondary" label="Close trade" onPress={() => setConfirming(true)} style={{ flex: 1 }} />
      {canEdit ? <WButton label="Save SL / TP" disabled={!dirty || !!slErr || !!tpErr} onPress={save} style={{ flex: 1.2 }} /> : null}
    </View>
  );

  return (
    <WhiteSheet visible onClose={onClose} title="Manage position" footer={footer}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ flexShrink: 1, gap: 2 }}>
          <WText size={12} muted bold>{long ? 'Buy' : 'Sell'}</WText>
          <WText size={20} bold>{name}</WText>
          <WText size={12} muted>Size {p.size}</WText>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <WText size={12} muted bold>Open P&amp;L</WText>
          <WText size={20} bold style={{ color: col }}>{usd(pnl)}</WText>
        </View>
      </View>

      <WCard>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          <WStat label="Entry" value={entry != null ? entry.toFixed(dec) : '—'} />
          <WStat label="Now" value={price != null ? price.toFixed(dec) : '—'} />
        </View>
      </WCard>

      {canEdit ? (
        <>
          <StepField label="Stop loss" value={sl} onChange={setSl} onStep={(d) => bump(sl, setSl, d)} hint={slErr && sl !== '' ? slErr : null} />
          <StepField label="Take profit" value={tp} onChange={setTp} onStep={(d) => bump(tp, setTp, d)} hint={tpErr && tp !== '' ? tpErr : null} />
          <WCard>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              <WStat label="You risk" value={risk != null ? usd(risk) : '—'} />
              <WStat label="Potential reward" value={reward != null ? usd(reward) : '—'} />
              <WStat label="Reward : risk" value={risk > 0 && reward != null ? `${(reward / risk).toFixed(2)} : 1` : '—'} />
            </View>
          </WCard>
        </>
      ) : (
        <WText size={13} muted>This position has no journal trade behind it, so its stop loss and take profit cannot be edited here. You can still close it.</WText>
      )}
    </WhiteSheet>
  );
}
