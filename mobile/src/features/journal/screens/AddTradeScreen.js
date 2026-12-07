import React, { useEffect, useState } from 'react';
import { View, Pressable, Image } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Frame } from '../../../navigation/Frame';
import { Screen, PageTitle, Button, Icon } from '../../../components/ui';
import { WhiteSheet, W, WText, WLabel, WButton, WChipGroup, WSegmented, WField, WCard, WStat, WKV, WWarn } from '../../../components/sheet/WhiteSheet';
import { assets, assetBy, fmtPrice } from '../../../data/assets';
import { allSetups } from '../../../data/setups';
import { riskBaseOf, riskLimitFor, vpu } from '../../trading/risk';
import { useLiveAssets } from '../../markets/hooks/useLiveAssets';
import { useStore } from '../../../app/store';

const EMOTIONS = ['Calm', 'Confident', 'Anxious', 'Frustrated', 'FOMO', 'Bored', 'Tired'];
const CONDITIONS = ['Trending', 'Ranging', 'Volatile', 'News-driven', 'Quiet'];
const COOLDOWN = 10;
const EQUITY = 10000; // default argument only; the screen always passes the user's own risk base

/* ---------- helpers ---------- */
const num = (s) => parseFloat(String(s).replace(',', '.'));
const usd = (v) => `$${Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const sizeDec = (a) => (a.cat === 'Stocks' ? 0 : a.cat === 'Indices' ? 1 : a.cat === 'Crypto' ? 3 : 2);
const sizeUnit = (a) => (a.cat === 'Stocks' ? 'shares' : a.cat === 'Indices' ? 'contracts' : a.cat === 'Crypto' ? 'units' : 'lots');
const riskMoney = (t) => Math.abs(num(t.entry) - num(t.stop)) * num(t.size) * vpu(assetBy(t.asset), num(t.entry));
/** Trading session for the current time (UTC hours): Asia, London, then New York. */
const sessionNow = (d = new Date()) => { const h = d.getUTCHours(); return h >= 7 && h < 12 ? 'London' : h >= 12 && h < 21 ? 'New York' : 'Asia'; };
const riskText = (money, unit, base = EQUITY) => (unit === '$' ? money.toFixed(2) : ((money / base) * 100).toFixed(2));

function makeTicket(sym, dir, maxRisk, o = {}, unit = '%', base = EQUITY) {
  const a = assetBy(sym);
  const fx = (v) => v.toFixed(a.dec);
  const buy = dir === 'Long';
  const entry = o.entry || (Number.isFinite(a.price) ? fx(a.price) : '');
  const e = num(entry);
  const has = Number.isFinite(e) && e > 0;
  const stop = o.stop || (has ? fx(buy ? e * 0.9975 : e * 1.0025) : '');
  const target = o.target || (has ? fx(buy ? e * 1.005 : e * 0.995) : '');
  const dist = Math.abs(e - num(stop));
  let size = o.size;
  if (!size) {
    // Default size = what risks your per-trade limit (on your risk base) at the default stop.
    const raw = ((maxRisk / 100) * base) / (dist * vpu(a, e) || 1);
    size = isFinite(raw) && raw > 0 ? raw.toFixed(sizeDec(a)) : '1';
    if (!(num(size) > 0)) size = Math.pow(10, -sizeDec(a)).toFixed(sizeDec(a));
  }
  const m = dist * num(size) * vpu(a, e);
  return { asset: sym, dir, entry, stop, target, size, riskUnit: unit, risk: isFinite(m) ? riskText(m, unit, base) : '' };
}

function calc(f, base = EQUITY) {
  const a = assetBy(f.asset);
  const e = num(f.entry); const s = num(f.stop); const t = num(f.target); const z = num(f.size);
  const v = vpu(a, e);
  const risk$ = Math.abs(e - s) * z * v;
  const reward$ = Math.abs(t - e) * z * v;
  return { a, e, s, t, z, risk$, reward$, riskPct: (risk$ / base) * 100, rr: risk$ > 0 ? reward$ / risk$ : 0 };
}

function ticketErrors(f) {
  const { e, s, t, z } = calc(f);
  if (![e, s, t, z].every((x) => isFinite(x) && x > 0)) return ['Enter a positive number for position size, entry, stop loss and take profit.'];
  const out = [];
  if (f.dir === 'Long') {
    if (s >= e) out.push('For a buy, the stop loss must be below the entry price.');
    if (t <= e) out.push('For a buy, the take profit must be above the entry price.');
  } else {
    if (s <= e) out.push('For a sell, the stop loss must be above the entry price.');
    if (t >= e) out.push('For a sell, the take profit must be below the entry price.');
  }
  return out;
}

export default function AddTradeScreen({ route, navigation }) {
  const { settings, addTrade, strategies, trades, account, marketList } = useStore();
  const base = riskBaseOf(settings, account.equity || Number(settings.startingBalance) || EQUITY); // risk % is worked out from this fixed amount, not live equity
  const init = route.params?.draft || {};
  const [lockedAsset] = useState(!!init.asset); // opened from a chart: the market is fixed

  const [f, setF] = useState(() => {
    const sym = init.asset || 'EUR/USD';
    const dir = init.dir || 'Long';
    const s0 = strategies.find((s) => s.name === init.strategy) || strategies.find((s) => s.status === 'Active' && (s.markets || []).includes(sym)) || strategies[0];
    return {
      ...makeTicket(sym, dir, riskLimitFor(settings, strategies, s0 && s0.name), init, '%', base),
      strategy: s0 ? s0.name : '', setup: init.setup || (s0 && (s0.setups || [])[0]) || allSetups[0],
      reason: '', thesis: '', emotion: 'Calm', condition: 'Ranging', meets: 'Yes',
    };
  });
  // Live price for the chosen market; fills the ticket in if it opened before a price had arrived.
  useLiveAssets([f.asset]);
  const livePx = assetBy(f.asset).price;
  useEffect(() => {
    if (Number.isFinite(livePx) && !f.entry) setF((p) => (p.entry ? p : { ...p, ...makeTicket(p.asset, p.dir, riskLimitFor(settings, strategies, p.strategy), {}, p.riskUnit, base) }));
  }, [livePx, f.entry]);   // eslint-disable-line react-hooks/exhaustive-deps
  // Opened from a chart with the order already set: the entry step is skipped, the ticket starts at the strategy.
  const hasDraft = !!(init.asset && init.entry && init.stop && init.target);
  const [stage, setStage] = useState(() => (hasDraft ? (strategies.length === 1 && strategies[0].setups.length === 1 ? 'reason' : 'strategy') : 'entry')); // entry | strategy | reason | chart | conflict | result
  const [open, setOpen] = useState(true);
  const [conflict, setConflict] = useState([]);
  const [reason, setReason] = useState('');
  const [coolingOk, setCoolingOk] = useState(false);
  const [left, setLeft] = useState(COOLDOWN);
  const [shot, setShot] = useState(null);
  const [result, setResult] = useState(null); // { ok, id, reasons }

  const a = assetBy(f.asset);
  const buy = f.dir === 'Long';
  const unit = sizeUnit(a);
  const strat = strategies.find((s) => s.name === f.strategy) || strategies[0];
  // One strategy with one setup: nothing to choose, so skip that step.
  const skipStrategy = strategies.length === 1 && !!strat && strat.setups.length === 1;
  const stratName = skipStrategy ? strat.name : f.strategy;
  const limit = riskLimitFor(settings, strategies, stratName); // this strategy's own per-trade limit, or the one in Settings
  const setupName = skipStrategy ? strat.setups[0] : f.setup;
  const steps = [...(hasDraft ? [] : ['entry']), ...(skipStrategy ? [] : ['strategy']), 'reason', 'chart'];
  const idx = steps.indexOf(stage);
  const next = () => setStage(steps[idx + 1]);
  const firstStage = steps[0];
  const back = () => { if (idx <= 0) { leave(() => navigation.goBack()); return; } setStage(steps[idx - 1]); };

  const k = calc(f, base);
  const errs = ticketErrors(f);

  /* ---------- ticket editing ---------- */
  const update = (patch) => setF((p) => {
    const n = { ...p, ...patch };
    const m = riskMoney(n);
    if (!('risk' in patch) && isFinite(m) && m > 0) n.risk = riskText(m, n.riskUnit, base);
    return n;
  });

  // Typing a risk amount moves the stop loss to match.
  const onRisk = (v) => setF((p) => {
    const n = { ...p, risk: v };
    const r = num(v); const e = num(p.entry); const z = num(p.size);
    const m = p.riskUnit === '$' ? r : (r / 100) * base;
    const pa = assetBy(p.asset);
    const d = m / (z * vpu(pa, e));
    if (isFinite(d) && d > 0 && isFinite(e)) {
      const s = p.dir === 'Long' ? e - d : e + d;
      if (s > 0) n.stop = s.toFixed(pa.dec);
    }
    return n;
  });

  const changeDir = (d) => setF((p) => {
    if (p.dir === d) return p;
    const e = num(p.entry); const s = num(p.stop); const t = num(p.target);
    const n = { ...p, dir: d };
    if ([e, s, t].every(isFinite)) {
      const dec = assetBy(p.asset).dec;
      n.stop = (2 * e - s).toFixed(dec);
      n.target = (2 * e - t).toFixed(dec);
    }
    return n;
  });

  const pickAsset = (sym) => setF((p) => ({ ...p, ...makeTicket(sym, p.dir, riskLimitFor(settings, strategies, p.strategy), {}, p.riskUnit, base) }));
  const set = (key) => (v) => setF((p) => ({ ...p, [key]: v }));

  /* ---------- navigation helpers ---------- */
  const leave = (fn) => { setOpen(false); setTimeout(fn, 280); };
  const goJournal = () => leave(() => navigation.navigate('Main', { tab: 'journal', ts: Date.now() }));
  const draft = () => ({ asset: f.asset, dir: f.dir, entry: f.entry, stop: f.stop, target: f.target, size: f.size, strategy: stratName, setup: setupName, risk: k.riskPct.toFixed(2) });

  useEffect(() => {
    const unsub = navigation.addListener('focus', () => setOpen(true));
    return unsub;
  }, [navigation]);

  useEffect(() => {
    if (stage !== 'conflict' || !settings.hardRule) return undefined;
    setLeft(COOLDOWN);
    const id = setInterval(() => setLeft((l) => (l > 0 ? l - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, [stage]);

  // The system image picker cannot open on top of a Modal: close, pick, reopen.
  const pickShot = () => {
    setOpen(false);
    setTimeout(async () => {
      try {
        const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
        if (!res.canceled && res.assets && res.assets.length) {
          const s = res.assets[0];
          setShot({ uri: s.uri, width: s.width || 16, height: s.height || 9 });
        }
      } catch (e) { /* picker unavailable or permission denied */ }
      setOpen(true);
    }, 350);
  };

  /* ---------- rules check and placing ---------- */
  const issues = () => {
    const out = [];
    if (!strat) return out;
    if (!strat.setups.includes(setupName)) out.push(`This trade uses a ${setupName} entry, but your documented ${stratName} strategy does not include ${setupName} setups.`);
    if (!strat.markets.includes(f.asset)) out.push(`${f.asset} is not one of the markets for ${stratName}.`);
    if (k.riskPct > limit + 0.0001) out.push(`Risk of ${k.riskPct.toFixed(2)}% is above your ${limit}% per-trade limit.`);
    if (!skipStrategy && f.meets === 'No') out.push('You marked this trade as not meeting your edge.');
    return out;
  };

  const place = (overrideReason) => {
    const fails = [...ticketErrors(f)];
    const openCount = trades.filter((t) => String(t.date).includes('open')).length;
    if (openCount >= settings.maxPositions) fails.push(`You already have ${openCount} open positions. Your limit is ${settings.maxPositions}.`);
    if (fails.length) { setResult({ ok: false, reasons: fails }); setStage('result'); return; }

    const off = issues().length > 0;
    const id = 'T-' + Date.now().toString(36).toUpperCase();
    const rMultiple = Math.abs(k.t - k.e) / (Math.abs(k.e - k.s) || 1);
    addTrade({
      id, date: 'Today, open', asset: f.asset, dir: f.dir, strategy: stratName, setup: setupName, session: sessionNow(), tf: init.tf || '15m',
      entry: k.e, exit: k.e, stop: k.s, target: k.t, size: `${f.size} ${unit}`, risk: Number(k.riskPct.toFixed(2)), riskLimit: limit,
      r: 0, pnl: 0, edge: off ? 'no' : (!skipStrategy && f.meets === 'Partially') ? 'partial' : 'yes', review: 'pending', emotion: f.emotion,
      thesis: (f.thesis || f.reason || 'No thesis written.') + (overrideReason ? ` [Override reason: ${overrideReason}]` : ''),
      ...(off ? { verdict: 'bad' } : {}), plannedR: rMultiple, screenshot: shot ? shot.uri : null,
    });
    setResult({ ok: true, id });
    setStage('result');
  };

  const submit = () => {
    if (Number(settings.coolingUntil) > Date.now() && !coolingOk) {
      setResult({ ok: false, cooling: true, reasons: ['Cooling-off mode is on until ' + new Date(Number(settings.coolingUntil)).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) + '. Tap Place trade again if you still want to log it.'] });
      setCoolingOk(true);
      setStage('result');
      return;
    }
    const list = issues();
    if (list.length && settings.tradeWarnings) { setConflict(list); setReason(''); setStage('conflict'); } else place();
  };

  const onClose = () => {
    if (stage === 'result' && result && result.ok) { goJournal(); return; }
    if (stage === 'result') { setStage(firstStage); return; }
    if (hasDraft) { leave(() => navigation.goBack()); return; }
    setOpen(false);
  };

  /* ---------- stage content ---------- */
  // Every step is a white sheet of the same height, with the same fonts, controls and footer layout.
  const marketChoices = [...new Set([...(marketList || []), f.asset])].filter((sym) => assets.some((x) => x.sym === sym)).slice(0, 12);
  const row = { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 12 };

  const entryBody = (
    <>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ flexShrink: 1, gap: 2 }}>
          <WText size={12} muted bold>Market</WText>
          <WText size={20} bold>{f.asset}</WText>
          <WText size={12} muted>{a.name} · now {fmtPrice(f.asset, a.price)}</WText>
        </View>
        <View style={{ gap: 6, alignItems: 'flex-end' }}>
          <WText size={12} muted bold>Direction</WText>
          <WSegmented options={['Buy', 'Sell']} value={buy ? 'Buy' : 'Sell'} onChange={(v) => changeDir(v === 'Buy' ? 'Long' : 'Short')} />
        </View>
      </View>

      {!lockedAsset ? <WChipGroup label="Change market" options={marketChoices} value={f.asset} onChange={pickAsset} /> : null}

      <View style={row}>
        <WField label={`Position size (${unit})`} value={f.size} onChangeText={(v) => update({ size: v })} keyboardType="decimal-pad" />
        <WField label="Entry price" value={f.entry} onChangeText={(v) => update({ entry: v })} keyboardType="decimal-pad" />
      </View>

      <View style={row}>
        <WField label="Stop loss" value={f.stop} onChangeText={(v) => update({ stop: v })} keyboardType="decimal-pad" hint="Changing this updates your risk" />
        <View style={{ gap: 6, flexGrow: 1, flexBasis: 150 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <WLabel>Risk</WLabel>
            <WSegmented options={['%', '$']} value={f.riskUnit} onChange={(u) => update({ riskUnit: u })} />
          </View>
          <WField value={f.risk} onChangeText={onRisk} keyboardType="decimal-pad" style={{ flexBasis: 'auto', flexGrow: 0 }}
            hint={f.riskUnit === '%' ? `≈ ${usd(k.risk$ || 0)} · limit ${limit}% of ${usd(base)}` : `≈ ${(k.riskPct || 0).toFixed(2)}% of ${usd(base)} · limit ${limit}%`} />
        </View>
      </View>

      <View style={row}>
        <WField label="Take profit" value={f.target} onChangeText={(v) => update({ target: v })} keyboardType="decimal-pad" />
        <View style={{ flexGrow: 1, flexBasis: 150 }} />
      </View>

      {errs.length === 0 ? (
        <WCard>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            <WStat label="You risk" value={usd(k.risk$)} />
            <WStat label="Potential reward" value={usd(k.reward$)} />
            <WStat label="Reward : risk" value={`${k.rr.toFixed(2)} : 1`} />
          </View>
          {k.riskPct > limit + 0.0001 ? <WText size={12} bold style={{ color: W.red }}>{k.riskPct.toFixed(2)}% is above your {limit}% per-trade limit.</WText> : null}
        </WCard>
      ) : <WWarn lines={errs} />}
    </>
  );

  const strategyBody = (
    <>
      {strategies.length > 1 ? (
        <WChipGroup label="Strategy" options={strategies.map((s) => s.name)} value={f.strategy} onChange={(name) => {
          const s = strategies.find((x) => x.name === name);
          setF((p) => ({ ...p, strategy: name, setup: (s && s.setups[0]) || p.setup }));
        }} />
      ) : null}
      <WChipGroup label="What was your setup?" options={allSetups.map((s) => ({ value: s, label: strat && strat.setups.includes(s) ? s : `${s} (not in rules)` }))} value={f.setup} onChange={set('setup')} />
      <WChipGroup label="Market condition" options={CONDITIONS} value={f.condition} onChange={set('condition')} />
      <View style={{ gap: 8 }}>
        <WLabel>Did this trade meet your edge?</WLabel>
        <WSegmented options={['Yes', 'Partially', 'No']} value={f.meets} onChange={set('meets')} />
      </View>
    </>
  );

  const reasonBody = (
    <>
      <WField label="What made you take this trade?" value={f.reason} onChangeText={set('reason')} multiline placeholder="The trigger you saw, in one or two sentences" style={{ flexBasis: 'auto' }} />
      <WField label="Trade thesis" value={f.thesis} onChangeText={set('thesis')} multiline placeholder="Why should price reach your target, and what would prove you wrong?" style={{ flexBasis: 'auto' }} />
      <WChipGroup label="Emotional state" options={EMOTIONS} value={f.emotion} onChange={set('emotion')} />
    </>
  );

  const chartBody = (
    <>
      {shot ? (
        <>
          <View style={{ borderRadius: 14, borderWidth: 1, borderColor: W.line, overflow: 'hidden', backgroundColor: W.soft }}>
            <Image source={{ uri: shot.uri }} style={{ width: '100%', aspectRatio: shot.width / shot.height }} resizeMode="contain" accessibilityLabel="Chart screenshot" />
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <WButton variant="secondary" label="Replace" onPress={pickShot} style={{ flex: 1 }} />
            <WButton variant="secondary" label="Remove" onPress={() => setShot(null)} style={{ flex: 1 }} />
          </View>
        </>
      ) : (
        <Pressable onPress={pickShot} accessibilityRole="button" accessibilityLabel="Upload a screenshot" style={({ pressed }) => [{ borderWidth: 1, borderStyle: 'dashed', borderColor: W.line, borderRadius: 14, padding: 24, alignItems: 'center', gap: 6, backgroundColor: W.soft }, pressed && { opacity: 0.7 }]}>
          <Icon name="image" color={W.ink} />
          <WText bold>Upload a screenshot</WText>
        </Pressable>
      )}
      <WButton variant="secondary" label="Check trade first" onPress={() => leave(() => navigation.navigate('TradeCheck', { draft: draft() }))} />
      <WText size={12} muted>Before placing, the mentor compares this trade with your documented strategy. {settings.hardRule ? 'Hard rules are on: conflicts need a written reason.' : 'You can always continue anyway.'}</WText>
    </>
  );

  const conflictBody = (
    <>
      <WWarn lines={conflict} />
      <WText size={13} muted>If you continue, this trade is logged as off-edge so it does not distort your strategy statistics.</WText>
      {settings.hardRule ? <WField label="Why are you overriding your rule?" value={reason} onChangeText={setReason} multiline placeholder="At least 10 characters. This is saved with the trade." style={{ flexBasis: 'auto' }} /> : null}
    </>
  );

  // The outcome is a small white message. Text only, no icons.
  const resultBody = result ? (
    result.ok ? (
      <>
        <View style={{ gap: 4 }}>
          <WText size={20} bold>Trade placed</WText>
          <WText size={13} muted>Your {buy ? 'buy' : 'sell'} on {f.asset} is open and saved to your journal.</WText>
        </View>
        <WCard>
          <WKV k="Trade" v={`${result.id} · ${buy ? 'Buy' : 'Sell'} ${f.asset}`} />
          <WKV k="Size" v={`${f.size} ${unit}`} />
          <WKV k="Entry" v={fmtPrice(f.asset, k.e)} />
          <WKV k="Stop loss" v={fmtPrice(f.asset, k.s)} />
          <WKV k="Take profit" v={fmtPrice(f.asset, k.t)} />
          <WKV k="Risk" v={`${usd(k.risk$)} (${k.riskPct.toFixed(2)}%)`} />
        </WCard>
      </>
    ) : (
      <>
        <View style={{ gap: 4 }}>
          <WText size={20} bold>{result.cooling ? 'Cooling off' : 'Trade not placed'}</WText>
          <WText size={13} muted>{result.cooling ? 'You asked to pause new trades. Nothing was sent.' : 'Nothing was sent. Fix the points below and try again.'}</WText>
        </View>
        <WWarn lines={result.reasons} />
      </>
    )
  ) : null;

  const titles = { entry: 'Trade entry', strategy: 'Strategy and setup', reason: 'Reasoning', chart: 'Chart screenshot', conflict: 'Edge conflict', result: result && result.ok ? 'Trade placed' : 'Trade not placed' };
  const title = titles[stage];

  // One footer layout for every step: the quiet action on the left, the main action on the right.
  const footerRow = (leftBtn, rightBtn) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
      {leftBtn}
      {rightBtn}
    </View>
  );

  let footer = null;
  let body = null;
  if (stage === 'entry') {
    body = entryBody;
    footer = footerRow(
      <WButton variant="ghost" label="Cancel" onPress={() => leave(() => navigation.goBack())} />,
      <WButton label="Continue" disabled={errs.length > 0} onPress={next} />,
    );
  } else if (stage === 'strategy') {
    body = strategyBody;
    footer = footerRow(<WButton variant="ghost" label="Back" onPress={back} />, <WButton label="Continue" onPress={next} />);
  } else if (stage === 'reason') {
    body = reasonBody;
    footer = footerRow(<WButton variant="ghost" label="Back" onPress={back} />, <WButton label="Continue" onPress={next} />);
  } else if (stage === 'chart') {
    body = chartBody;
    footer = footerRow(<WButton variant="ghost" label="Back" onPress={back} />, <WButton label="Place trade" onPress={submit} />);
  } else if (stage === 'conflict') {
    body = conflictBody;
    footer = settings.hardRule ? (
      <View style={{ gap: 10 }}>
        <WButton label={left > 0 ? `Override available in ${left}s` : 'Override and place trade'} disabled={left > 0 || reason.trim().length < 10} onPress={() => place(reason.trim())} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <WButton variant="secondary" label="Cancel trade" onPress={() => leave(() => navigation.goBack())} style={{ flex: 1 }} />
          <WButton variant="secondary" label="Review strategy" onPress={() => leave(() => navigation.navigate('Main', { tab: 'strategy', ts: Date.now() }))} style={{ flex: 1 }} />
        </View>
      </View>
    ) : (
      <View style={{ gap: 10 }}>
        <WButton label="Continue anyway" onPress={() => place()} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <WButton variant="secondary" label="Edit trade" onPress={() => setStage('chart')} style={{ flex: 1 }} />
          <WButton variant="secondary" label="Review strategy" onPress={() => leave(() => navigation.navigate('Main', { tab: 'strategy', ts: Date.now() }))} style={{ flex: 1 }} />
        </View>
        <WButton variant="ghost" label="Cancel trade" onPress={() => leave(() => navigation.goBack())} />
      </View>
    );
  } else {
    body = resultBody;
    footer = result && result.ok ? (
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <WButton variant="secondary" label="View trade" onPress={() => leave(() => navigation.navigate('TradeDetail', { id: result.id }))} style={{ flex: 1 }} />
        <WButton label="Open journal" onPress={goJournal} style={{ flex: 1 }} />
      </View>
    ) : (
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <WButton variant="secondary" label="Cancel" onPress={() => leave(() => navigation.goBack())} style={{ flex: 1 }} />
        <WButton label="Back to edit" onPress={() => setStage(firstStage)} style={{ flex: 1 }} />
      </View>
    );
  }

  return (
    <Frame active="journal">
      <Screen>
        <PageTitle
          onBack={() => navigation.goBack()}
          kicker={`${f.asset} · ${buy ? 'Buy' : 'Sell'}`}
          title="New trade"
          right={<Button small variant="secondary" icon="check-square" label="Check trade" onPress={() => navigation.navigate('TradeCheck', { draft: draft() })} />}
        />
      </Screen>

      {/* One modal for every step and for the outcome, so two layers never show at once. */}
      <WhiteSheet visible={open} dialog={stage === 'result'} onClose={onClose} title={title} footer={footer}>
        {body}
      </WhiteSheet>
    </Frame>
  );
}