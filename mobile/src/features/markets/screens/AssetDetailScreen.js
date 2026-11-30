import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Pressable, ScrollView, Modal, Text } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors as c } from '../../../theme/tokens';
import { Frame } from '../../../navigation/Frame';
import { useAssetCandles } from '../hooks/useAssetCandles';
import { useLiveAssets } from '../hooks/useLiveAssets';
import CandleChart, { CHART_DEFAULTS } from '../../../components/charts/CandleChart';
import ColorPicker from '../../../components/ui/ColorPicker';
import CreateAlertSheet from '../../alerts/components/CreateAlertSheet';
import ShapeStyleBar from '../components/ShapeStyleBar';
import ShapeSettingsSheet from '../components/ShapeSettingsSheet';
import DrawingRail from '../components/DrawingRail';
import ObjectMenuSheet from '../components/ObjectMenuSheet';
import { TOOL_GROUPS, ALL_TOOLS, toolLabel, DEFAULT_FAVS, STYLE_KEYS } from '../data/drawingTools';
import { T, Card, Row, Segmented, Delta, Icon, Button, AITag, CheckRow, Disclaimer, Chip, Bar, Sheet, Field, Stat, signed, useLayout } from '../../../components/ui';
import { KV } from '../../../components/domain';
import { assetBy, fmtPrice } from '../../../data/assets';
import { AIBrief, MyEdge, Correlations, Sentiment, eventMarkers } from '../components/AssetInsights';
import { currenciesOf } from '../../strategy/tradeChecks';
import { useMarketNews } from '../../news/hooks/useMarketNews';
import { useEconomicCalendar } from '../../calendar/hooks/useEconomicCalendar';
import { vpu, sizeDec, sizeUnit, usd, positionMoney, riskBaseOf } from '../../trading/risk';
import { useStore } from '../../../app/store';

const AMBER = '#F5B54A';
// '1m' is one minute, '1M' is one month.
const TFS = ['1m', '5m', '15m', '1H', '4H', '1D', '1W', '1M'];
const CHART_TYPES = [['candles', 'Candles', 'bar-chart-2'], ['line', 'Line', 'trending-up']];
// Drawings an alert can be made from.
const canAlert = (d) => d && d.type === 'shape' && (d.kind === 'hline' || d.kind === 'rect');

// Cards shown in the chart menu. 'home' is the card grid itself. Trade entry is not in this list:
// it sits below the grid as one full-width card, at the bottom of the modal.
const MENU = [
  ['chart', 'Chart settings', 'settings', 'Style, grid, price lines, colors'],
  ['tools', 'Tools', 'tool', 'Drawing tools, levels and zones'],
  ['brief', 'AI brief', 'cpu', 'Structure, levels, events, scenarios'],
  ['edge', 'My edge', 'layers', 'Does the setup fit your rules'],
  ['news', 'News & events', 'file-text', 'What could move this market'],
  ['corr', 'Correlations', 'hash', 'What moves with or against it'],
  ['sent', 'Market mood', 'thermometer', 'Risk-on or risk-off, from the news'],
];
// Menu cards drawn inverted (white in dark mode, dark in light mode), like the Overview page.
const INVERTED = ['chart', 'edge', 'trade'];

// Chart settings list: [key, title, description]. Each one is a checkbox.
// "sessions" is off until the user turns it on (it is not in CHART_DEFAULTS, so it starts as false).
const PREF_ROWS = [
  ['sessions', 'Show session timer', 'Show the clock under the pair name and how long each trading session (Sydney, Tokyo, London, New York) has left'],
  ['ohlc', 'OHLC', 'On-chart display of open, high, low and close prices for the last candlestick or for the one on which the crosshair is placed'],
  ['dataWindow', 'Show data window', 'Show a pop-up window near the crosshair with the values of the candle under it. Use the Crosshair tool'],
  ['positions', 'Trade positions', 'Show position open prices on the chart'],
  ['grid', 'Show grid', 'Show grid on the chart'],
  ['pnl', 'Profit/loss', 'Show profit/loss amounts on the SL and TP labels of a planned trade'],
  ['sltp', 'SL/TP levels', 'Show Stop Loss and Take Profit values on the chart'],
  ['separators', 'Show period separators', 'Show additional vertical lines on the chart indicating the higher timeframe borders'],
  ['askLine', 'Ask price line', 'Show Ask line'],
  ['lastLine', 'Last price line', 'Show Last line'],
  ['countdown', 'Countdown to Bar Close', 'Show the remaining time until the current bar closes'],
  ['free', 'Free chart movement', 'Drag the chart up and down as well as left and right. When off, the price scale stays fitted'],
];

/* ---------- Trading sessions (UTC hours). Sydney runs past midnight. ---------- */
const SESSIONS = [
  { name: 'New York', s: 13, e: 22 },
  { name: 'London', s: 8, e: 17 },
  { name: 'Tokyo', s: 0, e: 9 },
  { name: 'Sydney', s: 21, e: 30 },
];
const hm = (mins) => { const h = Math.floor(mins / 60); const m = mins % 60; return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`; };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const stamp = (ms) => { const d = new Date(ms); return `${d.getDate()} ${MON[d.getMonth()]} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

function sessionsNow(d) {
  const m = d.getUTCHours() * 60 + d.getUTCMinutes();
  const out = [];
  SESSIONS.forEach((x) => {
    const s = x.s * 60; const e = x.e * 60;
    if (m >= s && m < e) out.push({ name: x.name, left: e - m });
    else if (e > 1440 && m < e - 1440) out.push({ name: x.name, left: e - 1440 - m });
  });
  return out;
}

/** Live clock plus how long each open session has left. Ticks on its own so the chart does not redraw. */
function SessionLine({ always }) {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(id); }, []);
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
  const act = always ? [] : sessionsNow(now);
  return (
    <Row style={{ flexWrap: 'wrap', marginTop: 2 }} gap={10}>
      <T v="caption" mono muted>{time}</T>
      {always ? <T v="caption" muted>● 24/7 market, no session end</T> : act.length ? (
        act.map((x) => <T key={x.name} v="caption" muted>● {x.name} ends in <T v="caption" mono>{hm(x.left)}</T></T>)
      ) : <T v="caption" muted>● Between sessions</T>}
    </Row>
  );
}

/**
 * One item inside the top bar. It has no border: the active one (on) is shown by a lifted background and bright text.
 * `fit` keeps it compact instead of stretching.
 */
function TBtn({ icon, label, on, onPress, a11y, fit }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y || label}
      accessibilityState={{ selected: !!on }}
      style={({ pressed }) => [{ flex: fit ? 0 : 1, minWidth: fit ? 64 : undefined, minHeight: 44, paddingHorizontal: fit ? 14 : 6, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: on ? c.elevated2 : 'transparent' }, pressed && { opacity: 0.6 }]}
    >
      {icon ? <Icon name={icon} size={16} color={on ? c.white : c.text} /> : null}
      {label ? <Text numberOfLines={1} style={{ color: on ? c.white : c.text, fontWeight: '700', fontSize: 13, flexShrink: 1 }}>{label}</Text> : null}
    </Pressable>
  );
}

/**
 * One choice shown when the top bar switches to the chart type or timeframe picker. Each takes an equal share of the width, so nothing scrolls.
 * No border: the selected choice has a lifted background and bright text.
 */
function OptBtn({ icon, label, on, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      accessibilityLabel={label}
      style={({ pressed }) => [{ flex: 1, minWidth: 0, minHeight: 40, paddingHorizontal: 0, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: on ? c.elevated2 : 'transparent' }, pressed && { opacity: 0.6 }]}
    >
      {icon ? <Icon name={icon} size={16} color={on ? c.white : c.muted} /> : null}
      <Text numberOfLines={1} style={{ color: on ? c.white : c.muted, fontWeight: on ? '800' : '600', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

/**
 * One card in the chart menu. `full` makes it span the whole width of the modal's content area (the modal's own padding stays).
 * `inverted` draws it white in dark mode and dark in light mode, the same as the Overview page.
 */
function MenuCard({ icon, title, sub, onPress, full, inverted }) {
  const fg = inverted ? c.black : c.text;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [
        full
          ? { width: '100%', minHeight: 88, padding: 14, borderRadius: 18, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 14 }
          : { flexGrow: 1, flexBasis: '46%', minHeight: 112, padding: 14, borderRadius: 18, borderWidth: 1, justifyContent: 'space-between', gap: 10 },
        inverted
          ? { borderColor: c.white, backgroundColor: c.white }
          : { borderColor: c.border, backgroundColor: c.elevated },
        pressed && { opacity: 0.75 },
      ]}
    >
      <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: inverted ? `${c.black}22` : c.elevated2, borderWidth: inverted ? 0 : 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={16} color={fg} />
      </View>
      <View style={{ gap: 2, flex: full ? 1 : undefined }}>
        <T v="h3" style={{ color: fg }}>{title}</T>
        <T v="caption" numberOfLines={2} style={inverted ? { color: c.black, opacity: 0.65 } : { color: c.muted }}>{sub}</T>
      </View>
      {full ? <Icon name="chevron-right" size={16} color={inverted ? c.black : c.muted} /> : null}
    </Pressable>
  );
}

/** The magnet icon (Feather has none). */
function MagnetIcon({ color, size = 19 }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M6 3v12a6 6 0 0 0 12 0V3" />
      <Path d="M6 8h4M14 8h4" />
    </Svg>
  );
}

/** One icon in the bottom action bar. Each takes an equal share of the full width. `on` turns it blue. */
function BarBtn({ icon, custom, label, onPress, disabled, on }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, selected: !!on }}
      style={({ pressed }) => [{ flex: 1, height: 48, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.3 : pressed ? 0.6 : 1 }]}
    >
      {custom || <Icon name={icon} size={19} color={on ? c.blue : c.text} />}
    </Pressable>
  );
}

/**
 * A drawing tool as a card in the Drawings sheet. Tap the card to use the tool, tap the star to pin it to
 * (or remove it from) the chart's tool rail. The tool in use is filled solid.
 */
function ToolCard({ label, icon, on, fav, onPick, onFav }) {
  const fg = on ? c.btnText : c.text;
  return (
    <Pressable
      onPress={onPick}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!on }}
      style={({ pressed }) => [{ width: '31.5%', minHeight: 96, borderRadius: 14, paddingHorizontal: 6, paddingVertical: 12, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: on ? c.btn : c.elevated }, pressed && { opacity: 0.7 }]}
    >
      <Icon name={icon} size={24} color={fg} />
      <Text numberOfLines={2} style={{ color: fg, fontSize: 13, textAlign: 'center', fontWeight: on ? '700' : '500' }}>{label}</Text>
      <Pressable
        onPress={onFav}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={fav ? `Remove ${label} from favorites` : `Add ${label} to favorites`}
        accessibilityState={{ selected: fav }}
        style={{ position: 'absolute', top: 4, right: 7 }}
      >
        <Text style={{ color: fav ? AMBER : on ? c.btnText : c.muted, fontSize: 19 }}>{fav ? '★' : '☆'}</Text>
      </Pressable>
    </Pressable>
  );
}

/** Tab in the Drawings sheet. The open tab is a lifted pill. */
function SheetTab({ label, on, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      style={({ pressed }) => [{ minHeight: 44, paddingHorizontal: 16, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.elevated2 : 'transparent' }, pressed && { opacity: 0.7 }]}
    >
      <Text numberOfLines={1} style={{ color: on ? c.text : c.muted, fontWeight: on ? '800' : '600', fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}

/** On/off switch. */
function MiniSwitch({ on, onChange, label }) {
  return (
    <Pressable
      onPress={() => onChange(!on)}
      accessibilityRole="switch"
      accessibilityState={{ checked: !!on }}
      accessibilityLabel={label}
      style={{ width: 56, height: 32, borderRadius: 16, borderWidth: 1, borderColor: c.borderStrong, backgroundColor: on ? c.btn : c.elevated2, justifyContent: 'center', paddingHorizontal: 3, alignItems: on ? 'flex-end' : 'flex-start' }}
    >
      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: on ? c.btnText : c.muted }} />
    </Pressable>
  );
}

/** One line in the chart settings list: title, short description and a checkbox on the right. */
function PrefRow({ title, sub, on, onToggle, first }) {
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: !!on }}
      accessibilityLabel={title}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: c.border }, pressed && { opacity: 0.7 }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <T v="h3">{title}</T>
        {sub ? <T v="caption" muted>{sub}</T> : null}
      </View>
      <View style={{ width: 24, height: 24, borderRadius: 5, borderWidth: on ? 0 : 2, borderColor: c.borderStrong, backgroundColor: on ? c.blue : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {on ? <Icon name="check" size={16} color="#FFFFFF" /> : null}
      </View>
    </Pressable>
  );
}

export default function AssetDetailScreen({ route, navigation }) {
  const sym = route.params?.sym || 'EUR/USD';
  const a = assetBy(sym);
  const { height: winH, width: winW } = useLayout();
  const { settings, setSetting, positions, account } = useStore();
  const riskBase = riskBaseOf(settings, account.equity); // risk % is worked out from this fixed amount, not live equity
  const [tf, setTf] = useState('1H');
  useLiveAssets([sym]);                                   // live price + change from the backend
  const liveCandles = useAssetCandles(sym, tf);           // real candles, null until the backend answers
  const candles = liveCandles || [];
  const always = a.cat === 'Crypto';
  const { events: calEvents } = useEconomicCalendar();
  const markers = useMemo(() => eventMarkers(candles, calEvents, sym), [candles, calEvents, sym]);
  const hasPx = Number.isFinite(a.price);
  const [chartType, setChartType] = useState('candles'); // 'candles' | 'line'
  const [menu, setMenu] = useState(null); // 'type' | 'tf' | null
  const [layout, setLayout] = useState('1');
  const [tool, setTool] = useState('cursor');
  const [toolsOpen, setToolsOpen] = useState(false);
  const [toolTab, setToolTab] = useState('Favorites'); // tab open in the Drawings sheet
  const [textDraft, setTextDraft] = useState(null); // a text note waiting for its words, or { edit: id, kind } when changing one
  const [textVal, setTextVal] = useState('');
  const [shapeSheet, setShapeSheet] = useState(false); // the settings dialog of the selected drawing
  const [objMenu, setObjMenu] = useState(null); // 'root' | 'template' | 'tree' | null: the object menu
  const [full, setFull] = useState(false);
  const [fsBoxH, setFsBoxH] = useState(0); // measured height of the full screen chart area
  const [section, setSection] = useState('home'); // which view the chart menu modal shows
  const [secOpen, setSecOpen] = useState(false);
  const [cfgOpen, setCfgOpen] = useState(false); // chart settings modal
  const [cfgView, setCfgView] = useState('list'); // 'list' | 'colors'
  const [colorFor, setColorFor] = useState('Up candles'); // which colour the picker is editing
  const [resetN, setResetN] = useState(0); // bump to put the chart back to its default zoom and position
  const [showMarkers, setShowMarkers] = useState(true);
  const [hide, setHide] = useState(false);
  const [locked, setLocked] = useState(false);
  const [magnet, setMagnet] = useState(true);
  const [history, setHistory] = useState([[]]);
  const [hIdx, setHIdx] = useState(0);
  const drawings = history[hIdx];
  const [selId, setSelId] = useState(null); // the drawing that is selected on the chart
  const [alertFor, setAlertFor] = useState(null);
  const [alertLine, setAlertLine] = useState(null); // { price } draggable alert level placed from the bell icon
  const [toast, setToast] = useState(null);
  const [marker, setMarker] = useState(null);
  const [stageH, setStageH] = useState(0); // height of the area the chart fills
  const [topInset, setTopInset] = useState(120); // space taken by the header and top bar
  const [tradePrompt, setTradePrompt] = useState(false);
  const [pos, setPos] = useState(null); // { dir, entry, stop, target, size, time } planned trade shown on the chart
  const lastStyle = useRef({ id: null, at: 0 });

  // Chart display settings (grid, price lines, colours...). Kept in app settings so they stay the same across assets.
  const prefs = { ...CHART_DEFAULTS, ...(settings.chartPrefs || {}) };
  const setPrefs = (patch) => setSetting('chartPrefs', { ...(settings.chartPrefs || {}), ...patch });
  const upHex = prefs.up || c.green;
  const downHex = prefs.down || c.red;
  const showSessions = !!prefs.sessions; // the clock and session countdowns, off until switched on in Chart settings

  // Favorite tools are pinned to the vertical rail on the chart. Kept in settings so they survive switching assets.
  const favTools = settings.favTools || DEFAULT_FAVS;
  const favInfo = favTools.map((id) => ALL_TOOLS.find((t) => t[0] === id)).filter(Boolean);
  const toggleFav = (id) => setSetting('favTools', favTools.includes(id) ? favTools.filter((x) => x !== id) : [...favTools, id]);
  const showFavBar = settings.favBar !== false;
  const templates = settings.shapeTemplates || {}; // saved style per drawing kind

  // Open positions on this market, drawn as entry lines. Matches EUR/USD or EURUSD style symbols.
  const myPositions = positions.filter((p) => p.asset === sym || p.sym === sym.replace('/', ''));
  const ask = null;   // the feed gives a last price, not a separate ask

  const commit = (next) => { const h = history.slice(0, hIdx + 1); h.push(next); setHistory(h); setHIdx(h.length - 1); };
  const undo = () => setHIdx(Math.max(0, hIdx - 1));
  const redo = () => setHIdx(Math.min(history.length - 1, hIdx + 1));
  const resetZoom = () => setResetN((n) => n + 1);

  // A finished drawing is saved and selected, so it can be reshaped straight away. No alert opens by itself.
  // If a template was saved for this kind of drawing, it starts with that style.
  const onShape = (sh) => {
    if (locked) return;
    const id = 'd' + Date.now();
    if (sh.kind === 'text') { setTextVal(''); setTextDraft({ id, ...sh }); return; }
    commit([...drawings, { id, type: 'shape', label: toolLabel(sh.kind), ...(templates[sh.kind] || {}), ...sh }]);
    setTool('cursor');
    setSelId(id);
  };
  // The chart calls this once when the user lets go after moving or reshaping a drawing. A locked drawing ignores it.
  const onShapeEdit = (id, patch) => {
    const d = drawings.find((x) => x.id === id);
    if (d && d.locked && !('locked' in patch) && !('hidden' in patch)) return;
    commit(drawings.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  };
  // Style changes from the toolbar (colour, opacity slider...): quick changes in a row become one undo step.
  const onStyle = (id, patch) => {
    const d = drawings.find((x) => x.id === id);
    if (d && d.locked) return;
    const now = Date.now();
    const merge = lastStyle.current.id === id && now - lastStyle.current.at < 700;
    lastStyle.current = { id, at: now };
    if (merge) setHistory((h) => h.map((snap, i) => (i === hIdx ? snap.map((x) => (x.id === id ? { ...x, ...patch } : x)) : snap)));
    else onShapeEdit(id, patch);
  };
  const saveText = () => {
    if (!textDraft) return;
    if (textDraft.edit) {
      onShapeEdit(textDraft.edit, textDraft.kind === 'text' ? { text: textVal.trim() || 'Note' } : { note: textVal.trim() });
      setTextDraft(null);
      return;
    }
    commit([...drawings, { ...textDraft, type: 'shape', label: 'Text', text: textVal.trim() || 'Note' }]);
    setSelId(textDraft.id);
    setTextDraft(null);
    setTool('cursor');
  };
  // The T button of the drawing toolbar: change the words of a text box, or add words to any other drawing.
  const openTextEdit = (d) => {
    setTextVal(d.kind === 'text' ? d.text || '' : d.note || '');
    setTextDraft({ edit: d.id, kind: d.kind });
  };
  const removeDrawing = (id) => { commit(drawings.filter((d) => d.id !== id)); if (selId === id) setSelId(null); };
  const zones = drawings.filter((d) => d.type === 'zone');
  const lines = drawings.filter((d) => d.type === 'line');
  // A drawing can be hidden on chosen timeframes (Visibility tab of its settings) or hidden altogether (object menu).
  const shapes = drawings.filter((d) => d.type === 'shape' && !d.hidden && !(d.hiddenTfs || []).includes(tf));
  const selDrawing = tool === 'cursor' && selId ? drawings.find((d) => d.id === selId) || null : null;

  /* ---------- Object menu actions (all take the drawing id) ---------- */
  const byId = (id) => drawings.find((d) => d.id === id);
  const cloneDrawing = (id) => {
    const d = byId(id); if (!d) return;
    const nid = 'd' + Date.now();
    commit([...drawings, { ...d, id: nid, locked: false, pts: d.pts.map((q) => ({ ...q, i: q.i + 3 })) }]);
    setSelId(nid);
  };
  const lockDrawing = (id) => { const d = byId(id); if (d) onShapeEdit(id, { locked: !d.locked }); };
  const hideDrawing = (id) => { onShapeEdit(id, { hidden: true }); setSelId(null); };
  const reorder = (id, how) => {
    const i = drawings.findIndex((d) => d.id === id); if (i < 0) return;
    const list = [...drawings]; const [it] = list.splice(i, 1);
    const at = how === 'front' ? list.length : how === 'back' ? 0 : how === 'forward' ? Math.min(list.length, i + 1) : Math.max(0, i - 1);
    list.splice(at, 0, it);
    commit(list);
  };
  const styleOf = (d) => Object.fromEntries(STYLE_KEYS.filter((k) => d[k] !== undefined).map((k) => [k, d[k]]));
  const saveTemplate = (id) => { const d = byId(id); if (d) setSetting('shapeTemplates', { ...templates, [d.kind]: styleOf(d) }); };
  const applyTemplate = (id) => { const d = byId(id); if (d && templates[d.kind]) onShapeEdit(id, templates[d.kind]); };
  const resetStyle = (id) => onShapeEdit(id, Object.fromEntries(STYLE_KEYS.map((k) => [k, undefined])));

  // Alerts are only made when the user asks: a horizontal line becomes a price level, a rectangle becomes a zone.
  const alertDrawing = (d) => {
    if (!d) return;
    if (d.kind === 'hline') setAlertFor({ id: d.id, type: 'line', label: 'MY LEVEL', price: d.pts[0].p, style: 'solid' });
    else if (d.kind === 'rect') {
      const ps = d.pts.map((q) => q.p);
      setAlertFor({ id: d.id, type: 'zone', label: 'MY ZONE', low: Math.min(...ps), high: Math.max(...ps) });
    }
  };

  // Full screen: the chart fills exactly the space above the action bar (measured). The chart reserves the same
  // space under its box for the time labels as in the normal screen, so the bottom looks identical in both.
  const fsH = fsBoxH || Math.max(200, winH - 240);

  /* ---------- Alert line (bell icon at the right of the top bar) ---------- */
  // Tap the bell: an alert line appears at the current price. Hold it and drag to the price you want, then create the alert.
  const toggleAlertLine = () => {
    if (alertLine) { setAlertLine(null); return; }
    const p0 = hasPx ? a.price : candles.length ? candles[candles.length - 1].c : null;
    if (!Number.isFinite(p0)) return;   // no price yet to put the line at
    setMenu(null);
    setTool('cursor');
    setAlertLine({ price: Number(p0.toFixed(a.dec)) });
  };
  const onAlertLine = (patch) => setAlertLine((p) => (p ? { ...p, ...patch } : p));
  const createFromAlertLine = () => {
    if (!alertLine) return;
    setAlertFor({ id: 'al' + Date.now(), type: 'line', label: 'MY ALERT', price: alertLine.price, style: 'dashed' });
  };

  /* ---------- Trade entry ---------- */
  // Trade entry asks Buy or Sell, then places the position on the chart: entry at the current price with a
  // stop loss and take profit you can hold and drag. Risk and reward are shown in money.
  const openTradeEntry = () => setTradePrompt(true);

  const chooseTradeDirection = (dir) => {
    const p = hasPx ? a.price : candles.length ? candles[candles.length - 1].c : null;
    if (!Number.isFinite(p)) { setTradePrompt(false); return; }
    const isBuy = dir === 'Long';
    const stopDist = p * 0.0025;
    const stop = Number((isBuy ? p - stopDist : p + stopDist).toFixed(a.dec));
    const target = Number((isBuy ? p + p * 0.005 : p - p * 0.005).toFixed(a.dec));
    const entry = Number(p.toFixed(a.dec));
    // Default size risks your per-trade limit (on your risk base) at the default stop.
    const raw = ((settings.maxRisk / 100) * riskBase) / ((Math.abs(entry - stop) * vpu(a)) || 1);
    let size = isFinite(raw) && raw > 0 ? raw.toFixed(sizeDec(a)) : '1';
    if (!(parseFloat(size) > 0)) size = Math.pow(10, -sizeDec(a)).toFixed(sizeDec(a));
    setTradePrompt(false);
    setTool('cursor');
    setPos({ dir, entry, stop, target, size, time: Date.now() });
  };

  const money = pos ? positionMoney(a, pos, riskBase) : null;
  const chartPos = pos && money ? {
    dir: pos.dir, entry: pos.entry, stop: pos.stop, target: pos.target,
    slText: prefs.pnl ? `SL  −${usd(money.risk)} · ${money.riskPct.toFixed(2)}%` : 'SL',
    tpText: prefs.pnl ? `TP  +${usd(money.reward)} · ${money.rr.toFixed(2)}R` : 'TP',
  } : null;
  const onPosition = (patch) => setPos((p) => (p ? { ...p, ...patch } : p));

  const continueTrade = () => {
    if (!pos) return;
    const f = (v) => Number(v).toFixed(a.dec);
    const draft = { asset: sym, dir: pos.dir, entry: f(pos.entry), stop: f(pos.stop), target: f(pos.target), size: String(pos.size) };
    setPos(null);
    navigation.navigate('AddTrade', { draft });
  };

  /* ---------- Chart menu (one icon, one modal of cards) ---------- */
  const openMenu = () => { setSection('home'); setSecOpen(true); };
  const pickMenu = (key) => {
    if (key === 'trade') { setSecOpen(false); setTimeout(openTradeEntry, 250); return; }
    if (key === 'tools') { setSecOpen(false); setTimeout(() => setToolsOpen(true), 250); return; }
    if (key === 'chart') { setSecOpen(false); setTimeout(() => { setCfgView('list'); setCfgOpen(true); }, 250); return; }
    setSection(key);
  };
  const menuTitle = section === 'home' ? `${sym} · Menu` : `${sym} · ${(MENU.find((x) => x[0] === section) || [])[1] || ''}`;

  /* ---------- Top bar: chart type (Candles or Line), timeframe, and the alert bell at the far right ---------- */
  // Tap type or timeframe and the bar switches to that picker in the same place. The options share the full
  // width equally, so there is no scrolling and no arrow. Picking an option (even the current one) brings the buttons back.
  const typeInfo = CHART_TYPES.find((t) => t[0] === chartType) || CHART_TYPES[0];
  const toolbarEl = menu ? (
    <View style={{ flexDirection: 'row', alignItems: 'center', width: '100%', minHeight: 44, gap: 2 }}>
      {menu === 'type'
        ? CHART_TYPES.map(([id, label, icon]) => <OptBtn key={id} icon={icon} label={label} on={chartType === id} onPress={() => { setChartType(id); setMenu(null); }} />)
        : TFS.map((t) => <OptBtn key={t} label={t} on={tf === t} onPress={() => { setTf(t); setMenu(null); }} />)}
    </View>
  ) : (
    <View style={{ flexDirection: 'row', alignItems: 'center', width: '100%', minHeight: 44, gap: 6 }}>
      <TBtn fit icon={typeInfo[2]} label={typeInfo[1]} a11y="Chart type" onPress={() => setMenu('type')} />
      <TBtn fit label={tf} a11y="Timeframe" onPress={() => setMenu('tf')} />
      <View style={{ flex: 1 }} />
      <TBtn fit icon="bell" a11y={alertLine ? 'Remove alert line' : 'Create alert'} on={!!alertLine} onPress={toggleAlertLine} />
    </View>
  );

  // Bottom action bar: full width, fixed just above the app's navigation bar, like the mobile TradingView one.
  // Normal: full screen, chart menu, undo, redo, magnet, lock, show/hide, object tree. Full screen adds reset zoom.
  const actionsEl = (inFull) => (
    <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.bgAlt }}>
      {!inFull ? <BarBtn icon="maximize" label="Full screen" onPress={() => setFull(true)} /> : null}
      {!inFull ? <BarBtn icon="layout" label="Open chart menu" onPress={openMenu} /> : null}
      <BarBtn icon="corner-up-left" label="Undo" onPress={undo} disabled={hIdx === 0} />
      <BarBtn icon="corner-up-right" label="Redo" onPress={redo} disabled={hIdx >= history.length - 1} />
      <BarBtn custom={<MagnetIcon color={magnet ? c.blue : c.text} />} label={magnet ? 'Snap to price is on' : 'Snap to price is off'} on={magnet} onPress={() => setMagnet(!magnet)} />
      <BarBtn icon={locked ? 'lock' : 'unlock'} label={locked ? 'Unlock drawings' : 'Lock drawings'} on={locked} onPress={() => setLocked(!locked)} />
      <BarBtn icon={hide ? 'eye-off' : 'eye'} label={hide ? 'Show drawings' : 'Hide drawings'} on={hide} onPress={() => setHide(!hide)} />
      <BarBtn icon="layers" label="Object tree" onPress={() => setObjMenu('tree')} />
      {inFull ? <BarBtn icon="refresh-cw" label="Reset zoom" onPress={resetZoom} /> : null}
    </View>
  );

  // Vertical tool rail on the left edge of the chart: always open, drag it by the grip, scroll it, "···" opens every tool.
  // Hidden when you have no favorites, or when "Show favorites on chart" is off.
  const railEl = (maxH) => (favInfo.length && showFavBar ? (
    <DrawingRail
      items={favInfo.map(([id, label]) => ({ id, label }))}
      tool={tool}
      onPick={(id) => { setSelId(null); setTool(tool === id ? 'cursor' : id); }}
      onMore={() => setToolsOpen(true)}
      maxH={maxH}
      bounds={{ minX: -6, maxX: Math.max(0, winW - 60), minY: -4, maxY: Math.max(0, maxH - 120) }}
    />
  ) : null);

  // Panel shown while the alert line is on the chart: live price, Cancel and Create alert.
  const alertPanelEl = alertLine ? (
    <Card pad={12} style={{ gap: 10 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={8}><Icon name="bell" size={16} /><T v="h3">Alert on {sym}</T></Row>
        <T v="caption" mono muted>now {fmtPrice(sym, a.price)}</T>
      </Row>
      <Row style={{ alignItems: 'flex-end' }} gap={12}>
        <View>
          <T v="caption" muted>Alert price</T>
          <T v="h2" mono>{fmtPrice(sym, alertLine.price)}</T>
        </View>
        <T v="caption" muted style={{ flex: 1, textAlign: 'right' }}>{alertLine.price > a.price ? 'Above the current price' : alertLine.price < a.price ? 'Below the current price' : 'At the current price'}</T>
      </Row>
      <Row style={{ justifyContent: 'flex-end' }}>
        <Button small variant="ghost" label="Cancel" onPress={() => setAlertLine(null)} />
        <Button small icon="bell" label="Create alert" onPress={createFromAlertLine} />
      </Row>
    </Card>
  ) : null;

  // Floating toolbar over the top of the chart while a drawing is selected: grip, template, colours, text, width, line style, delete, more.
  // `top` is where it sits: under the header in the normal screen, at the top of the chart in full screen.
  const styleBar = (top) => (selDrawing && selDrawing.type === 'shape' && !locked && layout === '1' ? (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 56, right: 12, top }}>
      <ShapeStyleBar
        key={selDrawing.id}
        shape={selDrawing}
        onChange={(patch) => onStyle(selDrawing.id, patch)}
        onDelete={() => removeDrawing(selDrawing.id)}
        onText={() => openTextEdit(selDrawing)}
        onTemplate={() => setObjMenu('template')}
        onMore={() => setObjMenu('root')}
        bounds={{ minX: -50, maxX: Math.max(0, winW - 400), minY: -(top - 4), maxY: 400 }}
      />
    </View>
  ) : null);

  const chartEl = (h, inset = 0) => (
    layout === '1' ? (
      <CandleChart key={`main${resetN}`} candles={candles} height={h} topInset={inset} decimals={a.dec} type={chartType} tf={tf} zones={zones} lines={lines} shapes={shapes} markers={showMarkers ? markers : []} tool={locked ? 'cursor' : tool} hideDrawings={hide} magnet={magnet} onShape={onShape} selectedShape={selId} onSelectShape={setSelId} onShapeEdit={onShapeEdit} editable={!locked} onMarker={setMarker} selectedMarker={marker?.id} position={chartPos} onPosition={onPosition} alertLine={alertLine} onAlertLine={onAlertLine} prefs={prefs} ask={ask} openPositions={myPositions} />
    ) : (
      <Row style={{ flexWrap: 'wrap' }} gap={8}>
        {(layout === '2' ? ['15m', '1H'] : ['5m', '15m', '1H', '4H']).map((t) => (
          <View key={t} style={{ flexGrow: 1, flexBasis: 280 }}>
            <T v="caption" muted>{sym}, {t}</T>
            <CandleChart candles={candles.slice(layout === '2' ? 20 : 40)} height={layout === '2' ? Math.max(200, (h - 24) / 2) : 200} decimals={a.dec} type={chartType} tf={t} zones={zones} lines={lines} shapes={shapes} hideDrawings={hide} prefs={prefs} />
          </View>
        ))}
      </Row>
    )
  );

  /* ---------- Modals ---------- */
  const toolGrid = (items) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {items.map(([id, label, icon]) => (
        <ToolCard key={id} label={label} icon={icon} on={tool === id} fav={favTools.includes(id)} onPick={() => { setSelId(null); setTool(id); setToolsOpen(false); }} onFav={() => toggleFav(id)} />
      ))}
    </View>
  );
  const toolTabs = ['Favorites', 'Tools', ...TOOL_GROUPS.map((g) => g.label)];
  const favGroups = TOOL_GROUPS.map((g) => ({ g, items: g.tools.filter((t) => favTools.includes(t[0])) })).filter((x) => x.items.length);
  const drawingLine = (d) => {
    if (d.type === 'zone') return `${d.label} ${d.low.toFixed(a.dec)}–${d.high.toFixed(a.dec)}`;
    if (d.type === 'line') return `${d.label} ${d.price.toFixed(a.dec)}`;
    if (d.kind === 'text') return `Text: ${d.text}`;
    if (d.kind === 'hline') return `${d.label} ${d.pts[0].p.toFixed(a.dec)}`;
    return d.label;
  };

  // tall: the sheet keeps the same height on every tab, so a tab with one tool (or none) does not shrink it.
  const toolsSheet = (
    <Sheet
      tall
      visible={toolsOpen}
      onClose={() => setToolsOpen(false)}
      title="Drawings"
      footer={(
        <Row style={{ justifyContent: 'space-between' }}>
          <Row gap={12} style={{ flex: 1 }}>
            <Icon name="star" size={22} />
            <T v="h3" style={{ fontWeight: '500', flexShrink: 1 }}>Show favorites on chart</T>
          </Row>
          <MiniSwitch on={showFavBar} onChange={(v) => setSetting('favBar', v)} label="Show favorites on chart" />
        </Row>
      )}
    >
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 4 }}>
        {toolTabs.map((t) => <SheetTab key={t} label={t} on={toolTab === t} onPress={() => setToolTab(t)} />)}
      </ScrollView>

      {toolTab === 'Favorites' ? (
        favGroups.length ? favGroups.map(({ g, items }) => (
          <View key={g.id} style={{ gap: 8 }}>
            <T v="label" muted style={{ letterSpacing: 0.6 }}>{g.label.toUpperCase()}</T>
            {toolGrid(items)}
          </View>
        )) : <T v="small" muted>No favorites yet. Open a tab and tap ☆ on a tool to pin it to the chart.</T>
      ) : null}

      {toolTab === 'Tools' ? (
        <>
          <View style={{ gap: 8 }}>
            <T v="label">Chart layout</T>
            <Segmented options={['1', '2', '4']} value={layout} onChange={setLayout} />
          </View>
          <Row style={{ flexWrap: 'wrap' }} gap={8}>
            <Button small variant="secondary" icon="corner-up-left" label="Undo" onPress={undo} />
            <Button small variant="secondary" icon="corner-up-right" label="Redo" onPress={redo} />
            <Button small variant="secondary" icon="refresh-cw" label="Reset zoom" onPress={() => { resetZoom(); setToolsOpen(false); }} />
            <Button small variant="ghost" icon="trash-2" label="Delete all drawings" onPress={() => { commit([]); setSelId(null); }} />
          </Row>
          {drawings.length ? (
            <Card pad={0}>
              <T v="caption" muted style={{ padding: 12 }}>Your drawings</T>
              {drawings.map((d) => (
                <Row key={d.id} style={{ paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.border, flexWrap: 'wrap' }} gap={8}>
                  <Icon name={d.type === 'zone' ? 'square' : d.type === 'line' ? 'minus' : (ALL_TOOLS.find((t) => t[0] === d.kind) || [])[2] || 'edit-3'} size={15} />
                  <T v="small" mono style={{ flex: 1 }} numberOfLines={1}>{drawingLine(d)}</T>
                  {canAlert(d) ? <Button small variant="secondary" icon="bell" label="Create alert" onPress={() => { setToolsOpen(false); setTimeout(() => alertDrawing(d), 250); }} /> : null}
                  <Button small variant="ghost" icon="trash-2" label="Delete" onPress={() => removeDrawing(d.id)} />
                </Row>
              ))}
            </Card>
          ) : <T v="small" muted>Nothing drawn yet. Pick a tool and draw on the chart.</T>}
        </>
      ) : null}

      {TOOL_GROUPS.map((g) => (toolTab === g.label ? <View key={g.id}>{toolGrid(g.tools)}</View> : null))}
    </Sheet>
  );

  // Note text for the Text tool, or the words added to a drawing with the T button.
  const textSheet = (
    <Sheet
      visible={!!textDraft}
      onClose={() => setTextDraft(null)}
      title={textDraft && textDraft.edit ? 'Edit text' : 'Add text'}
      footer={<Row style={{ justifyContent: 'flex-end' }}><Button variant="ghost" label="Cancel" onPress={() => setTextDraft(null)} /><Button label={textDraft && textDraft.edit ? 'Save text' : 'Add to chart'} icon="check" onPress={saveText} /></Row>}
    >
      <Field label="Note" value={textVal} onChangeText={setTextVal} placeholder="What do you want to remember here?" autoFocus style={{ flexBasis: 'auto', flexGrow: 0 }} />
    </Sheet>
  );

  // The settings dialog of the selected drawing: Inputs, Style and Visibility.
  const shapeSheetEl = (
    <ShapeSettingsSheet
      visible={shapeSheet && !!selDrawing}
      onClose={() => setShapeSheet(false)}
      shape={selDrawing}
      asset={a}
      tfs={TFS}
      defaultAccount={riskBase}
      onApply={(patch) => selDrawing && onShapeEdit(selDrawing.id, patch)}
      onDelete={() => selDrawing && removeDrawing(selDrawing.id)}
      onAlert={selDrawing && canAlert(selDrawing) ? () => { const d = selDrawing; setShapeSheet(false); setTimeout(() => alertDrawing(d), 250); } : undefined}
    />
  );

  // The object menu behind the "···" of the drawing toolbar (and the layers button of the bottom bar).
  const objectSheet = (
    <ObjectMenuSheet
      visible={!!objMenu}
      startAt={objMenu || 'root'}
      onClose={() => setObjMenu(null)}
      shape={selDrawing && selDrawing.type === 'shape' ? selDrawing : null}
      shapes={drawings.filter((d) => d.type === 'shape')}
      tfs={TFS}
      hasTemplate={!!(selDrawing && templates[selDrawing.kind])}
      toolLabel={toolLabel}
      onSaveTemplate={saveTemplate}
      onApplyTemplate={applyTemplate}
      onResetStyle={resetStyle}
      onOrder={reorder}
      onClone={cloneDrawing}
      onLock={lockDrawing}
      onHide={hideDrawing}
      onRemove={removeDrawing}
      onSettings={() => setShapeSheet(true)}
      onEdit={onShapeEdit}
      onSelect={(id) => { setTool('cursor'); setSelId(id); }}
    />
  );

  // Chart settings modal: a list like a platform settings page, with a checkbox on each line. Colors opens the colour picker.
  const settingsSheet = (
    <Sheet
      visible={cfgOpen}
      onClose={() => setCfgOpen(false)}
      title={cfgView === 'colors' ? 'Chart colors' : 'Chart settings'}
      footer={cfgView === 'colors' ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <Button variant="ghost" icon="chevron-left" label="Back" onPress={() => setCfgView('list')} />
          <Button variant="secondary" icon="rotate-ccw" label="Reset colors" onPress={() => setPrefs({ up: null, down: null })} />
        </Row>
      ) : (
        <Row style={{ justifyContent: 'space-between' }}>
          <Button variant="ghost" icon="rotate-ccw" label="Reset all" onPress={() => setSetting('chartPrefs', {})} />
          <Button label="Done" icon="check" onPress={() => setCfgOpen(false)} />
        </Row>
      )}
    >
      {cfgView === 'colors' ? (
        <>
          <Segmented options={['Up candles', 'Down candles']} value={colorFor} onChange={setColorFor} />
          <ColorPicker
            key={colorFor}
            idPrefix={colorFor === 'Up candles' ? 'cu' : 'cd'}
            value={colorFor === 'Up candles' ? upHex : downHex}
            onChange={(hex) => setPrefs(colorFor === 'Up candles' ? { up: hex } : { down: hex })}
          />
          <Row gap={10} style={{ marginTop: 4 }}>
            <View style={{ flex: 1, height: 44, borderRadius: 10, backgroundColor: upHex, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#000', fontWeight: '800', fontSize: 12 }}>UP</Text></View>
            <View style={{ flex: 1, height: 44, borderRadius: 10, backgroundColor: downHex, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#000', fontWeight: '800', fontSize: 12 }}>DOWN</Text></View>
          </Row>
          <T v="caption" muted>Used for candles, the line chart, the last price line and the price tag.</T>
        </>
      ) : (
        <>
          <View style={{ gap: 8 }}>
            <T v="h3">Chart style</T>
            <T v="caption" muted>Chart line type and appearance of bars</T>
            <Segmented options={CHART_TYPES.map((t) => t[1])} value={typeInfo[1]} onChange={(label) => { const t = CHART_TYPES.find((x) => x[1] === label); if (t) setChartType(t[0]); }} />
          </View>
          <View style={{ gap: 8 }}>
            <T v="h3">Timeframe</T>
            <Row style={{ flexWrap: 'wrap' }} gap={6}>
              {TFS.map((t) => <Chip key={t} label={t} on={tf === t} onPress={() => setTf(t)} />)}
            </Row>
          </View>
          <View style={{ gap: 8 }}>
            <T v="h3">Chart layout</T>
            <Segmented options={['1', '2', '4']} value={layout} onChange={setLayout} />
          </View>

          <View>
            <PrefRow first title="Event markers" sub="Show the news and event markers on the chart" on={showMarkers} onToggle={() => setShowMarkers(!showMarkers)} />
            <PrefRow title="Show drawings" sub="Show your zones, levels and drawings" on={!hide} onToggle={() => setHide(!hide)} />
            <PrefRow title="Snap to price" sub="Drawings snap to the nearest open, high, low or close" on={magnet} onToggle={() => setMagnet(!magnet)} />
            <PrefRow title="Lock drawings" sub="Stop new drawings and editing while you move around the chart" on={locked} onToggle={() => setLocked(!locked)} />
            {PREF_ROWS.map(([key, title, sub]) => (
              <PrefRow key={key} title={title} sub={sub} on={!!prefs[key]} onToggle={() => setPrefs({ [key]: !prefs[key] })} />
            ))}
            <Pressable
              onPress={() => setCfgView('colors')}
              accessibilityRole="button"
              accessibilityLabel="Colors"
              style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: 1, borderTopColor: c.border }, pressed && { opacity: 0.7 }]}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <T v="h3">Colors</T>
                <T v="caption" muted>Customize color scheme</T>
              </View>
              <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: upHex, borderWidth: 1, borderColor: c.borderStrong }} />
              <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: downHex, borderWidth: 1, borderColor: c.borderStrong }} />
              <Icon name="chevron-right" size={16} color={c.muted} />
            </Pressable>
          </View>
        </>
      )}
    </Sheet>
  );

  const alertSheet = (
    <CreateAlertSheet
      visible={!!alertFor}
      asset={sym}
      drawing={alertFor && alertFor.type !== 'price' ? alertFor : null}
      onClose={() => setAlertFor(null)}
      onCreated={(p) => {
        if (alertFor && alertFor.id) commit(drawings.map((d) => (d.id === alertFor.id ? { ...d, alert: true } : d)));
        setAlertLine(null);
        setToast(`Alert created: ${p.asset} ${p.condition.toLowerCase()} ${p.target}. It fires on price only.`);
      }}
    />
  );

  return (
    <Frame active="markets">
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        {/* Stage: the chart fills this whole area as the background */}
        <View style={{ flex: 1, backgroundColor: c.bg }} onLayout={(e) => setStageH(e.nativeEvent.layout.height)}>
          {stageH > 0 ? (
            layout === '1' ? (
              <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>
                {chartEl(stageH, topInset)}
              </View>
            ) : (
              <ScrollView style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} contentContainerStyle={{ paddingTop: topInset, paddingHorizontal: 16, paddingBottom: 48 }}>
                {chartEl(stageH - topInset)}
              </ScrollView>
            )
          ) : null}

          {/* Vertical tool rail: always open, drag it by the grip, only the tools you starred, "···" for all of them */}
          {stageH > 0 && layout === '1' ? (
            <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: topInset, bottom: 36 }}>
              {railEl(Math.max(80, stageH - topInset - 80))}
            </View>
          ) : null}

          {/* Header and top bar: full width, same colour as the chart. Nothing is left under the buttons,
              so the chart box starts right below them. The pair name shows with the percentage it moved today,
              not the price (the price is on the chart's price axis). */}
          <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>
            <View
              pointerEvents="box-none"
              onLayout={(e) => setTopInset(e.nativeEvent.layout.y + e.nativeEvent.layout.height)}
              style={{ backgroundColor: c.bg, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 0 }}
            >
              <Row style={{ justifyContent: 'space-between', marginBottom: 0, gap: 12 }}>
                <Row gap={12} style={{ flexShrink: 1 }}>
                  <Pressable onPress={() => navigation.goBack()} hitSlop={8} style={{ width: 40, height: 40, marginLeft: -8, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel="Back"><Icon name="chevron-left" size={22} /></Pressable>
                  <View style={{ flexShrink: 1 }}>
                    <T v="small" muted numberOfLines={1}>{a.name}</T>
                    <Row style={{ alignItems: 'flex-end', flexWrap: 'wrap' }} gap={12}>
                      <T v="h1">{sym}</T>
                      <Delta value={a.chg} size={15} style={{ marginBottom: 4 }} />
                    </Row>
                    {showSessions ? <SessionLine always={always} /> : null}
                  </View>
                </Row>
              </Row>
              {toolbarEl}
            </View>
          </View>

          {/* Drawing toolbar: grip, template, colours, text, width, line style, delete and more, over the top of the chart */}
          {stageH > 0 ? styleBar(topInset + 8) : null}

          {/* Alert panel, position panel, event note and alert toast, floating to the right of the tool rail */}
          {(marker && showMarkers) || toast || pos || alertLine ? (
            <View pointerEvents="box-none" style={{ position: 'absolute', left: 60, right: 16, bottom: 40, gap: 8 }}>
              {marker && showMarkers ? (
                <Card ai>
                  <Row style={{ justifyContent: 'space-between' }}><Row><AITag label="What moved price here" /></Row><Pressable onPress={() => setMarker(null)} hitSlop={10}><Icon name="x" size={16} /></Pressable></Row>
                  <T v="h3" style={{ marginTop: 8 }}>{marker.title}</T>
                  <T v="small" muted>{marker.detail}</T>
                </Card>
              ) : null}
              {toast ? (
                <Row style={{ padding: 12, borderRadius: 10, borderWidth: 2, borderColor: c.text, backgroundColor: c.surface }}>
                  <T bold>✓</T><T v="small" style={{ flex: 1 }}>{toast}</T>
                  <Button small variant="ghost" label="View alerts" onPress={() => navigation.navigate('Main', { tab: 'alerts', ts: Date.now() })} />
                </Row>
              ) : null}
              {alertPanelEl}
              {pos && money ? (
                <Card pad={12} style={{ gap: 10 }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <T v="h3">{pos.dir === 'Long' ? 'Buy' : 'Sell'} {sym}</T>
                    <T v="caption" mono muted>Entry {fmtPrice(sym, pos.entry)} · {stamp(pos.time)}</T>
                  </Row>
                  <Row style={{ alignItems: 'flex-start', flexWrap: 'wrap' }} gap={12}>
                    <Field label={`Size (${sizeUnit(a)})`} value={String(pos.size)} onChangeText={(v) => onPosition({ size: v })} keyboardType="decimal-pad" style={{ flexGrow: 0, flexBasis: 110 }} />
                    <Stat label="You risk" style={{ minWidth: 80 }}><T v="h3" mono style={{ color: c.red }}>−{usd(money.risk)}</T><T v="caption" muted>{money.riskPct.toFixed(2)}% of {usd(riskBase)}</T></Stat>
                    <Stat label="You could make" style={{ minWidth: 80 }}><T v="h3" mono style={{ color: c.green }}>+{usd(money.reward)}</T><T v="caption" muted>{money.rr.toFixed(2)} : 1</T></Stat>
                  </Row>
                  {money.riskPct > settings.maxRisk + 0.0001 ? <T v="caption" bold>⚠ {money.riskPct.toFixed(2)}% is above your {settings.maxRisk}% per-trade limit.</T> : null}
                  <Row style={{ justifyContent: 'flex-end' }}>
                    <Button small variant="ghost" label="Cancel" onPress={() => setPos(null)} />
                    <Button small icon="arrow-right" label="Continue" disabled={!(money.size > 0)} onPress={continueTrade} />
                  </Row>
                </Card>
              ) : null}
            </View>
          ) : null}
        </View>

        {/* Bottom action bar: 100% width, sits directly above the app navigation bar */}
        {actionsEl(false)}
      </View>

      {!full ? toolsSheet : null}
      {!full ? textSheet : null}
      {!full ? shapeSheetEl : null}
      {!full ? objectSheet : null}
      {!full ? settingsSheet : null}
      {!full ? alertSheet : null}

      <Sheet visible={tradePrompt} onClose={() => setTradePrompt(false)} title={`Trade ${sym}`} footer={
        <Button variant="secondary" label="Cancel" onPress={() => setTradePrompt(false)} />
      }>
        <T v="small" muted>Pick a direction, then drag the stop loss or take profit lines.</T>
        <Row gap={10}>
          <Button style={{ flex: 1 }} icon="trending-up" label="Buy" onPress={() => chooseTradeDirection('Long')} />
          <Button style={{ flex: 1 }} variant="secondary" icon="trending-down" label="Sell" onPress={() => chooseTradeDirection('Short')} />
        </Row>
      </Sheet>

      {/* Chart menu: cards for everything. Chart settings and Tools open their own modal; the rest open inside this one.
          Trade entry is the last option, one full-width card at the bottom of the modal. */}
      <Sheet
        visible={secOpen}
        onClose={() => setSecOpen(false)}
        title={menuTitle}
        footer={section !== 'home' ? (
          <Row style={{ justifyContent: 'space-between' }}>
            <Button variant="ghost" icon="chevron-left" label="Back" onPress={() => setSection('home')} />
            <Button variant="secondary" label="Close" onPress={() => setSecOpen(false)} />
          </Row>
        ) : null}
      >
        {section === 'home' ? (
          <>
            <Row style={{ flexWrap: 'wrap' }} gap={10}>
              {MENU.map(([key, title, icon, sub]) => <MenuCard key={key} icon={icon} title={title} sub={sub} inverted={INVERTED.includes(key)} onPress={() => pickMenu(key)} />)}
            </Row>
            <MenuCard full inverted={INVERTED.includes('trade')} icon="trending-up" title="Trade entry" sub="Buy or sell with draggable SL and TP" onPress={() => pickMenu('trade')} />
          </>
        ) : null}

        {section === 'brief' ? <AIBrief sym={sym} candles={candles} tf={tf} /> : null}
        {section === 'edge' ? <MyEdge sym={sym} /> : null}
        {section === 'news' ? <NewsEvents sym={sym} /> : null}
        {section === 'corr' ? <Correlations sym={sym} /> : null}
        {section === 'sent' ? <Sentiment /> : null}
      </Sheet>

      {/* Full screen: same layout as the normal screen. No side padding, so the chart and prices reach both walls,
          and nothing sits between the header, the buttons and the chart box. */}
      <Modal visible={full} animationType="fade" onRequestClose={() => setFull(false)} supportedOrientations={['portrait', 'landscape']}>
        <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
          <View style={{ flex: 1, paddingTop: 12, backgroundColor: c.bg }}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start', paddingHorizontal: 12 }}>
              <View>
                <Row gap={10}>
                  <T v="h2">{sym}</T>
                  <Delta value={a.chg} size={13} />
                </Row>
                {showSessions ? <SessionLine always={always} /> : null}
              </View>
              <Pressable onPress={() => setFull(false)} hitSlop={8} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel="Exit full screen"><Icon name="minimize" size={20} /></Pressable>
            </Row>
            {/* Same colour as the chart: no card, no gap, so the top bar and chart are one surface */}
            <View style={{ backgroundColor: c.bg, paddingHorizontal: 12 }}>
              {toolbarEl}
            </View>
            {/* The chart takes all the space left above the action bar and goes edge to edge. It keeps the same space under its box for the time labels as the normal screen. */}
            <View style={{ flex: 1 }} onLayout={(e) => setFsBoxH(Math.round(e.nativeEvent.layout.height))}>
              {chartEl(fsH)}
              {layout === '1' ? <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 36 }}>{railEl(Math.max(80, fsH - 80))}</View> : null}
              {styleBar(8)}
              {alertPanelEl ? <View pointerEvents="box-none" style={{ position: 'absolute', left: 60, right: 4, bottom: 40, gap: 8 }}>{alertPanelEl}</View> : null}
            </View>
          </View>
          {actionsEl(true)}
          {toolsSheet}
          {textSheet}
          {shapeSheetEl}
          {objectSheet}
          {alertSheet}
        </SafeAreaView>
      </Modal>
    </Frame>
  );
}

function NewsEvents({ sym }) {
  const { news, loading } = useMarketNews();
  const { upcoming } = useEconomicCalendar();
  const ccys = currenciesOf(sym);
  const words = [sym, sym.replace('/', ''), ...ccys, assetBy(sym).name.split(' ')[0]].map((w) => w.toLowerCase());
  const items = news.filter((n) => (n.tags || []).some((t) => ccys.includes(t) || sym.includes(t))
    || String(n.affects || '').includes(sym)
    || words.some((w) => w.length > 2 && String(n.headline || '').toLowerCase().includes(w))).slice(0, 8);
  const events = upcoming.filter((e) => ccys.includes(e.ccy || e.tag) || (e.affects || []).includes(sym)).slice(0, 4);
  return (
    <View style={{ gap: 8 }}>
      {events.length ? events.map((e) => (
        <Card key={e.id}><Row><Icon name="calendar" size={16} /><T v="h3" style={{ flex: 1 }}>{e.label}</T><T mono>{e.day} {e.time}</T></Row></Card>
      )) : <T v="small" muted>No scheduled releases for {sym} in this week's calendar.</T>}
      {items.map((n) => (
        <Card key={n.id}>
          <T v="h3">{n.headline}</T>
          <T v="caption" muted>{n.source}, {n.time}</T>
          {n.summary ? <T v="small" style={{ marginTop: 8 }}>✦ {n.summary}</T> : null}
        </Card>
      ))}
      {!items.length && !loading ? <T v="small" muted>No recent headlines about {sym}.</T> : null}
    </View>
  );
}
