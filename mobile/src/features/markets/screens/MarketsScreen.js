import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Pressable, TextInput, ScrollView, Text, Animated, PanResponder, Image } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { colors as c } from '../../../theme/tokens';
import { Screen, PageTitle, T, Card, Row, Icon, Empty, Sheet, Button, Field, s as ui, useLayout } from '../../../components/ui';
import { assets, fmtPrice } from '../../../data/assets';
import { useLiveAssets } from '../hooks/useLiveAssets';
import { useAssetIcon } from '../hooks/useAssetIcons';
import { useStore } from '../../../app/store';
import { cache } from '../../../services/cache';

const CATS = ['All', 'Forex', 'Indices', 'Commodities', 'Stocks', 'Crypto'];

const pad2 = (n) => String(n).padStart(2, '0');

const clockText = () => {
  const now = new Date();
  return `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;
};

/** The clock ticks on its own, so only this small text redraws each second, not the whole market list. */
function Clock() {
  const [t, setT] = useState(clockText());
  useEffect(() => { const id = setInterval(() => setT(clockText()), 1000); return () => clearInterval(id); }, []);
  return <T v="caption" muted mono>{t}</T>;
}

/** Display numbers for one row, from the live quote. Anything the feed has not sent is null. */
function quote(a) {
  const forex = a.cat === 'Forex';
  const pdec = forex ? a.dec + 1 : a.dec; // forex quotes carry a fractional pip digit
  const unit = Math.pow(10, -pdec);
  const has = Number.isFinite(a.price);
  const prev = has && Number.isFinite(a.chg) ? a.price / (1 + a.chg / 100) : null;
  return {
    forex, pdec, has,
    points: prev !== null ? Math.round((a.price - prev) / unit) : null,
    diff: prev !== null ? Math.abs(a.price - prev) : null,
    high: Number.isFinite(a.high) ? a.high : null,
    low: Number.isFinite(a.low) ? a.low : null,
  };
}

const fmtQ = (a, k, v) => (!Number.isFinite(v) ? '—' : k.forex ? v.toFixed(k.pdec) : fmtPrice(a.sym, v));

/* ---------- Asset icons: the logo from the backend when there is one, otherwise a generic glyph ---------- */
const AMBER = '#F5B54A';
const CCY = { USD: '$', EUR: '€', GBP: '£', JPY: '¥', CAD: 'C$', AUD: 'A$', NZD: 'N$', CHF: 'Fr' };
const ICON_W = 38;
const ICON_H = 34;
const tintOf = (hex, a = '26') => `${hex}${a}`;

function Disc({ size, bg, border, children, style }) {
  return (
    <View style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, borderWidth: 1.5, borderColor: border, alignItems: 'center', justifyContent: 'center' }, style]}>
      {children}
    </View>
  );
}

const Glyph = ({ text, size = 15, color = c.text }) => (
  <Text style={{ color, fontSize: size, fontWeight: '800' }} numberOfLines={1}>{text}</Text>
);

/** A round remote logo. If there is no address, or the image fails to load, the local glyph is shown instead. */
function Logo({ uri, size, fallback, style }) {
  const [bad, setBad] = useState(false);
  useEffect(() => { setBad(false); }, [uri]);
  if (!uri || bad) return fallback;
  return (
    <Image
      source={{ uri }}
      onError={() => setBad(true)}
      resizeMode="cover"
      style={[{ width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: c.borderStrong, backgroundColor: c.elevated2 }, style]}
    />
  );
}

/** Round icon shown at the left of each market row. */
function AssetIcon({ a }) {
  const icon = useAssetIcon(a.sym);
  if (a.cat === 'Forex' && a.sym.includes('/')) {
    const [base, quoteCcy] = a.sym.split('/');
    const sz = 24;
    const txt = (code) => CCY[code] || code[0];
    return (
      <View style={{ width: ICON_W, height: ICON_H }}>
        <Logo uri={icon?.baseIconUrl} size={sz} style={{ position: 'absolute', left: 0, top: 0 }} fallback={(
          <Disc size={sz} bg={c.elevated2} border={c.borderStrong} style={{ position: 'absolute', left: 0, top: 0 }}>
            <Glyph text={txt(base)} size={txt(base).length > 1 ? 9 : 12} />
          </Disc>
        )} />
        <Logo uri={icon?.quoteIconUrl} size={sz} style={{ position: 'absolute', left: ICON_W - sz, top: ICON_H - sz, borderColor: c.bg }} fallback={(
          <Disc size={sz} bg={tintOf(c.green, '33')} border={c.bg} style={{ position: 'absolute', left: ICON_W - sz, top: ICON_H - sz }}>
            <Glyph text={txt(quoteCcy)} size={txt(quoteCcy).length > 1 ? 9 : 12} color={c.green} />
          </Disc>
        )} />
      </View>
    );
  }

  let body; let bg = c.elevated2; let border = c.borderStrong;
  if (a.cat === 'Crypto') {
    const isBtc = a.sym.startsWith('BTC');
    const isEth = a.sym.startsWith('ETH');
    const col = isBtc ? AMBER : isEth ? c.lavender : c.text;
    bg = tintOf(col, '26'); border = tintOf(col, '66');
    body = <Glyph text={isBtc ? '₿' : isEth ? 'Ξ' : a.sym.slice(0, 2)} size={isBtc || isEth ? 16 : 12} color={col} />;
  } else if (a.sym === 'DXY') {
    body = <Glyph text="$" size={15} />;
  } else if (a.sym === 'XAU/USD') {
    bg = tintOf(AMBER, '26'); border = tintOf(AMBER, '66');
    body = <Glyph text="Au" size={12} color={AMBER} />;
  } else if (a.cat === 'Commodities') {
    body = <Icon name="droplet" size={16} />;
  } else if (a.cat === 'Indices') {
    body = <Icon name="bar-chart-2" size={16} />;
  } else {
    body = <Glyph text={a.sym[0]} size={15} />;
  }

  return (
    <View style={{ width: ICON_W, height: ICON_H, alignItems: 'center', justifyContent: 'center' }}>
      <Logo uri={icon?.iconUrl} size={ICON_H} fallback={<Disc size={ICON_H} bg={bg} border={border}>{body}</Disc>} />
    </View>
  );
}

function Price({ a, k, value, color }) {
  if (!Number.isFinite(value)) return <T mono muted style={{ fontSize: 20, lineHeight: 26 }}>—</T>;
  if (!k.forex) return <T mono style={{ color, fontSize: 20, fontWeight: '600', lineHeight: 26 }}>{fmtPrice(a.sym, value)}</T>;
  const s = value.toFixed(k.pdec);
  const sup = s.slice(-1); const big = s.slice(-3, -1); const pre = s.slice(0, -3);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
      <T mono style={{ color, fontSize: 13, lineHeight: 18, marginTop: 5 }}>{pre}</T>
      <T mono style={{ color, fontSize: 22, fontWeight: '700', lineHeight: 26 }}>{big}</T>
      <T mono style={{ color, fontSize: 10, fontWeight: '700', lineHeight: 13, marginTop: 1 }}>{sup}</T>
    </View>
  );
}

/** Swipe a row to the left to remove it. A red strip shows behind the row while dragging. The row blends with the page background. */
function SwipeRow({ children, onRemove, wide, dragHandlers, dim }) {
  const x = useRef(new Animated.Value(0)).current;
  const width = useRef(320);
  const done = useRef(onRemove);
  done.current = onRemove;

  const back = () => Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 6 }).start();
  // Created once per row, not on every render.
  const pan = useRef(null);
  if (!pan.current) {
    pan.current = PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dx < -8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => x.setValue(Math.min(0, g.dx)),
      onPanResponderRelease: (_, g) => {
        if (g.dx < -width.current * 0.35 || g.vx < -0.8) {
          Animated.timing(x, { toValue: -width.current, duration: 160, useNativeDriver: true }).start(() => done.current());
        } else back();
      },
      onPanResponderTerminate: back,
    });
  }

  return (
    <View
      {...(dragHandlers || {})}
      onLayout={(e) => { width.current = e.nativeEvent.layout.width; }}
      style={{ flexGrow: 1, flexBasis: wide ? '48%' : '100%', overflow: 'hidden', opacity: dim ? 0.35 : 1 }}
    >
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: tintOf(c.red, '33'), alignItems: 'flex-end', justifyContent: 'center', paddingRight: 24 }}>
        <Row gap={6}>
          <Icon name="trash-2" size={16} color={c.red} />
          <T v="small" bold style={{ color: c.red }}>Remove</T>
        </Row>
      </View>
      <Animated.View style={{ backgroundColor: c.bg, transform: [{ translateX: x }] }} {...pan.current.panHandlers}>
        {children}
      </Animated.View>
    </View>
  );
}

/**
 * One market row. No borders, no background: it blends with the page.
 * Left: points and percent, the symbol, then time and spread. Right: bid and ask, with the low under the bid and the high under the ask.
 */
function QuoteRow({ a, onPress, onLongPress, onPressOut }) {
  const k = quote(a);
  const up = !Number.isFinite(a.chg) || a.chg >= 0;
  const col = !Number.isFinite(a.chg) ? c.text : up ? c.green : c.red;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      onPressOut={onPressOut}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14 }, pressed && { opacity: 0.7 }]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexShrink: 1 }}>
        <AssetIcon a={a} />
        <View style={{ gap: 2, flexShrink: 1 }}>
          <Row gap={8}>
            {k.points !== null ? <T v="caption" muted mono>{k.points > 0 ? '+' : ''}{k.points}</T> : null}
            {Number.isFinite(a.chg) ? <T v="caption" mono style={{ color: col, fontWeight: '600' }}>{up ? '+' : '−'}{Math.abs(a.chg).toFixed(2)}%</T> : <T v="caption" muted>{k.has ? '' : 'waiting for price'}</T>}
          </Row>
          <T v="h2" style={{ fontWeight: '700', fontSize: 17, lineHeight: 22 }}>{a.sym.replace('/', '')}</T>
          <Row gap={6}>
            {k.has && !a.live ? <T v="caption" muted>saved price</T> : <Clock />}
          </Row>
        </View>
      </View>

      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <Price a={a} k={k} value={a.price} color={col} />
        <T v="caption" muted mono>L: {fmtQ(a, k, k.low)}  H: {fmtQ(a, k, k.high)}</T>
      </View>
    </Pressable>
  );
}

/* ---------- Add markets ---------- */

/** Text tab with an underline when active. */
function TabText({ label, on, onPress }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={{ minHeight: 40, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: on ? c.green : 'transparent' }}>
      <Text numberOfLines={1} style={{ color: on ? c.text : c.muted, fontWeight: on ? '700' : '500', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

/** One market you can add. Tap it and it moves to your Markets list. */
function AddRow({ a, onAdd }) {
  const up = a.chg >= 0;
  const col = up ? c.green : c.red;
  const k = quote(a);
  return (
    <Pressable
      onPress={onAdd}
      accessibilityLabel={`Add ${a.sym}`}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 4 }, pressed && { backgroundColor: c.elevated }]}
    >
      <AssetIcon a={a} />
      <View style={{ flex: 1 }}>
        <T v="h3" numberOfLines={1}>{a.name}</T>
        <T v="caption" muted>{a.sym.replace('/', '')}</T>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <T v="h3" mono>{fmtPrice(a.sym, a.price)}</T>
        {k.diff !== null ? <T v="caption" mono style={{ color: col }}>{up ? '▲' : '▼'} {k.diff.toFixed(a.dec)} ({up ? '+' : '−'}{Math.abs(a.chg).toFixed(2)}%)</T> : null}
      </View>
    </Pressable>
  );
}

function AddMarketsSheet({ visible, onClose, marketList, addMarket }) {
  const [cat, setCat] = useState('All');
  const [q, setQ] = useState('');
  const [searching, setSearching] = useState(false);

  useEffect(() => { if (!visible) { setQ(''); setCat('All'); setSearching(false); } }, [visible]);

  const norm = (s) => s.toLowerCase().replace(/[\/\s]/g, '');
  // Always sorted alphabetically by name.
  const list = useMemo(() => {
    const r = assets.filter((a) => !marketList.includes(a.sym) && (cat === 'All' || a.cat === cat) && norm(a.sym + a.name).includes(norm(q)));
    return [...r].sort((x, y) => x.name.localeCompare(y.name));
  }, [marketList, cat, q]);
  useLiveAssets(visible ? list.map((a) => a.sym) : [], { stream: false });   // one price snapshot for what is listed

  return (
    <Sheet visible={visible} onClose={onClose} title="Add markets">
      <View style={{ gap: 4 }}>
        <Row style={{ justifyContent: 'space-between' }} gap={8}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ alignItems: 'center' }}>
            {CATS.map((x) => <TabText key={x} label={x} on={cat === x} onPress={() => setCat(x)} />)}
          </ScrollView>
          <Pressable onPress={() => { setSearching(!searching); if (searching) setQ(''); }} style={ui.iconBtn} accessibilityLabel="Search">
            <Icon name={searching ? 'x' : 'search'} size={18} />
          </Pressable>
        </Row>

        {searching ? (
          <Row style={ui.input}>
            <Icon name="search" size={16} color={c.muted} />
            <TextInput value={q} onChangeText={setQ} autoFocus placeholder="Search EURUSD, gold, NVDA, BTC…" placeholderTextColor={c.faint} autoCapitalize="none" autoCorrect={false} style={{ flex: 1, color: c.text, fontSize: 14, minHeight: 46 }} />
          </Row>
        ) : null}
      </View>

      {list.length === 0 ? (
        <T v="small" muted>Nothing to add. Everything matching is already on your list, or nothing matches that search.</T>
      ) : (
        <View>
          {list.map((a) => <AddRow key={a.sym} a={a} onAdd={() => addMarket(a.sym)} />)}
        </View>
      )}
    </Sheet>
  );
}

const GHOST_W = 240;

export default function MarketsScreen() {
  const nav = useNavigation();
  const { wide } = useLayout();
  const { marketList, addMarket, removeMarket, user } = useStore();
  const [editing, setEditing] = useState(false);
  useLiveAssets(marketList);   // snapshot + live stream for your list

  // Keep each known symbol once. assetBy() falls back to EUR/USD for unknown symbols, which made
  // several rows share the key "EUR/USD". Here unknown and repeated symbols are simply skipped.
  const mine = useMemo(() => {
    const seen = new Set();
    const out = [];
    marketList.forEach((sym) => {
      if (seen.has(sym)) return;
      const a = assets.find((x) => x.sym === sym);
      if (!a) return;
      seen.add(sym);
      out.push(a);
    });
    return out;
  }, [marketList]);

  /* ---------- Sections ----------
     Your own groups (Weekly bias, Bullish, Current trades...). They only decide how the list is laid out.
     They are saved on this device, not through the API, so the watchlist itself is untouched:
     a market you add still goes to the bottom of the main list, exactly as before. */
  const storeKey = `marketSections.${(user && (user.id || user._id || user.email)) || 'local'}`;
  const [sections, setSections] = useState([]); // [{ id, name, collapsed, syms: [] }]
  const [loadedKey, setLoadedKey] = useState(null);
  const [secSheet, setSecSheet] = useState(null); // { id: string | null, name } while the section sheet is open
  useEffect(() => {
    let live = true;
    setSections([]);
    setLoadedKey(null);
    cache.get(storeKey).then((v) => {
      if (!live) return;
      const list = v && Array.isArray(v.sections)
        ? v.sections.filter((x) => x && x.id && typeof x.name === 'string').map((x) => ({
          id: String(x.id), name: x.name, collapsed: !!x.collapsed, syms: Array.isArray(x.syms) ? x.syms.filter((q) => typeof q === 'string') : [],
        }))
        : [];
      setSections(list);
      setLoadedKey(storeKey);
    });
    return () => { live = false; };
  }, [storeKey]);
  useEffect(() => { if (loadedKey === storeKey) cache.set(storeKey, { v: 1, sections }); }, [sections, loadedKey, storeKey]);

  const bySym = useMemo(() => { const m = {}; mine.forEach((a) => { m[a.sym] = a; }); return m; }, [mine]);
  const placed = useMemo(() => { const s = new Set(); sections.forEach((x) => x.syms.forEach((q) => s.add(q))); return s; }, [sections]);
  const loose = useMemo(() => mine.filter((a) => !placed.has(a.sym)), [mine, placed]);

  const saveSection = () => {
    if (!secSheet) return;
    const name = (secSheet.name || '').trim();
    if (!name) return;
    if (secSheet.id) setSections((p) => p.map((s) => (s.id === secSheet.id ? { ...s, name } : s)));
    else setSections((p) => [...p, { id: `s${Date.now()}`, name, collapsed: false, syms: [] }]);
    setSecSheet(null);
  };
  // Deleting a section does not delete its markets: they go back to the main list.
  const deleteSection = (id) => { setSections((p) => p.filter((s) => s.id !== id)); setSecSheet(null); };
  const shiftSection = (id, d) => setSections((p) => {
    const i = p.findIndex((s) => s.id === id); const j = i + d;
    if (i < 0 || j < 0 || j >= p.length) return p;
    const n = [...p]; [n[i], n[j]] = [n[j], n[i]];
    return n;
  });
  const toggleSection = (id) => setSections((p) => p.map((s) => (s.id === id ? { ...s, collapsed: !s.collapsed } : s)));
  // A market lives in one place: moving it takes it out of wherever it was. 'loose' is the main list.
  const moveTo = (sym, target) => setSections((p) => {
    const stripped = p.map((s) => ({ ...s, syms: s.syms.filter((q) => q !== sym) }));
    if (target === 'loose') return stripped;
    return stripped.map((s) => (s.id === target ? { ...s, syms: [...s.syms, sym] } : s));
  });
  const removeAsset = (sym) => {
    removeMarket(sym);
    setSections((p) => (p.some((s) => s.syms.includes(sym)) ? p.map((s) => ({ ...s, syms: s.syms.filter((q) => q !== sym) })) : p));
  };

  /* ---------- Hold a market and drag it onto a section ---------- */
  const [dragSym, setDragSym] = useState(null);
  const [dropOn, setDropOn] = useState(null); // section id, 'loose', or null
  const rootRef = useRef(null);
  const scrollRef = useRef(null);
  const dragRef = useRef(null);        // { sym, granted } while a market is being carried
  const dropRef = useRef(null);
  const fingerY = useRef(0);
  const scrollY = useRef(0);
  const listY = useRef(0);             // where the list starts inside the scroll content
  const blocks = useRef({});           // id -> { y, h } of each section block inside the list
  const rootBox = useRef({ x: 0, y: 0, w: 0, h: 0 });
  const timer = useRef(null);
  const ghost = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const live = useRef({});
  const showLoose = sections.length > 0 && (loose.length > 0 || !!dragSym);
  live.current = { sections, showLoose, moveTo };

  const updateDrop = () => {
    const ids = new Set(live.current.sections.map((s) => s.id));
    if (live.current.showLoose) ids.add('loose');
    const content = fingerY.current - rootBox.current.y + scrollY.current;
    let found = null;
    Object.keys(blocks.current).forEach((id) => {
      if (!ids.has(id) || found) return;
      const b = blocks.current[id];
      const top = listY.current + b.y;
      if (content >= top && content <= top + b.height) found = id;
    });
    if (found && found !== dropRef.current) { dropRef.current = found; setDropOn(found); }
  };

  const stopDrag = (commit) => {
    clearInterval(timer.current);
    const d = dragRef.current;
    const target = dropRef.current;
    dragRef.current = null; dropRef.current = null;
    setDragSym(null); setDropOn(null);
    if (!commit || !d || !target) return;
    const current = live.current.sections.find((s) => s.syms.includes(d.sym));
    if ((current ? current.id : 'loose') !== target) live.current.moveTo(d.sym, target);
  };

  const beginDrag = (sym, e) => {
    if (!sections.length) return;
    const ne = e && e.nativeEvent ? e.nativeEvent : {};
    dragRef.current = { sym, granted: false };
    dropRef.current = null;
    fingerY.current = ne.pageY || 0;
    if (rootRef.current && rootRef.current.measureInWindow) {
      rootRef.current.measureInWindow((x, y, w, h) => {
        rootBox.current = { x, y, w, h };
        ghost.setValue({ x: (ne.pageX || 0) - x - GHOST_W / 2, y: (ne.pageY || 0) - y - 30 });
      });
    }
    setDragSym(sym);
    clearInterval(timer.current);
    // While a market is held near the top or bottom edge, the list scrolls by itself so far sections can be reached.
    timer.current = setInterval(() => {
      const { y, h } = rootBox.current;
      const f = fingerY.current;
      let dy = 0;
      if (f < y + 90) dy = -10; else if (f > y + h - 90) dy = 10;
      if (dy && h > 0 && scrollRef.current) {   // h is 0 until the root has been measured: don't drift scrollY before then
        scrollY.current = Math.max(0, scrollY.current + dy);
        scrollRef.current.scrollTo({ y: scrollY.current, animated: false });
      }
      updateDrop();
    }, 16);
  };
  // Lifted without moving: nothing to drop, so the hold just ends.
  const releaseHold = () => {
    setTimeout(() => { if (dragRef.current && !dragRef.current.granted) stopDrag(false); }, 80);
  };

  const dragPan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onStartShouldSetPanResponderCapture: () => false,
    onMoveShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponderCapture: () => !!dragRef.current,   // only takes over after the long press
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { if (dragRef.current) dragRef.current.granted = true; },
    onPanResponderMove: (_, g) => {
      if (!dragRef.current) return;
      fingerY.current = g.moveY;
      ghost.setValue({ x: g.moveX - rootBox.current.x - GHOST_W / 2, y: g.moveY - rootBox.current.y - 30 });
      updateDrop();
    },
    onPanResponderRelease: () => stopDrag(true),
    onPanResponderTerminate: () => stopDrag(false),
  })).current;
  useEffect(() => () => clearInterval(timer.current), []);

  const renderRow = (a) => (
    <SwipeRow key={a.sym} wide={wide} onRemove={() => removeAsset(a.sym)} dragHandlers={dragPan.panHandlers} dim={dragSym === a.sym}>
      <QuoteRow
        a={a}
        onPress={() => nav.navigate('AssetDetail', { sym: a.sym })}
        onLongPress={sections.length ? (e) => beginDrag(a.sym, e) : undefined}
        onPressOut={sections.length ? releaseHold : undefined}
      />
    </SwipeRow>
  );

  const blockStyle = (id) => ({
    marginBottom: 10, borderRadius: 16, borderWidth: 1.5,
    borderColor: dropOn === id ? c.blue : 'transparent',
    backgroundColor: dropOn === id ? tintOf(c.blue, '1A') : 'transparent',
  });

  const hasAnything = mine.length > 0 || sections.length > 0;

  return (
    <Screen scroll={false} style={{ padding: 0, paddingBottom: 0 }}>
      <View ref={rootRef} collapsable={false} style={{ flex: 1 }}>
        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          scrollEnabled={!dragSym}
          onScroll={(e) => { scrollY.current = e.nativeEvent.contentOffset.y; }}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: wide ? 24 : 16, paddingBottom: 72, width: '100%', maxWidth: 1360, alignSelf: 'center' }}
        >
          <PageTitle
            title="Markets"
            right={(
              <>
                <Pressable onPress={() => setSecSheet({ id: null, name: '' })} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel="Add section">
                  <Icon name="edit-2" size={18} />
                </Pressable>
                <Pressable onPress={() => setEditing(true)} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel="Add markets">
                  <Icon name="plus" size={22} />
                </Pressable>
              </>
            )}
          />

          {!hasAnything ? (
            <Empty icon="plus-circle" title="Your list is empty" body="Tap the plus at the top to add pairs, stocks, commodities or crypto. Tap the pen to make a section." action="Add markets" onAction={() => setEditing(true)} />
          ) : (
            <View onLayout={(e) => { listY.current = e.nativeEvent.layout.y; }}>
              {sections.map((s) => {
                const rows = s.syms.map((q) => bySym[q]).filter(Boolean);
                return (
                  <View key={s.id} onLayout={(e) => { blocks.current[s.id] = e.nativeEvent.layout; }} style={blockStyle(s.id)}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 12, paddingRight: 4 }}>
                      <Pressable
                        onPress={() => toggleSection(s.id)}
                        accessibilityRole="button"
                        accessibilityState={{ expanded: !s.collapsed }}
                        accessibilityLabel={`${s.name}, ${rows.length} markets`}
                        style={({ pressed }) => [{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 46 }, pressed && { opacity: 0.7 }]}
                      >
                        <Icon name={s.collapsed ? 'chevron-right' : 'chevron-down'} size={16} color={c.muted} />
                        <T v="h3" numberOfLines={1} style={{ flexShrink: 1 }}>{s.name}</T>
                        <T v="caption" muted>{rows.length}</T>
                      </Pressable>
                      <Pressable onPress={() => setSecSheet({ id: s.id, name: s.name })} hitSlop={6} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={`Edit section ${s.name}`}>
                        <Icon name="more-horizontal" size={18} color={c.muted} />
                      </Pressable>
                    </View>
                    {!s.collapsed ? (
                      rows.length ? (
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{rows.map(renderRow)}</View>
                      ) : (
                        <T v="small" muted style={{ paddingHorizontal: 16, paddingBottom: 14 }}>Hold a market and drag it here.</T>
                      )
                    ) : null}
                  </View>
                );
              })}

              {sections.length === 0 ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{loose.map(renderRow)}</View>
              ) : showLoose ? (
                <View onLayout={(e) => { blocks.current.loose = e.nativeEvent.layout; }} style={blockStyle('loose')}>
                  <View style={{ minHeight: 46, paddingHorizontal: 12, justifyContent: 'center' }}>
                    <T v="h3" muted>Other markets</T>
                  </View>
                  {loose.length ? (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{loose.map(renderRow)}</View>
                  ) : (
                    <T v="small" muted style={{ paddingHorizontal: 16, paddingBottom: 14 }}>Drop here to take it out of a section.</T>
                  )}
                </View>
              ) : null}
            </View>
          )}
        </ScrollView>

        {/* The market you are carrying follows your finger */}
        {dragSym && bySym[dragSym] ? (
          <Animated.View
            pointerEvents="none"
            style={{ position: 'absolute', left: 0, top: 0, width: GHOST_W, transform: ghost.getTranslateTransform(), zIndex: 50, elevation: 12 }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, height: 60, borderRadius: 16, borderWidth: 1.5, borderColor: c.blue, backgroundColor: c.elevated }}>
              <AssetIcon a={bySym[dragSym]} />
              <T v="h3">{dragSym.replace('/', '')}</T>
            </View>
          </Animated.View>
        ) : null}
      </View>

      <AddMarketsSheet visible={editing} onClose={() => setEditing(false)} marketList={marketList} addMarket={addMarket} />

      {/* New section (the pen), or rename / reorder / delete one (its "···") */}
      <Sheet
        visible={!!secSheet}
        onClose={() => setSecSheet(null)}
        title={secSheet && secSheet.id ? 'Edit section' : 'New section'}
        footer={secSheet && secSheet.id ? (
          <Row style={{ justifyContent: 'space-between' }}>
            <Button variant="ghost" icon="trash-2" label="Delete section" onPress={() => deleteSection(secSheet.id)} />
            <Button icon="check" label="Save" disabled={!(secSheet.name || '').trim()} onPress={saveSection} />
          </Row>
        ) : (
          <Row style={{ justifyContent: 'flex-end' }}>
            <Button variant="ghost" label="Cancel" onPress={() => setSecSheet(null)} />
            <Button icon="check" label="Create" disabled={!secSheet || !(secSheet.name || '').trim()} onPress={saveSection} />
          </Row>
        )}
      >
        <Field
          label="Section name"
          value={secSheet ? secSheet.name : ''}
          onChangeText={(v) => setSecSheet((p) => (p ? { ...p, name: v } : p))}
          placeholder="e.g. Weekly bias, Bullish, Current trades"
          maxLength={40}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={saveSection}
          style={{ flexBasis: 'auto', flexGrow: 0 }}
        />
        {secSheet && secSheet.id ? (
          <>
            <Row gap={8}>
              <Button small variant="secondary" icon="arrow-up" label="Move up" disabled={sections.findIndex((s) => s.id === secSheet.id) <= 0} onPress={() => shiftSection(secSheet.id, -1)} />
              <Button small variant="secondary" icon="arrow-down" label="Move down" disabled={sections.findIndex((s) => s.id === secSheet.id) >= sections.length - 1} onPress={() => shiftSection(secSheet.id, 1)} />
            </Row>
            <T v="caption" muted>Deleting a section keeps its markets. They go back to the main list.</T>
          </>
        ) : (
          <T v="caption" muted>Hold any market and drag it onto a section to put it there.</T>
        )}
      </Sheet>
    </Screen>
  );
}