import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Pressable, ScrollView, Modal, Text, TextInput, KeyboardAvoidingView, BackHandler, PanResponder, StatusBar } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors as c } from '../../../theme/tokens';
import { Frame } from '../../../navigation/Frame';
import { useAssetCandles } from '../hooks/useAssetCandles';
import { useAssetIcon } from '../hooks/useAssetIcons';
import AssetIcon from '../../../components/ui/AssetIcon';
import { useLiveAssets } from '../hooks/useLiveAssets';
import CandleChart, { CHART_DEFAULTS } from '../../../components/charts/CandleChart';
import ColorPicker from '../../../components/ui/ColorPicker';
import CreateAlertSheet from '../../alerts/components/CreateAlertSheet';
import ShapeStyleBar from '../components/ShapeStyleBar';
import ShapeSettingsSheet from '../components/ShapeSettingsSheet';
import DrawingRail from '../components/DrawingRail';
import ObjectMenuSheet from '../components/ObjectMenuSheet';
import PositionSheet from '../../../components/sheet/PositionSheet';
import { WhiteSheet, WConfirmOverlay, W, WText, WField, WButton, WChip, WSegmented, WPanel } from '../../../components/sheet/WhiteSheet';
import { TOOL_GROUPS, ALL_TOOLS, toolLabel, DEFAULT_FAVS, STYLE_KEYS } from '../data/drawingTools';
import { T, Card, Row, Segmented, Delta, Icon, Button, AITag, CheckRow, Disclaimer, Chip, Bar, Sheet, Field, Stat, signed, useLayout } from '../../../components/ui';
import { KV } from '../../../components/domain';
import { assets, assetBy, fmtPrice } from '../../../data/assets';
import { AIBrief, MyEdge, Correlations, Sentiment, eventMarkers } from '../components/AssetInsights';
import { currenciesOf } from '../../strategy/tradeChecks';
import { useMarketNews } from '../../news/hooks/useMarketNews';
import { useEconomicCalendar } from '../../calendar/hooks/useEconomicCalendar';
import { vpu, sizeDec, sizeUnit, usd, positionMoney, riskBaseOf, lotSpec, normalizeVolume, marginRequired, amountAt } from '../../trading/risk';
import { useStore } from '../../../app/store';
import { useLiveAnalysis } from '../hooks/useLiveAnalysis';
import { findEntrySignal } from '../analysis/entrySignal';
import AnalysisOverlay from '../components/analysis/AnalysisOverlay';
import AnalysisFloatingPanel from '../components/analysis/AnalysisFloatingPanel';
import { setCurrentAnalysisContext, setLatestAnalysis } from '../analysisContext';

const AMBER = '#F5B54A';
// The "+" menu is always white (also in dark mode), so its colours are fixed here and do not follow the theme.
const MENU_WHITE = '#FFFFFF';
const MENU_INK = '#0B0B0F';
const MENU_SOFT = '#F3F4F6';
const MENU_LINE = '#E5E7EB';
const MENU_MUTED = '#6B7280';

// The asset that is open right now, kept in memory only (no settings, no API). The Markets screen can read it with
// getLastOpenAsset() to take the user back into the same asset after a visit to another tab. Pressing Back clears it.
let lastOpenAsset = null;
export const getLastOpenAsset = () => lastOpenAsset;
export const clearLastOpenAsset = () => { lastOpenAsset = null; };

// '1m' is one minute, '1M' is one month.
const TFS = ['1m', '5m', '15m', '1H', '4H', '1D', '1W', '1M'];
const CHART_TYPES = [['candles', 'Candles', 'bar-chart-2'], ['line', 'Line', 'trending-up']];
// Drawings an alert can be made from.
const canAlert = (d) => d && d.type === 'shape' && (d.kind === 'hline' || d.kind === 'rect');

// Cards shown in the “+” menu. 'home' is the card grid itself. Chart settings has its own gear button and the
// drawing tools their own pencil button. Trade entry is not in this list: it is one full-width card under the grid.
const MENU = [
  ['analysis', 'AI chart analysis', 'activity', 'Draws structure and levels on the chart, then explains them'],
  ['brief', 'AI brief', 'cpu', 'Structure, levels, events, scenarios'],
  ['edge', 'My edge', 'layers', 'Does the setup fit your rules'],
  ['news', 'News & events', 'file-text', 'What could move this market'],
  ['corr', 'Correlations', 'hash', 'What moves with or against it'],
  ['sent', 'Market mood', 'thermometer', 'Risk-on or risk-off, from the news'],
];
// Tiles in the hub, by section: [key, label, icon]. 'alert' and 'settings' act straight away instead of opening a page.
const HUB = [
  ['AI & insights', [['analysis', 'AI analysis', 'activity'], ['brief', 'AI brief', 'cpu'], ['edge', 'My edge', 'layers'], ['news', 'News', 'file-text'], ['corr', 'Correlations', 'hash'], ['sent', 'Market mood', 'thermometer']]],
  ['Chart', [['alert', 'Alert', 'bell'], ['settings', 'Settings', 'settings']]],
];
// Menu cards drawn inverted (white in dark mode, dark in light mode), like the Overview page.
const INVERTED = ['edge', 'trade'];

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
 * One choice shown when the toolbar switches to the chart type or timeframe picker. Each takes an equal share of the width, so nothing scrolls.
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

/** One icon in the row above the toolbar. Each takes an equal share of the full width. `on` turns it blue. */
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

/** One button of the main toolbar: an icon or a short text. No dividers: only the top and bottom lines of the bar show. */
function ToolbarBtn({ icon, text, chevron, label, onPress, on, grow = 1, first }) {
  const color = on ? c.blue : c.text;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!on }}
      style={({ pressed }) => [{ flexGrow: grow, flexShrink: 1, flexBasis: 0, minWidth: 0, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2, opacity: pressed ? 0.6 : 1 }]}
    >
      {icon ? <Icon name={icon} size={19} color={color} /> : null}
      {text ? <Text numberOfLines={1} adjustsFontSizeToFit style={{ color, fontWeight: '700', fontSize: 13, flexShrink: 1 }}>{text}</Text> : null}
      {chevron ? <Icon name="chevron-down" size={13} color={c.muted} /> : null}
    </Pressable>
  );
}

/**
 * Toolbar button for the pair and the timeframe. A tap does what it always did (opens the picker).
 * Put your finger on it and drag up or down (no need to wait): a wheel pops up above the button and turns
 * smoothly under your finger. The centred item is the choice, the others fade out towards the edges, and the
 * wheel loops around at both ends. Drag up for the next item, down for the previous one. Let go to choose it.
 * Holding still for a moment also opens the wheel.
 */
const SCRUB_HOLD = 280; // ms to hold before the wheel opens on its own
const ROW_H = 32;       // height of one wheel row; also the finger travel (px) per item
const mod = (a, n) => ((a % n) + n) % n;

/** Currency icon for a pair in the wheel. */
function WheelIcon({ sym }) {
  const icon = useAssetIcon(sym);
  return <AssetIcon sym={sym} icon={icon} size={20} />;
}

function ScrubBtn({ text, label, chevron, grow = 1, first, options, value, onSelect, onTap, withIcon }) {
  const [scrub, setScrub] = useState(null); // null, or the wheel position (a fractional index while it turns)
  const [bw, setBw] = useState(0);          // measured width of the button
  const latest = useRef({});
  latest.current = { options, value, onSelect, onTap };
  const st = useRef({ timer: null, active: false, moved: false, start: 0, pos: 0, base: 0, lastDy: 0 });
  // Opens the wheel at the current item. baseDy is where the finger already is, so the wheel does not jump.
  const begin = (baseDy) => {
    const g = st.current;
    clearTimeout(g.timer);
    const { options: o, value: v } = latest.current;
    const at = Math.max(0, o.indexOf(v));
    g.active = true; g.start = at; g.pos = at; g.base = baseDy;
    setScrub(at);
  };
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => !st.current.active,
    onPanResponderGrant: () => {
      const g = st.current;
      g.active = false; g.moved = false; g.lastDy = 0;
      clearTimeout(g.timer);
      g.timer = setTimeout(() => begin(g.lastDy), SCRUB_HOLD);
    },
    onPanResponderMove: (_, d) => {
      const g = st.current;
      g.lastDy = d.dy;
      if (!g.active) {
        if (Math.abs(d.dy) > 8 && Math.abs(d.dy) > Math.abs(d.dx)) begin(d.dy);        // a vertical drag starts it straight away
        else if (Math.abs(d.dx) > 12) { g.moved = true; clearTimeout(g.timer); return; } // sideways: not for us
        else return;
      }
      g.pos = g.start + (-(d.dy - g.base)) / ROW_H; // continuous, so the wheel turns with the finger
      setScrub(g.pos);
    },
    onPanResponderRelease: () => {
      const g = st.current;
      clearTimeout(g.timer);
      const { options: o, value: v, onSelect: pick, onTap: tap } = latest.current;
      if (g.active) {
        g.active = false;
        setScrub(null);
        const chosen = o[mod(Math.round(g.pos), o.length)];
        if (chosen !== undefined && chosen !== v) pick(chosen);
      } else if (!g.moved) tap();
    },
    onPanResponderTerminate: () => { const g = st.current; clearTimeout(g.timer); g.active = false; setScrub(null); },
  })).current;
  useEffect(() => () => clearTimeout(st.current.timer), []);

  const on = scrub !== null;
  const n = options.length;
  // How many items show on each side of the centre. Never more than fit without repeating an item.
  const half = Math.min(3, Math.floor((n - 1) / 2));
  const cardH = ROW_H * (2 * half + 1) + 16;
  const cardW = Math.max(bw, 116);
  const centre = on ? Math.round(scrub) : 0;
  const rows = [];
  if (on) {
    for (let k = -half - 1; k <= half + 1; k += 1) {
      const off = centre + k - scrub; // distance from the middle, in rows
      const dist = Math.abs(off);
      if (dist > half + 0.6) continue;
      const opacity = Math.max(0, 1 - dist * 0.3) * Math.min(1, (half + 0.6 - dist) / 0.6);
      rows.push({ k, opt: options[mod(centre + k, n)], off, opacity, sel: k === 0 });
    }
  }
  return (
    <View
      {...pan.panHandlers}
      onLayout={(e) => setBw(e.nativeEvent.layout.width)}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Drag up or down on this button to change it"
      style={{ flexGrow: grow, flexShrink: 1, flexBasis: 0, minWidth: 0, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2, zIndex: on ? 30 : 0 }}
    >
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: on ? c.blue : c.text, fontWeight: '700', fontSize: 13, flexShrink: 1 }}>{on ? String(options[mod(centre, n)]) : text}</Text>
      {chevron ? <Icon name="chevron-down" size={13} color={c.muted} /> : null}
      {on ? (
        <View pointerEvents="none" style={{ position: 'absolute', bottom: 56, left: first ? 0 : (bw - cardW) / 2, width: cardW, height: cardH, borderRadius: 14, backgroundColor: c.btn, overflow: 'hidden', opacity: 0.96 }}>
          {rows.map(({ k, opt, off, opacity, sel }) => (
            <View key={`row${k}`} style={{ position: 'absolute', left: 0, right: 0, top: cardH / 2 - ROW_H / 2 + off * ROW_H, height: ROW_H, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, opacity }}>
              {withIcon ? <WheelIcon sym={String(opt)} /> : null}
              <Text numberOfLines={1} style={{ color: c.btnText, fontSize: sel ? 16 : 14, fontWeight: sel ? '800' : '500' }}>{String(opt)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Order types, MT5 style: direction is part of the type, except Market where the Sell / Buy buttons pick it. */
const TICKET_TABS = [
  { key: 'Market', label: 'Market', order: 'Market', dir: null },
  { key: 'Buy Limit', label: 'Buy Limit', order: 'Limit', dir: 'Long' },
  { key: 'Sell Limit', label: 'Sell Limit', order: 'Limit', dir: 'Short' },
  { key: 'Buy Stop', label: 'Buy Stop', order: 'Stop', dir: 'Long' },
  { key: 'Sell Stop', label: 'Sell Stop', order: 'Stop', dir: 'Short' },
  { key: 'Buy Stop Limit', label: 'Buy Stop Limit', order: 'Stop limit', dir: 'Long' },
  { key: 'Sell Stop Limit', label: 'Sell Stop Limit', order: 'Stop limit', dir: 'Short' },
];
// The ticket is always white, like a trading platform's order ticket, in dark mode too.
const TK = { bg: '#F7F7F8', field: '#FFFFFF', line: '#E4E4E8', ink: '#1B1B1F', muted: '#7C7C84', blue: '#1E7BE6', red: '#D93025', green: '#168A4A' };
const toNum = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return Number.isFinite(n) ? n : null; };

/** One row of the ticket: label on the left, the value you type on the right, a small up / down stepper at the end. */
function TicketField({ label, value, onChange, onStep, unit, placeholder, tint }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 46, borderRadius: 10, borderWidth: 1, borderColor: TK.line, backgroundColor: TK.field, paddingLeft: 12 }}>
      {tint ? <View style={{ width: 4, height: 18, borderRadius: 2, backgroundColor: tint, marginRight: 10 }} /> : null}
      <Text style={{ color: TK.ink, fontSize: 13.5, fontWeight: '500', flex: 1 }} numberOfLines={1}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor="#A8A8B0"
        keyboardType="decimal-pad"
        selectTextOnFocus
        accessibilityLabel={label}
        style={{ minWidth: 80, textAlign: 'right', color: TK.ink, fontSize: 14, fontWeight: '600', paddingVertical: 6 }}
      />
      {unit ? <Text style={{ color: TK.muted, fontSize: 12, marginLeft: 6 }}>{unit}</Text> : null}
      <View style={{ width: 40, alignItems: 'center', justifyContent: 'center' }}>
        <Pressable onPress={() => onStep(1)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${label} up`} style={{ height: 20, width: 32, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="chevron-up" size={14} color={TK.muted} />
        </Pressable>
        <Pressable onPress={() => onStep(-1)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${label} down`} style={{ height: 20, width: 32, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="chevron-down" size={14} color={TK.muted} />
        </Pressable>
      </View>
    </View>
  );
}

const HUE = { analysis: '#4C8DFF', brief: '#A78BFA', edge: '#2EBD85', news: '#F5A524', corr: '#38BDF8', sent: '#F6677D' };

/**
 * One line in the "+" menu: the icon sits on the LEFT in a coloured tile, then the title and one line about it,
 * then a chevron. One per line, full width, so the icons line up down the left edge. Always light, because the menu is white.
 */
function HubRow({ icon, title, hint, on, first, hue, onPress }) {
  const tone = hue || (on ? '#2F6BFF' : MENU_INK);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${hint}`}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 68, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: first ? 0 : 1, borderTopColor: MENU_LINE }, pressed && { backgroundColor: '#E9EBEF' }]}
    >
      <View style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: hue ? `${hue}26` : MENU_WHITE, borderWidth: hue ? 0 : 1, borderColor: MENU_LINE, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={20} color={tone} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text numberOfLines={1} style={{ color: MENU_INK, fontSize: 15, fontWeight: '700' }}>{title}</Text>
        <Text numberOfLines={2} style={{ color: on ? '#2F6BFF' : MENU_MUTED, fontSize: 12.5, lineHeight: 16 }}>{hint}</Text>
      </View>
      <Icon name="chevron-right" size={18} color="#9CA3AF" />
    </Pressable>
  );
}

/**
 * A drawing tool as a row in the Drawings sheet: one tool per line, full width. Tap to use it, tap the star to pin it
 * to (or remove it from) the chart's tool rail. The tool in use is filled solid.
 */
function ToolCard({ label, icon, on, fav, onPick, onFav }) {
  const fg = on ? '#FFFFFF' : W.ink;
  return (
    <Pressable
      onPress={onPick}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!on }}
      style={({ pressed }) => [{ width: '100%', height: 50, borderRadius: 12, paddingLeft: 14, paddingRight: 6, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: on ? W.ink : W.bg, borderWidth: 1, borderColor: on ? W.ink : W.line }, pressed && { opacity: 0.7 }]}
    >
      <Icon name={icon} size={18} color={fg} />
      <Text numberOfLines={1} style={{ flex: 1, color: fg, fontSize: 14, fontWeight: on ? '700' : '500' }}>{label}</Text>
      <Pressable
        onPress={onFav}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={fav ? `Remove ${label} from favorites` : `Add ${label} to favorites`}
        accessibilityState={{ selected: fav }}
        style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center' }}
      >
        <Text style={{ color: fav ? AMBER : on ? '#FFFFFF' : W.muted, fontSize: 19 }}>{fav ? '★' : '☆'}</Text>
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
      style={({ pressed }) => [{ minHeight: 44, paddingHorizontal: 16, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? W.ink : W.soft }, pressed && { opacity: 0.7 }]}
    >
      <Text numberOfLines={1} style={{ color: on ? '#FFFFFF' : W.ink, fontWeight: on ? '800' : '600', fontSize: 14 }}>{label}</Text>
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
      style={{ width: 56, height: 32, borderRadius: 16, borderWidth: 1, borderColor: on ? W.ink : W.line, backgroundColor: on ? W.ink : W.soft, justifyContent: 'center', paddingHorizontal: 3, alignItems: on ? 'flex-end' : 'flex-start' }}
    >
      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: on ? '#FFFFFF' : W.muted }} />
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
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: W.line }, pressed && { opacity: 0.7 }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <WText size={15} bold>{title}</WText>
        {sub ? <WText size={12} muted>{sub}</WText> : null}
      </View>
      <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: on ? 0 : 2, borderColor: W.line, backgroundColor: on ? W.ink : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {on ? <Icon name="check" size={16} color="#FFFFFF" /> : null}
      </View>
    </Pressable>
  );
}

/** A titled card in the chart settings: small uppercase heading, then its rows. */
function Group({ title, note, children }) {
  return (
    <View style={{ gap: 8 }}>
      <WText size={12} muted bold style={{ letterSpacing: 1, paddingHorizontal: 4 }}>{String(title).toUpperCase()}</WText>
      <View style={{ borderRadius: 16, borderWidth: 1, borderColor: W.line, backgroundColor: W.soft, paddingHorizontal: 14, paddingVertical: 4 }}>{children}</View>
      {note ? <WText size={12} muted style={{ paddingHorizontal: 4 }}>{note}</WText> : null}
    </View>
  );
}

/** A control row inside a Group (label on top, control under it). */
function CtlRow({ title, sub, children }) {
  return (
    <View style={{ gap: 8, paddingVertical: 12 }}>
      <View style={{ gap: 2 }}>
        <WText size={15} bold>{title}</WText>
        {sub ? <WText size={12} muted>{sub}</WText> : null}
      </View>
      {children}
    </View>
  );
}

const CFG_TABS = [['chart', 'Chart', 'bar-chart-2'], ['display', 'Display', 'monitor'], ['lines', 'Lines', 'minus'], ['draw', 'Drawing', 'edit-2']];

export default function AssetDetailScreen({ route, navigation }) {
  const sym = route.params?.sym || 'EUR/USD';
  const a = assetBy(sym);
  const { height: winH, width: winW } = useLayout();
  const landscape = winW > winH;   // sideways: the asset name and price are hidden so the chart gets the room
  const { settings, setSetting, positions, trades, account, marketList, updateTrade } = useStore();
  const riskBase = riskBaseOf(settings, account.equity); // risk % is worked out from this fixed amount, not live equity
  const [tf, setTf] = useState('1H');
  useLiveAssets([sym]);                                   // live price + change from the backend
  const liveCandles = useAssetCandles(sym, tf);           // real candles, null until the backend answers
  const candles = liveCandles || [];
  const always = a.cat === 'Crypto';
  const { events: calEvents } = useEconomicCalendar();
  const markers = useMemo(() => eventMarkers(candles, calEvents, sym), [candles, calEvents, sym]);
  const hasPx = Number.isFinite(a.price);

  // Remember which asset is open (in memory only, no settings and no API), so the Markets screen can bring the
  // user back to it after a visit to another tab. Only a real "back" (button, swipe or hardware) forgets it.
  useEffect(() => { lastOpenAsset = sym; }, [sym]);
  useEffect(() => {
    const unsub = navigation.addListener('beforeRemove', (e) => {
      const type = e && e.data && e.data.action ? e.data.action.type : null;
      // Only a jump to another tab (a plain NAVIGATE) keeps the asset remembered. Back, reset or log out forget it.
      if (type && type !== 'NAVIGATE') lastOpenAsset = null;
    });
    return unsub;
  }, [navigation]);

  // No candles: "Loading chart…" at first. If nothing arrives after a few seconds the chart says so plainly, so a
  // dead connection does not look like an empty market. (No network library is used: this is a timeout.)
  const [waited, setWaited] = useState(false);
  const haveCandles = !!liveCandles;
  useEffect(() => {
    setWaited(false);
    if (haveCandles) return undefined;
    const t = setTimeout(() => setWaited(true), 8000);
    return () => clearTimeout(t);
  }, [sym, tf, haveCandles]);
  const chartEmptyText = liveCandles
    ? 'No chart data for this market yet'
    : waited
      ? 'No internet connection, or the market data can\'t be reached. Check your connection and try again.'
      : 'Loading chart…';

  const [chartType, setChartType] = useState('candles'); // 'candles' | 'line'
  const [menu, setMenu] = useState(null); // 'type' | 'tf' | null
  const [layout, setLayout] = useState('1');
  const [tool, setTool] = useState('cursor');
  const [toolsOpen, setToolsOpen] = useState(false); // the drawings panel above the toolbar
  const [drawRow, setDrawRow] = useState(false); // undo, redo, magnet... row above the toolbar
  const [symOpen, setSymOpen] = useState(false); // pair picker
  const [symQuery, setSymQuery] = useState('');
  const stash = useRef({}); // drawings of the other pairs visited from the pair picker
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
  const [cfgTab, setCfgTab] = useState('chart'); // chart | display | lines | draw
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
  // Messages go away by themselves after a few seconds (a little longer when they have a button).
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), String(toast).startsWith('Alert created') ? 6000 : 3000);
    return () => clearTimeout(t);
  }, [toast]);
  const [marker, setMarker] = useState(null);
  const [stageH, setStageH] = useState(0); // height of the area the chart fills
  const [topInset, setTopInset] = useState(120); // space taken by the header and top bar
  const [tradePrompt, setTradePrompt] = useState(false);
  const [manageId, setManageId] = useState(null); // open position whose entry line was tapped
  const [moveAsk, setMoveAsk] = useState(null); // { tradeId, patch, isSl, price, amt }: a dragged SL / TP line waiting for Yes or No
  const [pos, setPos] = useState(null); // { dir, entry, stop, target, size, time } planned trade shown on the chart
  const lastStyle = useRef({ id: null, at: 0 });

  /* ---------- AI chart analysis ---------- */
  // The engine measures the chart, the AI only explains the finished result (see aiAnalysisService).
  const [anaOpen, setAnaOpen] = useState(false);
  // Frozen per pair: a value that changes on every price tick would restart the live refresh timers each time.
  const valuePerUnit = useMemo(() => vpu(a), [sym]); // eslint-disable-line react-hooks/exhaustive-deps
  const ana = useLiveAnalysis({ symbol: sym, timeframe: tf, asset: a, settings, valuePerUnit });
  const clearAnalysis = ana.clear;
  // Tell the rest of the app which chart is open, and keep the latest finished analysis for the AI Mentor.
  useEffect(() => { setCurrentAnalysisContext({ symbol: sym, timeframe: tf }); }, [sym, tf]);
  useEffect(() => { if (ana.status === 'complete' && ana.analysis) setLatestAnalysis(ana.analysis); }, [ana.status, ana.analysis]);
  // An analysis belongs to one pair and one timeframe, so switching either one clears it. If one was open, it
  // runs again by itself on the new chart as soon as that chart's candles arrive (not on the old, stale ones).
  const anaStatusNow = useRef('idle');
  anaStatusNow.current = ana.status;
  const candlesNow = useRef(null);
  candlesNow.current = liveCandles;
  const rerun = useRef(false);
  const staleCandles = useRef(null);
  useEffect(() => {
    rerun.current = anaStatusNow.current !== 'idle';
    staleCandles.current = candlesNow.current;
    clearAnalysis();
    setHistory((h) => h.map((snap) => snap.filter((d) => !d.analysis)));
    setAnaOpen(false);
  }, [sym, tf, clearAnalysis]);
  useEffect(() => {
    if (!rerun.current || !liveCandles || liveCandles === staleCandles.current || liveCandles.length < 12) return;
    rerun.current = false;
    ana.startWithCandles(liveCandles);
  }, [liveCandles, ana.startWithCandles]); // eslint-disable-line react-hooks/exhaustive-deps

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
  // Each one carries the stop loss and take profit saved on its journal trade, so they can be drawn and edited.
  const myPositions = positions.filter((p) => p.asset === sym || p.sym === sym.replace('/', '')).map((p) => {
    const t = p.tradeId ? trades.find((x) => x.id === p.tradeId) : null;
    const sl = parseFloat(t && t.stop); const tg = parseFloat(t && t.target);
    return { ...p, stop: Number.isFinite(sl) ? sl : null, target: Number.isFinite(tg) ? tg : null, vpu: valuePerUnit, openedAt: (t && t.openedAt) || p.openedAt };
  });
  const ask = null;   // the feed gives a last price, not a separate ask

  const commit = (next) => { const h = history.slice(0, hIdx + 1); h.push(next); setHistory(h); setHIdx(h.length - 1); };
  const undo = () => setHIdx(Math.max(0, hIdx - 1));
  const redo = () => setHIdx(Math.min(history.length - 1, hIdx + 1));
  const resetZoom = () => setResetN((n) => n + 1);

  // Android back button closes the drawings panel first (full screen handles this in its Modal).
  useEffect(() => {
    if (!toolsOpen || full) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setToolsOpen(false); return true; });
    return () => sub.remove();
  }, [toolsOpen, full]);

  // Switch pair without leaving the screen. Timeframe, chart type and layout stay; each pair keeps its own drawings.
  const switchSym = (next) => {
    setSymOpen(false);
    setSymQuery('');
    if (next === sym) return;
    stash.current[sym] = { history, hIdx };
    const kept = stash.current[next] || { history: [[]], hIdx: 0 };
    setHistory(kept.history);
    setHIdx(kept.hIdx);
    setSelId(null); setPos(null); setAlertLine(null); setAlertFor(null); setMarker(null); setToast(null); setTextDraft(null);
    navigation.setParams({ sym: next });
  };

  // A finished drawing is saved and selected, so it can be reshaped straight away. No alert opens by itself.
  // If a template was saved for this kind of drawing, it starts with that style.
  const onShape = (sh) => {
    if (locked) return;
    const id = 'd' + Date.now();
    if (sh.kind === 'text') { setTextVal(''); setTextDraft({ id, ...sh }); return; }
    if ((sh.kind === 'long' || sh.kind === 'short') && sh.pts && sh.pts.length > 1 && sh.stop != null) { placeFromTool(sh); return; }
    commit([...drawings, { id, type: 'shape', label: toolLabel(sh.kind), ...(templates[sh.kind] || {}), ...sh }]);
    setTool('cursor');
    setSelId(id);
  };
  // The Long / Short position tool places a real trade on the chart: the same draggable entry, stop loss and take profit
  // as Buy / Sell, sized from your risk. Where the entry sits against the price decides Market, Limit or Stop.
  const placeFromTool = (sh) => {
    if (pos) { setToast('Finish or cancel the trade already on the chart first.'); setTool('cursor'); return; }
    const dir = sh.kind === 'long' ? 'Long' : 'Short';
    const long = dir === 'Long';
    const px = livePrice();
    let entry = fxd(sh.pts[0].p);
    let order = 'Market';
    if (Number.isFinite(px)) {
      const tol = px * 0.0003;
      if (long ? entry < px - tol : entry > px + tol) order = 'Limit';
      else if (long ? entry > px + tol : entry < px - tol) order = 'Stop';
      else entry = fxd(px);
    }
    const stop = fxd(sh.stop); const target = fxd(sh.pts[1].p);
    if (!(long ? stop < entry && target > entry : stop > entry && target < entry)) { setToast(`${long ? 'Long' : 'Short'} position: the stop loss and take profit are on the wrong sides of the entry.`); setTool('cursor'); return; }
    const raw = ((settings.maxRisk / 100) * riskBase) / ((Math.abs(entry - stop) * vpu(a)) || 1);
    setTool('cursor');
    setPos({ dir, entry, stop, target, size: volumeText(raw), time: Date.now(), order, trigger: null });
    setToast(`${orderName(order, dir)} placed on the chart. Drag the stop loss or take profit, then continue.`);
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
  // The analysis drawings are locked, so they can be seen but not dragged or edited like the user's own.
  // While an analysis is running its shapes are drawn live. Earlier analysis shapes already saved in your drawings
  // are left out then, because they carry the same ids (market-analysis-N) and would be drawn twice.
  const chartShapes = ana.visibleShapes.length && ana.status !== 'complete' ? [...shapes.filter((d) => !d.analysis), ...ana.visibleShapes] : shapes;
  const selDrawing = tool === 'cursor' && selId ? drawings.find((d) => d.id === selId) || null : null;

  /* ---------- Object menu actions (all take the drawing id) ---------- */
  const byId = (id) => drawings.find((d) => d.id === id);
  const cloneDrawing = (id) => {
    const d = byId(id); if (!d) return;
    const nid = 'd' + Date.now();
    commit([...drawings, { ...d, id: nid, locked: false, pts: d.pts.map((q) => ({ ...q, i: q.i + 3 })) }]);
    setSelId(nid);
  };
  // When an analysis finishes, its drawings join your own drawings, locked. Tap one and press Unlock to change it.
  useEffect(() => {
    if (ana.status !== 'complete' || !ana.visibleShapes.length) return;
    const mine = ana.visibleShapes.map((sh) => ({ ...sh, type: 'shape', label: sh.label || 'Analysis', locked: true }));
    const h = history.slice(0, hIdx + 1);
    const cur = h[h.length - 1].filter((d) => !d.analysis);
    h[h.length - 1] = [...cur, ...mine];
    setHistory(h);
  }, [ana.status, ana.visibleShapes]); // eslint-disable-line react-hooks/exhaustive-deps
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

  // Full screen: the chart fills exactly the space above the toolbar (measured). The chart reserves the same
  // space under its box for the time labels as in the normal screen, so the bottom looks identical in both.
  const fsH = fsBoxH || Math.max(200, winH - 240);

  /* ---------- Alert line (bell button of the toolbar) ---------- */
  // Tap the bell: an alert line appears at the current price. Hold it and drag to the price you want, then create the alert.
  const toggleAlertLine = () => {
    if (alertLine) { setAlertLine(null); return; }
    const p0 = hasPx ? a.price : candles.length ? candles[candles.length - 1].c : null;
    // No price or candles yet: say so, instead of a button that seems to do nothing.
    if (!Number.isFinite(p0) || candles.length < 2) { setToast('Waiting for this market\'s price. Try the alert again in a moment.'); return; }
    setMenu(null);
    setTool('cursor');
    setHide(false);                      // the line is a drawing, so it would stay hidden while drawings are hidden
    setToast(null);
    setAlertLine({ price: Number(p0.toFixed(Number.isFinite(a.dec) ? a.dec : 5)) });
  };
  const onAlertLine = (patch) => setAlertLine((p) => (p ? { ...p, ...patch } : p));
  const createFromAlertLine = () => {
    if (!alertLine) return;
    setAlertFor({ id: 'al' + Date.now(), type: 'line', label: 'MY ALERT', price: alertLine.price, style: 'dashed' });
  };

  /* ---------- Trade entry ---------- */
  // Trade entry asks Buy or Sell, then places the position on the chart: entry at the current price with a
  // stop loss and take profit you can hold and drag. Risk and reward are shown in money.

  // Order types: Market fills now. Limit waits for a better price (buy below, sell above). Stop waits for a break
  // (buy above, sell below). Stop limit waits for the trigger, then places a limit order at its own price.
  const ORDERS = ['Market', 'Limit', 'Stop', 'Stop limit'];
  const orderName = (o, dir) => {
    const side = dir === 'Long' ? 'Buy' : 'Sell';
    return !o || o === 'Market' ? side : `${side} ${o}`;
  };
  // Where the entry (and a stop limit's trigger) sits for an order type, around the current price p.
  const orderPrices = (o, dir, p) => {
    const long = dir === 'Long';
    const off = p * 0.002;
    const fx = (v) => Number(v.toFixed(a.dec));
    if (o === 'Limit') return { entry: fx(long ? p - off : p + off), trigger: null };
    if (o === 'Stop') return { entry: fx(long ? p + off : p - off), trigger: null };
    if (o === 'Stop limit') {
      const trig = long ? p + off : p - off;
      return { entry: fx(long ? trig - off * 0.4 : trig + off * 0.4), trigger: fx(trig) };
    }
    return { entry: fx(p), trigger: null };
  };
  // Is the entry on the right side of the market for this order type? Returns a warning, or null.
  const orderWarning = (o, dir, entry, trigger, p) => {
    if (!o || o === 'Market' || !Number.isFinite(p)) return null;
    const long = dir === 'Long';
    const ref = o === 'Stop limit' ? trigger : entry;
    if (o === 'Limit') return (long ? entry < p : entry > p) ? null : `${orderName(o, dir)} must be ${long ? 'below' : 'above'} the current price.`;
    if (o === 'Stop' || o === 'Stop limit') {
      if (!(long ? ref > p : ref < p)) return `${orderName(o, dir)} trigger must be ${long ? 'above' : 'below'} the current price.`;
      if (o === 'Stop limit' && !(long ? entry < trigger : entry > trigger)) return `The limit price must be ${long ? 'below' : 'above'} the trigger.`;
    }
    return null;
  };

  /* ---------- Trade ticket (MT5 style) ----------
     Pick an order type, set the volume and price, optionally the stop levels, then Sell / Buy. That puts the order on the
     chart as lines you can still drag, and Continue there logs it in the journal, same as before.
     An empty stop loss / take profit box means "automatic": the same default distances the old Buy / Sell buttons used. */
  const livePrice = () => (hasPx ? a.price : candles.length ? candles[candles.length - 1].c : null);
  const fxd = (v) => Number(Number(v).toFixed(a.dec));
  const tabOf = (key) => TICKET_TABS.find((t) => t.key === key) || TICKET_TABS[0];
  const defaultStops = (dir, entry) => {
    const long = dir === 'Long';
    return {
      stop: fxd(long ? entry - entry * 0.0025 : entry + entry * 0.0025),
      target: fxd(long ? entry + entry * 0.005 : entry - entry * 0.005),
    };
  };
  // A volume as text, rounded to the market's step and kept between its smallest and largest volume.
  const volumeText = (raw) => { const v = normalizeVolume(a, raw); return (v > 0 ? v : lotSpec(a).min).toFixed(sizeDec(a)); };
  // The volume that risks your per-trade limit (on your risk base) at the default stop.
  const autoVolume = (dir, entry) => {
    const { stop } = defaultStops(dir, entry);
    const raw = ((settings.maxRisk / 100) * riskBase) / ((Math.abs(entry - stop) * vpu(a)) || 1);
    return volumeText(raw);
  };
  const freshTicket = (tabKey, keepVol) => {
    const t = tabOf(tabKey);
    const p = livePrice();
    const dir = t.dir || 'Long';
    if (!Number.isFinite(p)) return { tab: t.key, vol: keepVol || '', price: '', trig: '', stops: false, sl: '', tp: '' };
    const { entry, trigger } = orderPrices(t.order, dir, p);
    return {
      tab: t.key,
      vol: keepVol || autoVolume(dir, entry),
      price: t.order === 'Market' ? '' : entry.toFixed(a.dec),
      trig: trigger != null ? trigger.toFixed(a.dec) : '',
      stops: false, sl: '', tp: '',
    };
  };
  const [tk, setTk] = useState({ tab: 'Market', vol: '', price: '', trig: '', stops: false, sl: '', tp: '' });
  const openTradeEntry = () => { setTk(freshTicket('Market')); setTradePrompt(true); };
  const pickTab = (key) => setTk((prev) => ({ ...freshTicket(key, prev.vol), stops: prev.stops }));
  const setTkField = (k) => (v) => setTk((prev) => ({ ...prev, [k]: v }));
  const stepTk = (k, dir, stepSize, decimals) => setTk((prev) => {
    const base = toNum(prev[k]) != null ? toNum(prev[k]) : (k === 'vol' ? 0 : livePrice());
    const next = Math.max(k === 'vol' ? stepSize : 0, (Number.isFinite(base) ? base : 0) + dir * stepSize);
    return { ...prev, [k]: next.toFixed(decimals) };
  });

  // The order this ticket would place if the given side is pressed, or why it cannot be placed.
  const ticketOrder = (dirIn) => {
    const t = tabOf(tk.tab);
    const dir = t.dir || dirIn;
    const long = dir === 'Long';
    const p = livePrice();
    if (!Number.isFinite(p)) return { issue: 'Waiting for a price for this market.' };
    const vol = toNum(tk.vol);
    if (!(vol > 0)) return { issue: 'Enter a volume above 0.' };
    const spec = lotSpec(a);
    if (vol < spec.min - 1e-9) return { issue: `Smallest volume is ${spec.min}.` };
    if (vol > spec.max) return { issue: `Largest volume is ${spec.max}.` };
    if (Math.abs(vol / spec.step - Math.round(vol / spec.step)) > 1e-6) return { issue: `Volume must be in steps of ${spec.step}.` };
    let entry = fxd(p); let trigger = null;
    if (t.order !== 'Market') {
      entry = toNum(tk.price);
      if (entry == null) return { issue: t.order === 'Stop limit' ? 'Enter the stop limit price.' : 'Enter a price.' };
      if (t.order === 'Stop limit') { trigger = toNum(tk.trig); if (trigger == null) return { issue: 'Enter the trigger price.' }; }
      const warn = orderWarning(t.order, dir, entry, trigger, p);
      if (warn) return { issue: warn };
    }
    const def = defaultStops(dir, entry);
    const sl = tk.stops ? toNum(tk.sl) : null;
    const tp = tk.stops ? toNum(tk.tp) : null;
    if (sl != null && !(long ? sl < entry : sl > entry)) return { issue: `Stop loss must be ${long ? 'below' : 'above'} the entry.` };
    if (tp != null && !(long ? tp > entry : tp < entry)) return { issue: `Take profit must be ${long ? 'above' : 'below'} the entry.` };
    return { dir, order: t.order, entry, trigger, stop: sl != null ? sl : def.stop, target: tp != null ? tp : def.target, size: String(tk.vol), auto: { sl: sl == null, tp: tp == null } };
  };
  const placeTicket = (dirIn) => {
    const o = ticketOrder(dirIn);
    if (o.issue) return;
    setTradePrompt(false);
    setTool('cursor');
    setPos({ dir: o.dir, entry: o.entry, stop: o.stop, target: o.target, size: o.size, time: Date.now(), order: o.order, trigger: o.trigger });
  };

  // When the analysis finds an entry confirmation, the buy / sell box is placed on the chart for you, ready to
  // adjust. It is placed once per confirmation, and never over a trade you already have open on the chart.
  const placedSignal = useRef(null);
  const toldNone = useRef(false);
  useEffect(() => {
    if (ana.status !== 'complete' || !ana.analysis) return;
    if (tf !== '4H') { if (!toldNone.current) { toldNone.current = true; setToast('Zones and structure drawn. Switch to 4H for entry signals.'); } return; }
    const sig = ana.analysis.plan;
    if (!sig) { if (!toldNone.current) { toldNone.current = true; setToast('Analysis done. No trade plan yet.'); } return; }
    if (placedSignal.current === sig.key || pos) return;
    placedSignal.current = sig.key;
    const raw = ((settings.maxRisk / 100) * riskBase) / ((Math.abs(sig.entry - sig.stop) * vpu(a)) || 1);
    let size = isFinite(raw) && raw > 0 ? raw.toFixed(sizeDec(a)) : '1';
    if (!(parseFloat(size) > 0)) size = Math.pow(10, -sizeDec(a)).toFixed(sizeDec(a));
    setTool('cursor');
    setPos({ dir: sig.dir, entry: sig.entry, stop: sig.stop, target: sig.target, size, time: Date.now(), order: sig.kind === 'retest' ? 'Limit' : 'Market', trigger: null });
    setToast(sig.kind === 'retest'
      ? `Retest plan: ${sig.dir === 'Long' ? 'Buy' : 'Sell'} Limit placed at ${sig.entry}. Drag it to adjust.`
      : `Entry confirmed: ${sig.dir === 'Long' ? 'Buy' : 'Sell'} placed on the chart (${sig.reason}).`);
  }, [ana.status, ana.analysis]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { placedSignal.current = null; toldNone.current = false; }, [sym, tf]);

  const money = pos ? positionMoney(a, pos, riskBase) : null;
  const chartPos = pos && money ? {
    dir: pos.dir, entry: pos.entry, stop: pos.stop, target: pos.target,
    pending: !!pos.order && pos.order !== 'Market', trigger: pos.trigger != null ? pos.trigger : null,
    entryText: orderName(pos.order, pos.dir).toUpperCase(),
    slText: prefs.pnl ? `SL  −${usd(money.risk)} · ${money.riskPct.toFixed(2)}%` : 'SL',
    tpText: prefs.pnl ? `TP  +${usd(money.reward)} · ${money.rr.toFixed(2)}R` : 'TP',
  } : null;
  const onPosition = (patch) => setPos((p) => (p ? { ...p, ...patch } : p));
  // Switching order type moves the entry to the right side of the market and keeps the stop and target distances.
  const changeOrder = (o) => setPos((p) => {
    if (!p) return p;
    const px = hasPx ? a.price : candles.length ? candles[candles.length - 1].c : p.entry;
    const next = orderPrices(o, p.dir, px);
    const d = next.entry - p.entry;
    const fx = (v) => Number(v.toFixed(a.dec));
    return { ...p, order: o, entry: next.entry, trigger: next.trigger, stop: fx(p.stop + d), target: fx(p.target + d) };
  });
  const posWarn = pos ? orderWarning(pos.order, pos.dir, pos.entry, pos.trigger, hasPx ? a.price : candles.length ? candles[candles.length - 1].c : null) : null;

  const continueTrade = () => {
    if (!pos) return;
    const f = (v) => Number(v).toFixed(a.dec);
    const draft = { asset: sym, dir: pos.dir, entry: f(pos.entry), stop: f(pos.stop), target: f(pos.target), size: String(pos.size), orderType: orderName(pos.order, pos.dir), ...(pos.trigger != null ? { trigger: f(pos.trigger) } : null) };
    setPos(null);
    setFull(false);
    navigation.navigate('AddTrade', { draft });
  };

  /* ---------- "+" menu (trade entry and insights) ---------- */
  const openMenu = () => { setMenu(null); setSection('home'); setSecOpen(true); };

  // Runs on the candles the chart is showing, so every drawing lands on the right candle.
  // If an analysis for this pair and timeframe already exists, this just reopens it.
  const openAnalysis = () => {
    setSecOpen(false);
    setTimeout(() => {
      if (ana.status !== 'idle') { setAnaOpen(true); return; }
      if (candles.length < 12) { setToast('The candles for this market are still loading. Try again in a moment.'); return; }
      ana.startWithCandles(candles);
      setAnaOpen(true);
    }, 250);
  };
  const pickMenu = (key) => {
    if (key === 'trade') { setSecOpen(false); setTimeout(openTradeEntry, 250); return; }
    if (key === 'analysis') { openAnalysis(); return; }
    if (key === 'alert') { setSecOpen(false); setTimeout(toggleAlertLine, 250); return; }
    if (key === 'settings') { setSecOpen(false); setTimeout(openSettings, 250); return; }
    setSection(key);
  };
  const menuTitle = section === 'home' ? `${sym} · Tools` : `${sym} · ${(MENU.find((x) => x[0] === section) || [])[1] || ''}`;

  /* ---------- Toolbar: pair, timeframe, chart type, alert, draw, add, settings ---------- */
  const pairOptions = [...new Set(marketList.includes(sym) ? marketList : [sym, ...marketList])];
  const typeInfo = CHART_TYPES.find((t) => t[0] === chartType) || CHART_TYPES[0];
  const openDrawings = () => { setMenu(null); setDrawRow(true); setToolsOpen(true); };
  const toggleDrawings = () => {
    if (toolsOpen) { setToolsOpen(false); setDrawRow(false); } else openDrawings();
  };
  const openSettings = () => { setMenu(null); setCfgView('list'); setCfgTab('chart'); setCfgOpen(true); };
  const openPicker = (which) => { setToolsOpen(false); setMenu(which); };

  // Sits just above the app's navigation bar. Tapping timeframe or type swaps the toolbar for that picker in place;
  // picking an option (even the current one) brings the buttons back. The pencil adds a second row above it.
  const toolbarEl = (
    <View style={{ width: '100%', borderTopWidth: 1, borderTopColor: c.border, borderBottomWidth: full ? 1 : 0, borderBottomColor: c.border, backgroundColor: c.bgAlt }}>
      {drawRow ? (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <BarBtn icon="corner-up-left" label="Undo" onPress={undo} disabled={hIdx === 0} />
          <BarBtn icon="corner-up-right" label="Redo" onPress={redo} disabled={hIdx >= history.length - 1} />
          <BarBtn custom={<MagnetIcon color={magnet ? c.blue : c.text} />} label={magnet ? 'Snap to price is on' : 'Snap to price is off'} on={magnet} onPress={() => setMagnet(!magnet)} />
          <BarBtn icon={locked ? 'lock' : 'unlock'} label={locked ? 'Unlock drawings' : 'Lock drawings'} on={locked} onPress={() => setLocked(!locked)} />
          <BarBtn icon={hide ? 'eye-off' : 'eye'} label={hide ? 'Show drawings' : 'Hide drawings'} on={hide} onPress={() => setHide(!hide)} />
          <BarBtn icon="layers" label="Object tree" onPress={() => { setToolsOpen(false); setObjMenu('tree'); }} />
          <BarBtn icon="x" label="Close drawing tools" onPress={() => { setDrawRow(false); setToolsOpen(false); setTool('cursor'); setSelId(null); }} />
        </View>
      ) : menu ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', height: 48, paddingHorizontal: 4, gap: 2 }}>
          {menu === 'type'
            ? CHART_TYPES.map(([id, label, icon]) => <OptBtn key={id} icon={icon} label={label} on={chartType === id} onPress={() => { setChartType(id); setMenu(null); }} />)
            : TFS.map((t) => <OptBtn key={t} label={t} on={tf === t} onPress={() => { setTf(t); setMenu(null); }} />)}
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <ScrubBtn first grow={2.2} text={sym} label={`Change pair, ${sym}`} options={pairOptions} withIcon value={sym} onSelect={switchSym} onTap={() => { setMenu(null); setToolsOpen(false); setSymOpen(true); }} />
          <ScrubBtn text={tf} label={`Timeframe, ${tf}`} options={TFS} value={tf} onSelect={setTf} onTap={() => openPicker('tf')} />
          <ToolbarBtn icon={typeInfo[2]} label={`Chart type, ${typeInfo[1]}`} onPress={() => openPicker('type')} />
          <ToolbarBtn icon="edit-2" label="Drawing tools" on={drawRow} onPress={toggleDrawings} />
          <ToolbarBtn icon="plus" label="Trade entry and insights" onPress={() => { setToolsOpen(false); openMenu(); }} />
          <ToolbarBtn icon={full ? 'minimize' : 'maximize'} label={full ? 'Exit full screen' : 'Full screen'} onPress={() => { setMenu(null); setToolsOpen(false); setFull(!full); }} />
        </View>
      )}
    </View>
  );

  // Vertical tool rail on the left edge of the chart: always open, drag it by the grip, scroll it, "···" opens every tool.
  // Hidden when you have no favorites, or when "Show favorites on chart" is off.
  const railEl = (maxH) => (favInfo.length && showFavBar ? (
    <DrawingRail
      items={favInfo.map(([id, label]) => ({ id, label }))}
      tool={tool}
      onPick={(id) => { setSelId(null); setTool(tool === id ? 'cursor' : id); }}
      onMore={openDrawings}
      maxH={maxH}
      horizontal={landscape}
      bounds={{ minX: -6, maxX: Math.max(0, winW - 60), minY: -4, maxY: Math.max(0, maxH - (landscape ? 100 : 120)) }}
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
  const styleBar = (top) => (selDrawing && selDrawing.type === 'shape' && selDrawing.locked && layout === '1' ? (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 56, right: 12, top, alignItems: 'flex-start' }}>
      <Row gap={10} style={{ backgroundColor: c.white, borderRadius: 14, paddingLeft: 12, paddingRight: 6, height: 44, alignItems: 'center' }}>
        <Icon name="lock" size={16} color={c.black} />
        <Text style={{ color: c.black, fontWeight: '700', fontSize: 13 }}>{selDrawing.analysis ? 'Locked analysis' : 'Locked'}</Text>
        <Pressable onPress={() => lockDrawing(selDrawing.id)} accessibilityRole="button" accessibilityLabel="Unlock to edit" style={{ height: 32, paddingHorizontal: 14, borderRadius: 10, backgroundColor: c.black, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: c.white, fontWeight: '800', fontSize: 13 }}>Unlock</Text>
        </Pressable>
        <Pressable onPress={() => removeDrawing(selDrawing.id)} hitSlop={6} accessibilityRole="button" accessibilityLabel="Delete" style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="trash-2" size={16} color={c.red} />
        </Pressable>
      </Row>
    </View>
  ) : selDrawing && selDrawing.type === 'shape' && !locked && layout === '1' ? (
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
      <CandleChart key={`main${sym}${resetN}`} candles={candles} height={h} topInset={inset} decimals={a.dec} type={chartType} tf={tf} zones={zones} lines={lines} shapes={chartShapes} markers={showMarkers ? markers : []} tool={locked ? 'cursor' : tool} hideDrawings={hide} magnet={magnet} onShape={onShape} selectedShape={selId} onSelectShape={setSelId} onShapeEdit={onShapeEdit} editable={!locked} onMarker={setMarker} selectedMarker={marker?.id} position={chartPos} onPosition={onPosition} alertLine={alertLine} onAlertLine={onAlertLine} prefs={prefs} ask={ask} openPositions={myPositions} onPositionPress={(p) => setManageId(p.id)} onOpenPositionEdit={onOpenPositionEdit} emptyText={chartEmptyText} />
    ) : (
      <Row style={{ flexWrap: 'wrap' }} gap={8}>
        {(layout === '2' ? ['15m', '1H'] : ['5m', '15m', '1H', '4H']).map((t) => (
          <View key={t} style={{ flexGrow: 1, flexBasis: 280 }}>
            <T v="caption" muted>{sym}, {t}</T>
            <CandleChart candles={candles.slice(layout === '2' ? 20 : 40)} height={layout === '2' ? Math.max(200, (h - 24) / 2) : 200} decimals={a.dec} type={chartType} tf={t} zones={zones} lines={lines} shapes={shapes} hideDrawings={hide} prefs={prefs} emptyText={chartEmptyText} />
          </View>
        ))}
      </Row>
    )
  );

  /* ---------- Modals ---------- */
  // One tool per line, full width.
  const toolGrid = (items) => (
    <View style={{ flexDirection: 'column', gap: 6 }}>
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

  // The drawings panel opens over the lower part of the chart, so the row with undo and redo stays usable under it.
  // Its height is the same on every tab. `boxH` is the height of the area it opens in.
  const toolsPanel = (boxH, top = 0) => (toolsOpen ? (
    <>
    <Pressable onPress={() => setToolsOpen(false)} accessibilityRole="button" accessibilityLabel="Close drawings" style={{ position: 'absolute', left: 0, right: 0, top, bottom: 0 }} />
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: Math.min(boxH, Math.max(300, Math.round(boxH * 0.78))), backgroundColor: W.bg, borderTopWidth: 1, borderTopColor: W.line, borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 18, paddingRight: 6, minHeight: 56, borderBottomWidth: 1, borderBottomColor: W.line }}>
        <Text style={{ color: W.ink, fontSize: 18, fontWeight: '800' }}>Drawings</Text>
        <Pressable onPress={() => setToolsOpen(false)} accessibilityRole="button" accessibilityLabel="Close drawings" style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}><Icon name="x" size={20} color={W.ink} /></Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, borderBottomWidth: 1, borderBottomColor: W.line }} contentContainerStyle={{ gap: 6, paddingHorizontal: 12, paddingVertical: 8 }}>
        {toolTabs.map((t) => <SheetTab key={t} label={t} on={toolTab === t} onPress={() => setToolTab(t)} />)}
      </ScrollView>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 24, gap: 14 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator>

      {toolTab === 'Favorites' ? (
        favGroups.length ? favGroups.map(({ g, items }) => (
          <View key={g.id} style={{ gap: 8 }}>
            <WText size={12} muted bold style={{ letterSpacing: 0.8 }}>{g.label.toUpperCase()}</WText>
            {toolGrid(items)}
          </View>
        )) : <WText size={13} muted>No favorites yet. Open a tab and tap ☆ on a tool to pin it to the chart.</WText>
      ) : null}

      {toolTab === 'Tools' ? (
        <>
          <View style={{ gap: 8 }}>
            <WText size={13} bold>Chart layout</WText>
            <WSegmented options={['1', '2', '4']} value={layout} onChange={setLayout} />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <WButton variant="secondary" label="Undo" onPress={undo} style={{ height: 42, paddingHorizontal: 16 }} />
            <WButton variant="secondary" label="Redo" onPress={redo} style={{ height: 42, paddingHorizontal: 16 }} />
            <WButton variant="secondary" label="Reset zoom" onPress={() => { resetZoom(); setToolsOpen(false); }} style={{ height: 42, paddingHorizontal: 16 }} />
            <WButton variant="ghost" label="Delete all drawings" onPress={() => { commit([]); setSelId(null); }} style={{ height: 42, paddingHorizontal: 16 }} />
          </View>
          {drawings.length ? (
            <View style={{ borderRadius: 16, borderWidth: 1, borderColor: W.line, overflow: 'hidden' }}>
              <WText size={12} muted bold style={{ padding: 12 }}>Your drawings</WText>
              {drawings.map((d) => (
                <View key={d.id} style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: W.line }}>
                  <Icon name={d.type === 'zone' ? 'square' : d.type === 'line' ? 'minus' : (ALL_TOOLS.find((t) => t[0] === d.kind) || [])[2] || 'edit-3'} size={15} color={W.ink} />
                  <WText size={13} style={{ flex: 1 }} numberOfLines={1}>{drawingLine(d)}</WText>
                  {canAlert(d) ? <WButton variant="secondary" label="Create alert" onPress={() => { setToolsOpen(false); setTimeout(() => alertDrawing(d), 250); }} style={{ height: 38, paddingHorizontal: 12 }} /> : null}
                  <WButton variant="ghost" label="Delete" onPress={() => removeDrawing(d.id)} style={{ height: 38, paddingHorizontal: 12 }} />
                </View>
              ))}
            </View>
          ) : <WText size={13} muted>Nothing drawn yet. Pick a tool and draw on the chart.</WText>}
        </>
      ) : null}

      {TOOL_GROUPS.map((g) => (toolTab === g.label ? <View key={g.id}>{toolGrid(g.tools)}</View> : null))}
      </ScrollView>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: W.line }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
          <Icon name="star" size={20} color={W.ink} />
          <WText size={15} bold style={{ flexShrink: 1 }}>Show favorites on chart</WText>
        </View>
        <MiniSwitch on={showFavBar} onChange={(v) => setSetting('favBar', v)} label="Show favorites on chart" />
      </View>
    </View>
    </>
  ) : null);

  // Note text for the Text tool, or the words added to a drawing with the T button.
  const textSheet = (
    <WhiteSheet
      visible={!!textDraft}
      onClose={() => setTextDraft(null)}
      title={textDraft && textDraft.edit ? 'Edit text' : 'Add text'}
      footer={(
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <WButton variant="ghost" label="Cancel" onPress={() => setTextDraft(null)} />
          <WButton label={textDraft && textDraft.edit ? 'Save text' : 'Add to chart'} onPress={saveText} />
        </View>
      )}
    >
      <WField label="Note" value={textVal} onChangeText={setTextVal} placeholder="What do you want to remember here?" autoFocus style={{ flexBasis: 'auto', flexGrow: 0 }} />
    </WhiteSheet>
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

  // The object menu behind the "···" of the drawing toolbar (and the layers button of the drawing row).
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
    <WhiteSheet
      visible={cfgOpen}
      onClose={() => setCfgOpen(false)}
      title={cfgView === 'colors' ? 'Chart colors' : 'Chart settings'}
      footer={cfgView === 'colors' ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <WButton variant="ghost" label="Back" onPress={() => setCfgView('list')} />
          <WButton variant="secondary" label="Reset colors" onPress={() => setPrefs({ up: null, down: null })} />
        </View>
      ) : (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <WButton variant="ghost" label="Reset all" onPress={() => setSetting('chartPrefs', {})} />
          <WButton label="Done" onPress={() => setCfgOpen(false)} />
        </View>
      )}
    >
      {cfgView === 'colors' ? (
        <>
          <WSegmented options={['Up candles', 'Down candles']} value={colorFor} onChange={setColorFor} />
          <ColorPicker
            white
            key={colorFor}
            idPrefix={colorFor === 'Up candles' ? 'cu' : 'cd'}
            value={colorFor === 'Up candles' ? upHex : downHex}
            onChange={(hex) => setPrefs(colorFor === 'Up candles' ? { up: hex } : { down: hex })}
          />
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
            <View style={{ flex: 1, height: 44, borderRadius: 10, backgroundColor: upHex, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#000', fontWeight: '800', fontSize: 12 }}>UP</Text></View>
            <View style={{ flex: 1, height: 44, borderRadius: 10, backgroundColor: downHex, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#000', fontWeight: '800', fontSize: 12 }}>DOWN</Text></View>
          </View>
          <WText size={12} muted>Used for candles, the line chart, the last price line and the price tag.</WText>
        </>
      ) : (
        <>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {CFG_TABS.map(([k, label, icon]) => {
              const on = cfgTab === k;
              return (
                <Pressable key={k} onPress={() => setCfgTab(k)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={label}
                  style={{ flex: 1, height: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 3, backgroundColor: on ? W.ink : W.soft, borderWidth: 1, borderColor: on ? W.ink : W.line }}>
                  <Icon name={icon} size={17} color={on ? '#FFFFFF' : W.muted} />
                  <Text style={{ color: on ? '#FFFFFF' : W.muted, fontSize: 11.5, fontWeight: '700' }}>{label}</Text>
                </Pressable>
              );
            })}
          </View>

          {cfgTab === 'chart' ? (
            <>
              <Group title="Chart type">
                <CtlRow title="Chart style" sub="Line type and appearance of bars">
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {CHART_TYPES.map((t) => <WChip key={t[0]} label={t[1]} on={typeInfo[1] === t[1]} onPress={() => setChartType(t[0])} />)}
                  </View>
                </CtlRow>
              </Group>
              <Group title="Timeframe and layout">
                <CtlRow title="Timeframe">
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {TFS.map((t) => <WChip key={t} label={t} on={tf === t} onPress={() => setTf(t)} />)}
                  </View>
                </CtlRow>
                <View style={{ height: 1, backgroundColor: W.line }} />
                <CtlRow title="Chart layout" sub="Number of charts on screen">
                  <WSegmented options={['1', '2', '4']} value={layout} onChange={setLayout} />
                </CtlRow>
              </Group>
              <Group title="Appearance">
                <Pressable
                  onPress={() => setCfgView('colors')}
                  accessibilityRole="button"
                  accessibilityLabel="Colors"
                  style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }, pressed && { opacity: 0.7 }]}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <WText size={15} bold>Candle colors</WText>
                    <WText size={12} muted>Customize the color scheme</WText>
                  </View>
                  <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: upHex, borderWidth: 1, borderColor: W.line }} />
                  <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: downHex, borderWidth: 1, borderColor: W.line }} />
                  <Icon name="chevron-right" size={16} color={W.muted} />
                </Pressable>
              </Group>
            </>
          ) : null}

          {cfgTab === 'display' ? (
            <>
              <Group title="Status line and data">
                {PREF_ROWS.filter((r) => ['ohlc', 'dataWindow', 'countdown', 'sessions'].includes(r[0])).map(([key, title, sub], i) => (
                  <PrefRow key={key} first={i === 0} title={title} sub={sub} on={!!prefs[key]} onToggle={() => setPrefs({ [key]: !prefs[key] })} />
                ))}
              </Group>
              <Group title="Canvas">
                {PREF_ROWS.filter((r) => ['grid', 'separators', 'free'].includes(r[0])).map(([key, title, sub], i) => (
                  <PrefRow key={key} first={i === 0} title={title} sub={sub} on={!!prefs[key]} onToggle={() => setPrefs({ [key]: !prefs[key] })} />
                ))}
              </Group>
              <Group title="Markers">
                <PrefRow first title="Event markers" sub="Show the news and event markers on the chart" on={showMarkers} onToggle={() => setShowMarkers(!showMarkers)} />
              </Group>
            </>
          ) : null}

          {cfgTab === 'lines' ? (
            <>
              <Group title="Price lines">
                {PREF_ROWS.filter((r) => ['lastLine', 'askLine'].includes(r[0])).map(([key, title, sub], i) => (
                  <PrefRow key={key} first={i === 0} title={title} sub={sub} on={!!prefs[key]} onToggle={() => setPrefs({ [key]: !prefs[key] })} />
                ))}
              </Group>
              <Group title="Trades and levels">
                {PREF_ROWS.filter((r) => ['positions', 'sltp', 'pnl'].includes(r[0])).map(([key, title, sub], i) => (
                  <PrefRow key={key} first={i === 0} title={title} sub={sub} on={!!prefs[key]} onToggle={() => setPrefs({ [key]: !prefs[key] })} />
                ))}
              </Group>
            </>
          ) : null}

          {cfgTab === 'draw' ? (
            <Group title="Drawings">
              <PrefRow first title="Show drawings" sub="Show your zones, levels and drawings" on={!hide} onToggle={() => setHide(!hide)} />
              <PrefRow title="Snap to price" sub="Drawings snap to the nearest open, high, low or close" on={magnet} onToggle={() => setMagnet(!magnet)} />
              <PrefRow title="Lock drawings" sub="Stop new drawings and editing while you move around the chart" on={locked} onToggle={() => setLocked(!locked)} />
            </Group>
          ) : null}
        </>
      )}
    </WhiteSheet>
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

  // The one "are you sure" step: after Sell / Buy the order sits on the chart with this panel. OK goes on to the journal steps.
  const posVerb = pos && pos.dir === 'Long' ? 'buy' : 'sell';
  const posQuestion = !pos ? '' : (!pos.order || pos.order === 'Market')
    ? `Are you really sure you want to ${posVerb} ${pos.size} ${sizeUnit(a)} of ${sym.replace('/', '')}?`
    : `Are you really sure you want to place this ${orderName(pos.order, pos.dir)} at ${fmtPrice(sym, pos.entry)}?`;

  // Alert panel, position panel, event note and alert toast, floating to the right of the tool rail.
  const floating = (right) => (marker && showMarkers) || toast || pos || alertLine ? (
      <View pointerEvents="box-none" style={{ position: 'absolute', left: 60, right, bottom: 40, gap: 8 }}>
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
            {String(toast).startsWith('Alert created') ? <Button small variant="ghost" label="View alerts" onPress={() => { setFull(false); navigation.navigate('Main', { tab: 'alerts', ts: Date.now() }); }} /> : null}
            <Pressable onPress={() => setToast(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close message"><Icon name="x" size={16} color={c.muted} /></Pressable>
          </Row>
        ) : null}
        {alertPanelEl}
        {pos && money ? (
          <Card pad={12} style={{ gap: 8 }}>
            <T v="h3">{posQuestion}</T>
            <View style={{ gap: 2 }}>
              <T v="caption" mono muted>Entry {fmtPrice(sym, pos.entry)} · Stop loss {fmtPrice(sym, pos.stop)} · Take profit {fmtPrice(sym, pos.target)}</T>
              <T v="caption" mono muted>Risk −{usd(money.risk)} ({money.riskPct.toFixed(2)}%) · Reward +{usd(money.reward)} · {money.rr.toFixed(2)}R</T>
            </View>
            {posWarn ? <T v="caption" style={{ color: c.red }}>{posWarn}</T> : null}
            {money.riskPct > settings.maxRisk + 0.0001 ? <T v="caption" bold>⚠ {money.riskPct.toFixed(2)}% is above your {settings.maxRisk}% per-trade limit.</T> : null}
            <T v="caption" muted>You can still drag the lines on the chart. OK takes you to the next step, where you add your strategy and reasoning before the trade is saved.</T>
            <Row style={{ justifyContent: 'flex-end' }} gap={8}>
              <Button small variant="ghost" label="Cancel" onPress={() => setPos(null)} />
              <Button small label="OK" disabled={!(money.size > 0) || !!posWarn} onPress={continueTrade} />
            </Row>
          </Card>
        ) : null}
      </View>
    ) : null;

  // Dragging the SL or TP line of an open trade on the chart saves the new level on its journal trade.
  const onOpenPositionEdit = (id, patch) => {
    const p = myPositions.find((x) => x.id === id);
    if (!p || !p.tradeId) return;
    const isSl = 'stop' in patch;
    const price = isSl ? patch.stop : patch.target;
    const amt = amountAt(a, p.dir, p.entry, price, p.size);
    setMoveAsk({ tradeId: p.tradeId, patch, isSl, price, amt });
  };
  const confirmMove = () => { if (moveAsk) updateTrade(moveAsk.tradeId, moveAsk.patch); setMoveAsk(null); };
  // Same white box as the one used when placing a trade, laid over a transparent modal.
  const moveModal = (
    <Modal visible={!!moveAsk} transparent animationType="fade" onRequestClose={() => setMoveAsk(null)} supportedOrientations={['portrait', 'landscape']}>
      {moveAsk ? (
        <WConfirmOverlay
          title={`Move ${moveAsk.isSl ? 'stop loss' : 'take profit'} to ${moveAsk.price.toFixed(a.dec)}?`}
          message={`${moveAsk.amt >= 0 ? 'Profit' : 'Loss'} at this level: ${usd(Math.abs(moveAsk.amt))}`}
          cancelLabel="No"
          confirmLabel="Yes, move it"
          onCancel={() => setMoveAsk(null)}
          onConfirm={confirmMove}
        />
      ) : null}
    </Modal>
  );
  const positionSheet = (
    <>
      <PositionSheet position={myPositions.find((x) => x.id === manageId) || null} onClose={() => setManageId(null)} />
      {moveModal}
    </>
  );

  // Trade ticket: symbol and price on top, order types as tabs, then the fields, then Sell / Buy at the bottom.
  // It is a bottom sheet in the theme colours, laid out like a trading platform's order ticket.
  const ticketTab = tabOf(tk.tab);
  const ticketBuy = ticketOrder('Long');
  const ticketSell = ticketOrder('Short');
  const ticketMain = ticketTab.dir ? (ticketTab.dir === 'Long' ? ticketBuy : ticketSell) : null;
  const ticketPreview = (() => {
    const o = ticketOrder(ticketTab.dir || 'Long');
    if (o.issue) return null;
    return positionMoney(a, o, riskBase);
  })();
  const ticketIssue = ticketTab.dir ? (ticketMain && ticketMain.issue) : (ticketBuy.issue && ticketSell.issue ? ticketBuy.issue : null);
  const tickStep = Math.pow(10, -a.dec);
  const pending = ticketTab.order !== 'Market';
  const stopLimit = ticketTab.order === 'Stop limit';
  const tradeSheet = (
    <Modal visible={tradePrompt} transparent animationType="slide" onRequestClose={() => setTradePrompt(false)} supportedOrientations={['portrait', 'landscape']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <View style={{ flex: 1, justifyContent: 'flex-end' }}>
          <Pressable onPress={() => setTradePrompt(false)} accessibilityRole="button" accessibilityLabel="Close trade ticket" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.55)' }} />
          <View style={{ maxHeight: Math.round(winH * 0.85), backgroundColor: TK.bg, borderTopLeftRadius: 20, borderTopRightRadius: 24, overflow: 'hidden' }}>
            <View style={{ alignItems: 'center', paddingTop: 8 }}>
              <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: '#CFCFD6' }} />
            </View>

            {/* Symbol and live price */}
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 2, gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: TK.blue, fontSize: 18, fontWeight: '700' }} numberOfLines={1}>{sym.replace('/', '')}</Text>
                <Text style={{ color: TK.muted, fontSize: 12 }} numberOfLines={1}>{a.name}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ color: a.chg >= 0 ? TK.green : TK.red, fontSize: 16, fontWeight: '700' }}>{hasPx ? fmtPrice(sym, a.price) : '—'}</Text>
                {Number.isFinite(a.chg) ? <Text style={{ color: a.chg >= 0 ? TK.green : TK.red, fontSize: 11.5, fontWeight: '600' }}>{a.chg >= 0 ? '+' : '−'}{Math.abs(a.chg).toFixed(2)}%</Text> : null}
              </View>
              <Pressable onPress={() => setTradePrompt(false)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Close" style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="x" size={18} color={TK.muted} />
              </Pressable>
            </View>

            {/* Order types */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, borderBottomWidth: 1, borderBottomColor: TK.line }} contentContainerStyle={{ paddingHorizontal: 10 }}>
              {TICKET_TABS.map((t) => {
                const on = t.key === tk.tab;
                return (
                  <Pressable key={t.key} onPress={() => pickTab(t.key)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={{ height: 40, paddingHorizontal: 8, marginHorizontal: 3, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: on ? TK.blue : 'transparent' }}>
                    <Text style={{ color: on ? TK.blue : TK.muted, fontSize: 13.5, fontWeight: on ? '700' : '600' }}>{t.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 14, gap: 10 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <TicketField label="Volume" unit={sizeUnit(a)} value={String(tk.vol)} onChange={setTkField('vol')} onStep={(d) => stepTk('vol', d, lotSpec(a).step, sizeDec(a))} />
              {toNum(tk.vol) > 0 && Number.isFinite(livePrice()) ? (
                <T v="caption" muted style={{ marginTop: -4 }}>{`Margin ${usd(marginRequired(a, toNum(tk.vol), livePrice(), settings.leverage))} · Leverage 1:${Number(settings.leverage) > 0 ? Number(settings.leverage) : 100}`}</T>
              ) : null}

              {pending ? (
                <TicketField
                  label={stopLimit ? 'Price (trigger)' : 'Price'}
                  value={stopLimit ? tk.trig : tk.price}
                  onChange={setTkField(stopLimit ? 'trig' : 'price')}
                  onStep={(d) => stepTk(stopLimit ? 'trig' : 'price', d, tickStep, a.dec)}
                />
              ) : null}
              {stopLimit ? (
                <TicketField label="Stop limit price" value={tk.price} onChange={setTkField('price')} onStep={(d) => stepTk('price', d, tickStep, a.dec)} />
              ) : null}

              {tk.stops ? (
                <>
                  <TicketField label="Stop loss" tint={TK.red} placeholder="Auto" value={tk.sl} onChange={setTkField('sl')} onStep={(d) => stepTk('sl', d, tickStep, a.dec)} />
                  <TicketField label="Take profit" tint={TK.green} placeholder="Auto" value={tk.tp} onChange={setTkField('tp')} onStep={(d) => stepTk('tp', d, tickStep, a.dec)} />
                  <Pressable onPress={() => setTk((prev) => ({ ...prev, stops: false, sl: '', tp: '' }))} accessibilityRole="button" style={{ alignSelf: 'flex-start', paddingVertical: 4 }}>
                    <Text style={{ color: TK.muted, fontSize: 12, fontWeight: '600' }}>Use automatic stop levels</Text>
                  </Pressable>
                </>
              ) : (
                <Pressable onPress={() => setTk((prev) => ({ ...prev, stops: true }))} accessibilityRole="button" style={({ pressed }) => [{ height: 44, borderRadius: 10, backgroundColor: '#E6EFFB', alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.7 }]}>
                  <Text style={{ color: TK.blue, fontSize: 14, fontWeight: '600' }}>Add stop levels</Text>
                </Pressable>
              )}

              {/* What it risks and could make, in money */}
              {ticketPreview ? (
                <View style={{ flexDirection: 'row', gap: 12, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, backgroundColor: TK.field, borderWidth: 1, borderColor: TK.line }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: TK.muted, fontSize: 11, fontWeight: '600' }}>You risk</Text>
                    <Text style={{ color: TK.red, fontSize: 13, fontWeight: '700' }}>−{usd(ticketPreview.risk)}</Text>
                    <Text style={{ color: TK.muted, fontSize: 10.5 }}>{ticketPreview.riskPct.toFixed(2)}% of {usd(riskBase)}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: TK.muted, fontSize: 11, fontWeight: '600' }}>You could make</Text>
                    <Text style={{ color: TK.green, fontSize: 13, fontWeight: '700' }}>+{usd(ticketPreview.reward)}</Text>
                    <Text style={{ color: TK.muted, fontSize: 10.5 }}>{ticketPreview.rr.toFixed(2)} : 1</Text>
                  </View>
                </View>
              ) : null}
              {ticketPreview && ticketPreview.riskPct > settings.maxRisk + 0.0001 ? <Text style={{ color: TK.ink, fontSize: 11.5, fontWeight: '700' }}>⚠ {ticketPreview.riskPct.toFixed(2)}% is above your {settings.maxRisk}% per-trade limit.</Text> : null}
              {ticketIssue ? <Text style={{ color: TK.red, fontSize: 12 }}>{ticketIssue}</Text> : null}
              <Text style={{ color: TK.muted, fontSize: 11 }}>The order is placed on the chart as lines you can still drag. Press OK there to go on and log the trade.</Text>
            </ScrollView>

            {/* Sell / Buy, or one button for a pending order */}
            <View style={{ padding: 14, borderTopWidth: 1, borderTopColor: TK.line, flexDirection: 'row', gap: 10 }}>
              {pending ? (
                <Pressable
                  onPress={() => placeTicket(ticketTab.dir)}
                  disabled={!!(ticketMain && ticketMain.issue)}
                  accessibilityRole="button"
                  style={({ pressed }) => [{ flex: 1, height: 54, borderRadius: 14, backgroundColor: ticketTab.dir === 'Long' ? '#1E7BE6' : '#E5471F', alignItems: 'center', justifyContent: 'center', opacity: ticketMain && ticketMain.issue ? 0.35 : pressed ? 0.85 : 1 }]}
                >
                  <Text style={{ color: '#FFFFFF', fontSize: 16.5, fontWeight: '800' }}>Place {ticketTab.label}</Text>
                </Pressable>
              ) : (
                <>
                  <Pressable
                    onPress={() => placeTicket('Short')}
                    disabled={!!ticketSell.issue}
                    accessibilityRole="button"
                    accessibilityLabel={`Sell ${sym}`}
                    style={({ pressed }) => [{ flex: 1, height: 54, borderRadius: 14, backgroundColor: '#E5471F', alignItems: 'center', justifyContent: 'center', opacity: ticketSell.issue ? 0.35 : pressed ? 0.85 : 1 }]}
                  >
                    <Text style={{ color: '#FFFFFF', fontSize: 17, fontWeight: '800' }}>Sell</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => placeTicket('Long')}
                    disabled={!!ticketBuy.issue}
                    accessibilityRole="button"
                    accessibilityLabel={`Buy ${sym}`}
                    style={({ pressed }) => [{ flex: 1, height: 54, borderRadius: 14, backgroundColor: '#1E7BE6', alignItems: 'center', justifyContent: 'center', opacity: ticketBuy.issue ? 0.35 : pressed ? 0.85 : 1 }]}
                  >
                    <Text style={{ color: '#FFFFFF', fontSize: 17, fontWeight: '800' }}>Buy</Text>
                  </Pressable>
                </>
              )}
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );

  // "+" menu: trade entry and the insight cards. It is always white, in dark mode too, so it is its own modal with
  // fixed colours instead of the themed Sheet. The insight pages open inside the same modal, on a small panel in the
  // theme colours, so their text stays readable.
  const menuSheet = (
  <Modal visible={secOpen} transparent animationType="slide" onRequestClose={() => setSecOpen(false)} supportedOrientations={['portrait', 'landscape']}>
    <View style={{ flex: 1, justifyContent: 'flex-end' }}>
      <Pressable onPress={() => setSecOpen(false)} accessibilityRole="button" accessibilityLabel="Close menu" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.55)' }} />
      <View style={{ maxHeight: Math.round(winH * 0.9), backgroundColor: MENU_WHITE, borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 6, minHeight: 56, borderBottomWidth: 1, borderBottomColor: MENU_LINE }}>
          <Text numberOfLines={1} style={{ flex: 1, color: MENU_INK, fontSize: 18, fontWeight: '800' }}>{menuTitle}</Text>
          <Pressable onPress={() => setSecOpen(false)} accessibilityRole="button" accessibilityLabel="Close" style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="x" size={20} color={MENU_INK} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 24 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {section === 'home' ? (
            <View style={{ gap: 20, width: '100%', alignSelf: 'stretch' }}>
              <Pressable
                onPress={() => pickMenu('trade')}
                accessibilityRole="button"
                accessibilityLabel="Trade entry. Place a buy or sell with draggable stop and target"
                style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 20, backgroundColor: MENU_INK }, pressed && { opacity: 0.85 }]}
              >
                <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: '#FFFFFF1F', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="trending-up" size={22} color="#FFFFFF" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 16 }}>Trade entry</Text>
                  <Text style={{ color: '#FFFFFF', opacity: 0.7, fontSize: 12.5 }}>Place a buy or sell with draggable stop and target</Text>
                </View>
                <Icon name="chevron-right" size={20} color="#FFFFFF" />
              </Pressable>

              <View style={{ gap: 10 }}>
                <Text style={{ color: MENU_MUTED, fontSize: 12, fontWeight: '700', letterSpacing: 0.8 }}>AI TOOLS</Text>
                <View style={{ borderRadius: 18, borderWidth: 1, borderColor: MENU_LINE, backgroundColor: MENU_SOFT, overflow: 'hidden' }}>
                  {MENU.map(([key, label, icon, hint], i) => <HubRow key={key} first={i === 0} hue={HUE[key]} icon={icon} title={label} hint={hint} onPress={() => pickMenu(key)} />)}
                </View>
              </View>

              <View style={{ gap: 10 }}>
                <Text style={{ color: MENU_MUTED, fontSize: 12, fontWeight: '700', letterSpacing: 0.8 }}>CHART</Text>
                <View style={{ borderRadius: 18, borderWidth: 1, borderColor: MENU_LINE, backgroundColor: MENU_SOFT, overflow: 'hidden' }}>
                  <HubRow first hue="#2F6BFF" icon="bell" title="Price alert" on={!!alertLine} hint={alertLine ? 'Alert line is on the chart' : 'Get notified when price reaches a level'} onPress={() => pickMenu('alert')} />
                  <HubRow hue="#6B7280" icon="settings" title="Chart settings" hint="Risk, sessions, favourites and display" onPress={() => pickMenu('settings')} />
                </View>
              </View>
            </View>
          ) : (
            <View>
              {section === 'brief' ? <AIBrief sym={sym} candles={candles} tf={tf} /> : null}
              {section === 'edge' ? <MyEdge sym={sym} /> : null}
              {section === 'news' ? <NewsEvents sym={sym} /> : null}
              {section === 'corr' ? <Correlations sym={sym} /> : null}
              {section === 'sent' ? <Sentiment /> : null}
            </View>
          )}
        </ScrollView>
        {section !== 'home' ? (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderTopColor: MENU_LINE }}>
            <Pressable onPress={() => setSection('home')} accessibilityRole="button" accessibilityLabel="Back" style={({ pressed }) => [{ height: 44, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6 }, pressed && { opacity: 0.6 }]}>
              <Icon name="chevron-left" size={18} color={MENU_INK} />
              <Text style={{ color: MENU_INK, fontWeight: '700', fontSize: 14 }}>Back</Text>
            </Pressable>
            <Pressable onPress={() => setSecOpen(false)} accessibilityRole="button" accessibilityLabel="Close" style={({ pressed }) => [{ height: 44, paddingHorizontal: 22, borderRadius: 14, backgroundColor: MENU_INK, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.8 }]}>
              <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 14 }}>Close</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  </Modal>
  );

  // AI chart analysis: a small panel that floats over the chart (drag it by its top bar, shrink it, or close it),
  // so the chart stays visible while it runs and after. Progress first, then the structure summary and the AI's explanation.
  const analysisPanel = (
    <AnalysisFloatingPanel visible={anaOpen} title={`${sym} · AI chart analysis`} onClose={() => setAnaOpen(false)}>
      <AnalysisOverlay
        visible
        status={ana.status}
        step={ana.step}
        steps={ana.steps}
        analysis={ana.analysis}
        commentary={ana.commentary}
        commentaryError={ana.commentaryError}
        error={ana.error}
        decimals={a.dec}
        live={ana.live}
        onCancel={() => { ana.stop(); setAnaOpen(false); }}
        onClear={() => { ana.clear(); setHistory((h) => h.map((snap) => snap.filter((d) => !d.analysis))); setAnaOpen(false); }}
        onRunAgain={() => ana.startWithCandles(candles)}
        onToggleLive={ana.toggleLive}
      />
    </AnalysisFloatingPanel>
  );

  // Pair picker: your markets first; type to search every market.
  const query = symQuery.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const symList = query
    ? assets.filter((x) => `${x.sym}${x.name}`.toUpperCase().replace(/[^A-Z0-9]/g, '').includes(query))
    : [...new Set(marketList)].map((m) => assetBy(m));
  const symbolSheet = (
    <WhiteSheet visible={symOpen} onClose={() => { setSymOpen(false); setSymQuery(''); }} title="Change pair">
      <WField label="Search" value={symQuery} onChangeText={setSymQuery} placeholder="Symbol or name" autoCapitalize="characters" autoCorrect={false} style={{ flexBasis: 'auto', flexGrow: 0 }} />
      <View>
        {symList.map((x, k) => (
          <Pressable
            key={x.sym}
            onPress={() => switchSym(x.sym)}
            accessibilityRole="button"
            accessibilityState={{ selected: x.sym === sym }}
            style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, borderTopWidth: k ? 1 : 0, borderTopColor: W.line }, pressed && { opacity: 0.7 }]}
          >
            <View style={{ flex: 1 }}>
              <WText size={15} bold>{x.sym}</WText>
              <WText size={12} muted numberOfLines={1}>{x.name}</WText>
            </View>
            {x.sym === sym ? <Icon name="check" size={18} color={W.ink} /> : null}
          </Pressable>
        ))}
        {!symList.length ? <WText size={13} muted>No market matches your search.</WText> : null}
      </View>
    </WhiteSheet>
  );

  return (
    <Frame active="markets" onSelect={(key) => { if (key !== 'markets') navigation.navigate('Main', { tab: key, ts: Date.now() }); }}>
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

          {/* Header: full width, same colour as the chart. The chart box starts right below it. The pair name shows with the percentage it moved today,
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
                  {landscape ? null : (
                    <View style={{ flexShrink: 1 }}>
                      <T v="small" muted numberOfLines={1}>{a.name}</T>
                      <Row style={{ alignItems: 'flex-end', flexWrap: 'wrap' }} gap={12}>
                        <T v="h1">{sym}</T>
                        <Delta value={a.chg} size={15} style={{ marginBottom: 4 }} />
                      </Row>
                      {showSessions ? <SessionLine always={always} /> : null}
                    </View>
                  )}
                </Row>
              </Row>
            </View>
          </View>

          {/* Drawing toolbar: grip, template, colours, text, width, line style, delete and more, over the top of the chart */}
          {stageH > 0 ? styleBar(topInset + 8) : null}

          {/* Chip to reopen the AI analysis while its drawings are on the chart */}
          {stageH > 0 && ana.status !== 'idle' && !anaOpen && !selDrawing ? (
            <View pointerEvents="box-none" style={{ position: 'absolute', right: 12, top: topInset + 8 }}>
              <Pressable
                onPress={() => setAnaOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="Open AI chart analysis"
                style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 34, borderRadius: 17, borderWidth: 1, borderColor: c.border, backgroundColor: c.elevated2 }, pressed && { opacity: 0.7 }]}
              >
                <Icon name={ana.status === 'error' ? 'alert-circle' : 'activity'} size={14} />
                <T v="caption" bold>{ana.status === 'running' ? `Analysing ${Math.max(1, ana.step + 1)}/${ana.steps.length}` : ana.status === 'error' ? 'Analysis failed' : 'AI analysis'}</T>
              </Pressable>
            </View>
          ) : null}

          {floating(16)}
          {!full ? analysisPanel : null}
          {stageH > 0 ? toolsPanel(stageH, topInset) : null}
        </View>

        {/* Toolbar: 100% width, sits directly above the app navigation bar */}
        {toolbarEl}
      </View>

      {!full ? textSheet : null}
      {!full ? shapeSheetEl : null}
      {!full ? objectSheet : null}
      {!full ? settingsSheet : null}
      {!full ? alertSheet : null}

      {!full ? tradeSheet : null}
      {!full ? positionSheet : null}
      {!full ? menuSheet : null}
      {!full ? symbolSheet : null}

      {/* Full screen: same layout as the normal screen. No side padding, so the chart and prices reach both walls,
          and nothing sits between the header, the buttons and the chart box. */}
      <Modal visible={full} animationType="fade" onRequestClose={() => (toolsOpen ? setToolsOpen(false) : setFull(false))} supportedOrientations={['portrait', 'landscape']} statusBarTranslucent={landscape}>
        {full && landscape ? <StatusBar hidden /> : null}
        <SafeAreaView edges={landscape ? ['left', 'right', 'bottom'] : undefined} style={{ flex: 1, backgroundColor: c.bg }}>
          <View style={{ flex: 1, paddingTop: landscape ? 0 : 12, backgroundColor: c.bg }}>
            {landscape ? null : (
              <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start', paddingHorizontal: 12 }}>
                <View>
                  <Row gap={10}>
                    <T v="h2">{sym}</T>
                    <Delta value={a.chg} size={13} />
                  </Row>
                  {showSessions ? <SessionLine always={always} /> : null}
                </View>
              </Row>
            )}
            {/* The chart takes all the space left above the toolbar and goes edge to edge. It keeps the same space under its box for the time labels as the normal screen. */}
            <View style={{ flex: 1 }} onLayout={(e) => setFsBoxH(Math.round(e.nativeEvent.layout.height))}>
              {chartEl(fsH)}
              {layout === '1' ? <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 36 }}>{railEl(Math.max(80, fsH - 80))}</View> : null}
              {styleBar(8)}
              {floating(4)}
              {analysisPanel}
              {toolsPanel(fsH)}
            </View>
          </View>
          {toolbarEl}
          {textSheet}
          {shapeSheetEl}
          {objectSheet}
          {alertSheet}
          {full ? settingsSheet : null}
          {full ? tradeSheet : null}
          {full ? positionSheet : null}
          {full ? menuSheet : null}
          {full ? symbolSheet : null}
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
    <View style={{ gap: 10 }}>
      {events.length ? events.map((e) => (
        <WPanel key={e.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 }}>
          <Icon name="calendar" size={16} color={W.ink} />
          <WText size={15} bold style={{ flex: 1 }}>{e.label}</WText>
          <WText size={13} muted>{e.day} {e.time}</WText>
        </WPanel>
      )) : <WText size={13} muted>No scheduled releases for {sym} in this week's calendar.</WText>}
      {items.map((n) => (
        <WPanel key={n.id} style={{ gap: 4 }}>
          <WText size={15} bold>{n.headline}</WText>
          <WText size={12} muted>{n.source}, {n.time}</WText>
          {n.summary ? <WText size={13} style={{ marginTop: 6 }}>✦ {n.summary}</WText> : null}
        </WPanel>
      ))}
      {!items.length && !loading ? <WText size={13} muted>No recent headlines about {sym}.</WText> : null}
    </View>
  );
}