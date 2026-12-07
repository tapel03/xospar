import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Pressable, Text } from 'react-native';
import Svg, { Line, Rect, Polyline, Polygon, Circle, Ellipse, G, ClipPath, Text as SvgText, Defs, LinearGradient, Stop } from 'react-native-svg';
import { colors as c, mono } from '../../theme/tokens';
import { Icon } from '../ui';

const AX = 52; // right-hand price axis width
const GAP = 0; // no space between the chart border and the price column: they share one edge
const BOTTOM = 30; // space under the chart box for the time labels (outside the border)
const DASH = { solid: undefined, dashed: '6 4', dotted: '2 3' };
const TF_MIN = { '1m': 1, '5m': 5, '15m': 15, '1H': 60, '4H': 240, '1D': 1440, '1W': 10080, '1M': 43200 };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MIN_VIS = 8; // most zoomed in: 8 candles on screen
const MAX_VIS = 300; // most zoomed out
const HOLD_MS = 120; // short hold on a line before it can be dragged (touching a line's grip pill drags at once)
const GRAB = 24; // how close (px) a touch must be to a line to grab it
const GRIP_W = 84; // width (px) of the SL / TP / ALERT pill area at the right end of the plot
const SNAP_PX = 10; // the magnet only pulls when a candle value is within this many pixels
const HANDLE_GRAB = 26; // how close (px) a touch must be to a drawing's handle to grab it
const HANDLE = 16; // size of the rounded-square handle
const ASK_COLOR = '#F5B54A';
const pad2 = (n) => String(n).padStart(2, '0');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
let gradCount = 0;

// Drawing tools.
// Tap tools: press, slide to place, lift to finish (a live preview follows the finger).
// Position tools are tap tools too: one tap places a ready-made box you then reshape with its handles.
// Drag tools take a start and an end. Path takes any number of taps and ends with "Tap to finish up". Brush follows the finger.
const POSITION_TOOLS = ['long', 'short', 'rr'];
const TAP_TOOLS = ['hline', 'hray', 'vline', 'text', 'avwap', ...POSITION_TOOLS];
const DRAG_TOOLS = ['trend', 'ray', 'ext', 'parallel', 'regression', 'ellipse', 'arrow', 'rect', 'triangle', 'fibr', 'fibe', 'fibc', 'pitch', 'pmeasure', 'tmeasure', 'vprofile', 'elliott'];
const FIB_R = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
const FIB_E = [0, 0.618, 1, 1.272, 1.618, 2, 2.618];
const FIB_C = [0, 0.382, 0.618, 1, 1.618];
const WAVES = [[0, 0], [0.18, 0.5], [0.32, 0.3], [0.68, 1], [0.8, 0.72], [1, 1.12]];

/**
 * Chart display settings. The screen stores the user's choices and passes them in as `prefs`.
 * up / down are hex colours; null means the theme's green and red.
 */
export const CHART_DEFAULTS = {
  ohlc: false, dataWindow: false, grid: true, pnl: true, sltp: true, separators: false,
  askLine: true, lastLine: true, countdown: true, free: true, positions: true,
  up: null, down: null,
};

/** Time left until the current candle closes. */
function countdown(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400); const h = Math.floor((s % 86400) / 3600); const m = Math.floor((s % 3600) / 60); const x = s % 60;
  if (d > 0) return `${d}d ${pad2(h)}h`;
  if (h > 0) return `${pad2(h)}:${pad2(m)}:${pad2(x)}`;
  return `${pad2(m)}:${pad2(x)}`;
}

/** A span of minutes as text: 45m, 3h 20m, 2d. */
function durText(mins) {
  const m = Math.round(mins);
  if (m >= 1440) return `${(m / 1440).toFixed(1).replace('.0', '')}d`;
  if (m >= 60) return `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`;
  return `${m}m`;
}

/** Distance from a point to a line segment. */
function segDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1; const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? clamp(((px - x1) * dx + (py - y1) * dy) / len2, 0, 1) : 0;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/** A round step (1, 2, 5 times a power of ten) so that about `count` labels fit in `range`. */
function niceStep(range, count) {
  const raw = range / Math.max(1, count);
  if (!(raw > 0) || !isFinite(raw)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / p;
  const m = f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10;
  return m * p;
}

/** Points of a new drawing from the start and end of a drag. A triangle gets three points. */
function buildPts(kind, p0, p1) {
  if (kind === 'triangle') return [{ i: p0.i, p: p1.p }, { i: p1.i, p: p1.p }, { i: (p0.i + p1.i) / 2, p: p0.p }];
  return [p0, p1];
}

/** Current price on the right axis with the candle-close countdown under it. Ticks every second on its own, so the chart does not redraw. */
function PriceTag({ top, color, price, tfMin, count }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!count) return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [count]);
  const M = tfMin * 60000;
  const left = (Math.floor(now / M) + 1) * M - now;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: count ? top : top + 7, width: AX - 2, height: count ? 32 : 18, borderRadius: 4, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: c.black, fontFamily: mono, fontSize: 10, fontWeight: '800', lineHeight: 13 }} numberOfLines={1}>{price}</Text>
      {count ? <Text style={{ color: c.black, fontFamily: mono, fontSize: 10, lineHeight: 13, opacity: 0.85 }} numberOfLines={1}>{countdown(left)}</Text> : null}
    </View>
  );
}

/**
 * Price chart: candles, bars, line or area, with zones, horizontal levels and event markers.
 * Layout: one bordered box holds the candles. The time labels sit just under the box, outside its border.
 * The price column shares the box's right edge and runs to the right wall, with no space between them.
 * The box starts exactly at `topInset`, so there is no space between the screen's top bar and the chart.
 * Gestures (when the chart is interactive and the cursor tool is active):
 *   drag            pan left/right through time and up/down through price (up/down only when "free movement" is on)
 *   pinch           zoom the time axis (candles get wider or narrower)
 *   drag price axis stretch or squeeze the price scale
 *   drag time axis  zoom the time axis
 *   touch a line's SL / TP / ALERT pill, then drag: move that line at once
 *   hold + drag     on the line itself: move that line
 *   tap a drawing   select it. A selected drawing shows rounded-square handles (corners and edge middles).
 *   drag a handle   reshape the selected drawing
 *   drag the shape  move the selected drawing
 * Drawing tools handled here (any tool other than the cursor):
 *   'crosshair' (press and drag), tap tools (horizontal line, horizontal ray, vertical line, text, anchored VWAP,
 *   buy / sell position, risk / reward), drag tools (trend line, ray, extended line, channels, regression, ellipse,
 *   arrow, rectangle, triangle, Fibonacci, pitchfork, measurements, volume profile, Elliott waves),
 *   the path tool (tap points, then "Tap to finish up") and the brush.
 *
 * shapes: [{ id, kind, pts: [{ i, p }], off?, text?, note?, stop?, color?, fillColor?, fillOn?, fillOpacity?, width?, dash?, targetColor?, stopColor? }]
 * onShape({ kind, pts, off?, stop? }) is called when a new shape has been drawn.
 * selectedShape: id of the selected shape. onSelectShape(id|null) is called when the user taps a shape or empty space.
 * onShapeEdit(id, { pts?, off?, stop? }) is called once when the user finishes moving or reshaping a shape.
 * editable: false stops selecting and editing (locked drawings).
 * position: { dir: 'Long'|'Short', entry, stop, target, slText, tpText } drawn at the newest candle.
 * onPosition({ stop }) or onPosition({ target }) is called while a line is being dragged.
 * alertLine: { price } a draggable alert level. onAlertLine({ price }) is called while it is being dragged.
 * prefs: display settings, see CHART_DEFAULTS.
 * ask: ask price for the optional ask line.
 * openPositions: [{ id, dir, entry, size, pnl, stop, target }] open positions on this market, drawn as entry lines.
 * onOpenPositionEdit(positionId, { stop } | { target }): called once when the finger lifts after dragging the SL or TP line of an open position.
 * onPositionPress(position): called when the tag on a position's entry line is tapped (to close it or edit its SL / TP).
 */
/** No candles yet (loading, market not covered, offline): a quiet placeholder instead of an empty plot. */
export default function CandleChart(props) {
  const list = Array.isArray(props.candles) ? props.candles.filter((k) => k && Number.isFinite(k.c) && Number.isFinite(k.h) && Number.isFinite(k.l)) : [];
  if (!list.length) {
    return (
      <View style={{ height: props.height || 300, alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        <Icon name="bar-chart-2" size={22} color={c.muted} />
        <Text style={{ color: c.muted, fontSize: 13 }}>{props.emptyText || 'No chart data for this market yet'}</Text>
      </View>
    );
  }
  return <CandleChartPlot {...props} candles={list} />;
}

function CandleChartPlot({
  candles = [], height = 300, topInset = 0, decimals = 2, type = 'candles', tf = '1H',
  zones = [], lines = [], shapes = [], markers = [], tool = 'cursor', hideDrawings = false, magnet = true,
  onShape, onMarker, selectedMarker, position = null, onPosition,
  alertLine = null, onAlertLine,
  selectedShape = null, onSelectShape, onShapeEdit, editable = true,
  prefs = null, ask = null, openPositions = [], onPositionPress, onOpenPositionEdit, emptyText,
}) {
  const [w, setW] = useState(0);
  const [cross, setCross] = useState(null); // { x, y }
  const [draw, setDraw] = useState(null); // { pts: [{ x, y }] } shape being drawn
  const [multi, setMulti] = useState([]); // points of a path being drawn: [{ i, p }]
  // ' · +$12.34' for the profit or loss an open position would have at `level` (empty when its value per unit is unknown).
  const amtText = (q, level) => {
    if (!q.vpu) return '';
    const v = (q.dir === 'Long' ? level - q.entry : q.entry - level) * Number(q.size) * q.vpu;
    return Number.isFinite(v) ? ` · ${v < 0 ? '−' : '+'}$${Math.abs(v).toFixed(2)}` : '';
  };
  // Where an open position's box sits: the candle it was taken on (from its open time), how far right it runs, whether a
  // later candle has already touched its stop loss or take profit, and whether price is on the winning side now.
  const opGeom = (q) => {
    if (!n || !step) return null;
    let k0 = n - 1;
    const at = Number(q.openedAt);
    if (Number.isFinite(at) && at > 0) {
      const bucket = Math.floor(at / Mms) * Mms;
      k0 = Math.round(n - 1 - (base - bucket) / Mms);
      k0 = Math.max(0, Math.min(n - 1, k0));
    }
    const long = q.dir === 'Long';
    let hit = null;
    for (let k = k0 + 1; k < n && !hit; k++) {
      const cd = candles[k];
      if (Number.isFinite(q.stop) && (long ? cd.l <= q.stop : cd.h >= q.stop)) hit = { k, kind: 'sl' };
      else if (Number.isFinite(q.target) && (long ? cd.h >= q.target : cd.l <= q.target)) hit = { k, kind: 'tp' };
    }
    const cur = Number.isFinite(Number(q.price)) ? Number(q.price) : candles[n - 1].c;
    return { k0, hit, xL: xAt(k0), xR: hit ? xAt(hit.k) + step / 2 : plotW, inProfit: long ? cur > q.entry : cur < q.entry };
  };
  const [opDrag, setOpDrag] = useState(null); // { id, which: 'stop'|'target', price } SL/TP of an open position being dragged
  const [ovr, setOvr] = useState(null); // { id, patch } shape being moved or reshaped right now
  const [active, setActive] = useState(null); // 'stop' | 'target' | 'alert' while a line is being dragged
  const [view, setView] = useState({ vis: null, off: 0, vp: 0, vz: 1 }); // zoom and pan
  const viewRef = useRef(view);
  const g = useRef(null);
  const gid = useMemo(() => `fill${++gradCount}`, []);
  const cid = `${gid}clip`;

  const n = candles.length;
  const P = { ...CHART_DEFAULTS, ...(prefs || {}) };
  const upC = P.up || c.green;
  const downC = P.down || c.red;
  // Only the main chart (the one with drawing callbacks) pans and zooms. Small charts inside scroll views stay still.
  const pannable = !!onShape;
  const tfMin = TF_MIN[tf] || 60;
  const Mms = tfMin * 60000;
  const base = useMemo(() => Math.floor(Date.now() / Mms) * Mms, [Mms]); // open time of the newest candle
  // The box border sits at padTop - 4, which is exactly topInset. The same rule applies in normal and full screen,
  // so the chart always starts right under whatever is above it.
  const padTop = topInset + 4;
  const plotW = Math.max(0, w - AX);
  const ph = Math.max(10, height - padTop - BOTTOM);
  const axisY = padTop + ph; // bottom edge of the chart box
  const boxTop = padTop - 4; // top edge of the chart box and the price column
  const boxRight = Math.max(0, plotW - GAP); // right edge of the chart box

  // New data: start from the full view again.
  const firstO = n ? candles[0].o : 0;
  useEffect(() => {
    if (!pannable) return;
    const v = { vis: null, off: 0, vp: 0, vz: 1 };
    viewRef.current = v;
    setView(v);
  }, [n, firstO, pannable]);

  useEffect(() => () => { if (g.current && g.current.timer) clearTimeout(g.current.timer); }, []);

  // Points of an unfinished path are dropped when another tool is picked.
  useEffect(() => { if (tool !== 'path') setMulti([]); }, [tool]);

  const visible = view.vis == null ? n : view.vis;
  const off = view.off;
  const right = n - off; // index just past the right edge
  const first = right - visible; // index at the left edge
  const step = visible ? plotW / visible : 0;
  const xAt = (k) => (k - first + 0.5) * step;

  const i0 = Math.max(0, Math.floor(first));
  const i1 = Math.min(n - 1, Math.ceil(right));

  const { lo, hi } = useMemo(() => {
    if (!n) return { lo: 0, hi: 1 };
    let mn = Infinity; let mx = -Infinity;
    const a0 = i0 <= i1 ? i0 : 0; const a1 = i0 <= i1 ? i1 : n - 1;
    for (let k = a0; k <= a1; k++) { mn = Math.min(mn, candles[k].l); mx = Math.max(mx, candles[k].h); }
    if (!hideDrawings) {
      lines.forEach((l) => { mn = Math.min(mn, l.price); mx = Math.max(mx, l.price); });
      zones.forEach((z) => { mn = Math.min(mn, z.low); mx = Math.max(mx, z.high); });
      if (position) {
        [position.entry, position.stop, position.target].forEach((p) => { mn = Math.min(mn, p); mx = Math.max(mx, p); });
      }
      if (alertLine) { mn = Math.min(mn, alertLine.price); mx = Math.max(mx, alertLine.price); }
    }
    const pad = (mx - mn) * 0.08 || 1;
    const l0 = mn - pad; const h0 = mx + pad;
    const range = h0 - l0;
    const mid = (l0 + h0) / 2 + view.vp * range;
    const half = (range / 2) * view.vz;
    return { lo: mid - half, hi: mid + half };
  }, [candles, lines, zones, hideDrawings, n, i0, i1, view.vp, view.vz, position && position.entry, position && position.stop, position && position.target, alertLine && alertLine.price]);

  const yAt = (p) => padTop + ((hi - p) / (hi - lo)) * ph;
  const priceAt = (y) => hi - ((y - padTop) / ph) * (hi - lo);
  const fmt = (p) => Number(p).toFixed(decimals);
  const rawIdx = (x) => Math.floor(first + x / (step || 1));
  const indexAt = (x) => clamp(rawIdx(x), 0, Math.max(0, n - 1));

  // Soft magnet: it only pulls to the candle's open, high, low or close when that value is within a few pixels.
  // Further away, the point follows the finger freely, so dragging stays smooth.
  const snap = (x, p) => {
    if (!magnet || !n) return p;
    const k = candles[indexAt(x)];
    const opts = [k.o, k.h, k.l, k.c];
    const best = opts.reduce((b, v) => (Math.abs(v - p) < Math.abs(b - p) ? v : b), opts[0]);
    return Math.abs(yAt(best) - yAt(p)) <= SNAP_PX ? best : p;
  };

  // Screen position to chart position: i is a (fractional) candle index, p is a price.
  const rawPt = (x, y) => ({ i: Number((x / (step || 1) + first - 0.5).toFixed(3)), p: priceAt(y) });
  const toPt = (x, y) => ({ ...rawPt(x, y), p: snap(x, priceAt(y)) });

  /** A ready-made buy / sell / risk-reward box placed at one tap: target at 2R, stop at 1R. */
  const makePosition = (kind, pt) => {
    const d = (hi - lo) * 0.1;
    const isLong = kind !== 'short';
    const wI = Math.max(6, visible * 0.25);
    return { kind, pts: [pt, { i: pt.i + wI, p: isLong ? pt.p + d : pt.p - d }], stop: isLong ? pt.p - d / 2 : pt.p + d / 2 };
  };

  // Price axis: round values (1.1650, 1.1660...) spaced about 46 px apart, so the prices are never crowded.
  const ticks = useMemo(() => {
    if (!(hi > lo)) return [];
    const count = Math.max(3, Math.floor(ph / 46));
    const stepP = niceStep(hi - lo, count);
    const startK = Math.ceil(lo / stepP);
    const out = [];
    for (let k = startK; out.length < 24; k++) {
      const v = k * stepP;
      if (v > hi) break;
      out.push(v);
    }
    return out;
  }, [lo, hi, ph]);
  const last = n ? candles[n - 1] : null;
  const up = last ? last.c >= last.o : true;
  const bodyW = Math.max(1.5, step * 0.62);

  /* ---------- time axis ---------- */
  const timeLabel = (i) => {
    const t = new Date(base - (n - 1 - i) * Mms);
    if (tfMin >= 1440) return `${t.getDate()} ${MON[t.getMonth()]}`;
    const prev = new Date(base - (n - i) * Mms);
    if (t.getDate() !== prev.getDate()) return `${t.getDate()} ${MON[t.getMonth()]}`;
    return `${pad2(t.getHours())}:${pad2(t.getMinutes())}`;
  };
  const fullTime = (i) => {
    const t = new Date(base - (n - 1 - i) * Mms);
    return `${t.getDate()} ${MON[t.getMonth()]} ${pad2(t.getHours())}:${pad2(t.getMinutes())}`;
  };
  const every = Math.max(1, Math.ceil(64 / (step || 1)));
  const timeTicks = [];
  if (n && step) {
    for (let i = Math.ceil(first / every) * every; i <= right; i += every) {
      const x = xAt(i);
      if (x >= 22 && x <= plotW - 22) timeTicks.push(i);
    }
  }

  /* ---------- drawn shapes: the list shown (with any edit in progress), handles and hit tests ---------- */
  const shown = ovr ? shapes.map((s) => (s.id === ovr.id ? { ...s, ...ovr.patch } : s)) : shapes;
  const selShape = editable && tool === 'cursor' && selectedShape ? shown.find((s) => s.id === selectedShape) : null;

  // Line through two points, pushed out to the right edge (ray) or to both edges (extended line).
  const reach = (x1, y1, x2, y2, both) => {
    const dx = x2 - x1; const dy = y2 - y1;
    if (Math.abs(dx) < 0.5) return [x2, padTop, x2, axisY];
    const m = dy / dx;
    const xe = dx > 0 ? plotW : 0;
    const xs = both ? (dx > 0 ? 0 : plotW) : x1;
    return [xs, y1 + m * (xs - x1), xe, y1 + m * (xe - x1)];
  };

  /** Geometry of a buy / sell / risk-reward box: entry is pts[0], target is the last point's price, stop is s.stop. */
  const posGeom = (s) => {
    const a = s.pts[0]; const b = s.pts[s.pts.length - 1];
    const isLong = s.kind === 'long' ? true : s.kind === 'short' ? false : b.p >= a.p;
    const dflt = Math.abs(b.p - a.p) || (hi - lo) * 0.05;
    const stopP = s.stop != null ? s.stop : (isLong ? a.p - dflt / 2 : a.p + dflt / 2);
    const ax = xAt(a.i); const bx = xAt(b.i);
    const x1 = Math.min(ax, bx);
    const x2 = Math.max(ax, bx, x1 + 24);
    return { a, b, isLong, stopP, tp: b.p, x1, x2, yE: yAt(a.p), yT: yAt(b.p), yS: yAt(stopP) };
  };

  /** The handles of a shape: where they are on screen, and how a drag of one changes the shape. */
  const anchorsOf = (s) => {
    const pts = s.pts || [];
    if (!pts.length || !n || s.kind === 'brush') return [];
    const a = pts[0]; const b = pts[pts.length - 1];
    const ax = xAt(a.i); const ay = yAt(a.p); const bx = xAt(b.i); const by = yAt(b.p);
    const tick = (hi - lo) * 0.002;

    // Horizontal line: one handle near the right end that slides it up and down.
    if (s.kind === 'hline') {
      return [{ x: Math.max(24, plotW * 0.82), y: ay, set: (pt, ps) => ({ pts: [{ i: ps[0].i, p: pt.p }] }) }];
    }

    // Position boxes: left handle moves the whole box, middle handles set target and stop, right handle sets the width.
    if (POSITION_TOOLS.includes(s.kind)) {
      const gm = posGeom(s);
      const mx = (gm.x1 + gm.x2) / 2;
      return [
        {
          x: gm.x1, y: gm.yE,
          set: (pt, ps, o) => {
            const di = pt.i - ps[0].i; const dp = pt.p - ps[0].p;
            return { pts: ps.map((q) => ({ i: q.i + di, p: q.p + dp })), ...(o.stop != null ? { stop: o.stop + dp } : null) };
          },
        },
        { x: mx, y: gm.yT, raw: true, set: (pt, ps) => ({ pts: [ps[0], { i: ps[ps.length - 1].i, p: gm.isLong ? Math.max(pt.p, ps[0].p + tick) : Math.min(pt.p, ps[0].p - tick) }] }) },
        { x: mx, y: gm.yS, raw: true, set: (pt, ps) => ({ stop: gm.isLong ? Math.min(pt.p, ps[0].p - tick) : Math.max(pt.p, ps[0].p + tick) }) },
        { x: gm.x2, y: gm.yE, raw: true, set: (pt, ps) => ({ pts: [ps[0], { i: Math.max(ps[0].i + 2, pt.i), p: ps[ps.length - 1].p }] }) },
      ];
    }

    // Rectangle: four corners and the middle of each edge (corners first, so they win when the box is thin).
    if (s.kind === 'rect') {
      const mx = (ax + bx) / 2; const my = (ay + by) / 2;
      return [
        { x: ax, y: ay, set: (pt, ps) => ({ pts: [pt, ps[1]] }) },
        { x: bx, y: ay, set: (pt, ps) => ({ pts: [{ i: ps[0].i, p: pt.p }, { i: pt.i, p: ps[1].p }] }) },
        { x: bx, y: by, set: (pt, ps) => ({ pts: [ps[0], pt] }) },
        { x: ax, y: by, set: (pt, ps) => ({ pts: [{ i: pt.i, p: ps[0].p }, { i: ps[1].i, p: pt.p }] }) },
        { x: mx, y: ay, set: (pt, ps) => ({ pts: [{ i: ps[0].i, p: pt.p }, ps[1]] }) },
        { x: mx, y: by, set: (pt, ps) => ({ pts: [ps[0], { i: ps[1].i, p: pt.p }] }) },
        { x: ax, y: my, raw: true, set: (pt, ps) => ({ pts: [{ i: pt.i, p: ps[0].p }, ps[1]] }) },
        { x: bx, y: my, raw: true, set: (pt, ps) => ({ pts: [ps[0], { i: pt.i, p: ps[1].p }] }) },
      ];
    }

    const out = pts.map((q, k) => ({
      x: xAt(q.i), y: yAt(q.p),
      set: (pt, ps) => ({ pts: ps.map((o, m) => (m === k ? pt : o)) }),
    }));
    // The channel, Fib channel and pitchfork also have a width handle.
    const offP = s.off || (hi - lo) * 0.12;
    if (s.kind === 'parallel') out.push({ x: bx, y: yAt(b.p - offP), raw: true, set: (pt, ps) => ({ off: ps[ps.length - 1].p - pt.p }) });
    if (s.kind === 'fibc' || s.kind === 'pitch') out.push({ x: bx, y: yAt(b.p + offP), raw: true, set: (pt, ps) => ({ off: pt.p - ps[ps.length - 1].p }) });
    return out;
  };

  /** True when a touch at (x, y) is on the shape's body. */
  const hitShape = (s, x, y) => {
    const pts = s.pts || [];
    if (!pts.length || !n) return false;
    const a = pts[0]; const b = pts[pts.length - 1];
    const ax = xAt(a.i); const ay = yAt(a.p); const bx = xAt(b.i); const by = yAt(b.p);
    const T = 16;
    switch (s.kind) {
      case 'hline': return Math.abs(y - ay) <= T;
      case 'hray': return Math.abs(y - ay) <= T && x >= ax - T;
      case 'vline': return Math.abs(x - ax) <= T;
      case 'avwap': return Math.hypot(x - ax, y - ay) <= T + 4;
      case 'text': { const wt = String(s.text || 'Note').length * 6.6 + 18; return x >= ax - 6 && x <= ax + wt + 6 && Math.abs(y - ay) <= 18; }
      case 'trend':
      case 'arrow': return segDist(x, y, ax, ay, bx, by) <= T;
      case 'ray': { const r = reach(ax, ay, bx, by, false); return segDist(x, y, r[0], r[1], r[2], r[3]) <= T; }
      case 'ext': { const r = reach(ax, ay, bx, by, true); return segDist(x, y, r[0], r[1], r[2], r[3]) <= T; }
      case 'long':
      case 'short':
      case 'rr': {
        const gm = posGeom(s);
        const top = Math.min(gm.yE, gm.yT, gm.yS); const bot = Math.max(gm.yE, gm.yT, gm.yS);
        return x >= gm.x1 - T && x <= gm.x2 + T && y >= top - T && y <= bot + T;
      }
      case 'brush':
      case 'path': {
        for (let k = 1; k < pts.length; k++) {
          if (segDist(x, y, xAt(pts[k - 1].i), yAt(pts[k - 1].p), xAt(pts[k].i), yAt(pts[k].p)) <= T) return true;
        }
        return false;
      }
      default: {
        let x1 = Infinity; let x2 = -Infinity; let y1 = Infinity; let y2 = -Infinity;
        pts.forEach((q) => { const px = xAt(q.i); const py = yAt(q.p); x1 = Math.min(x1, px); x2 = Math.max(x2, px); y1 = Math.min(y1, py); y2 = Math.max(y2, py); });
        return x >= x1 - T && x <= x2 + T && y >= y1 - T && y <= y2 + T;
      }
    }
  };

  /* ---------- pan, zoom and editing drawings ---------- */
  const setV = (next) => {
    const vis = clamp(next.vis, MIN_VIS, MAX_VIS);
    const nv = {
      vis,
      off: clamp(next.off, -vis * 0.5, n - vis * 0.5), // a little empty space is allowed on either side
      vp: clamp(next.vp, -2, 2),
      vz: clamp(next.vz, 0.2, 8),
    };
    viewRef.current = nv;
    setView(nv);
  };
  const cur = () => { const v = viewRef.current; return { ...v, vis: v.vis == null ? n : v.vis }; };

  // Zoom the time axis by `ratio`, keeping the candle under x = fx where it is.
  const zoomTime = (ratio, fx) => {
    const v = cur();
    const st = plotW / v.vis;
    const idxF = n - v.off - v.vis + fx / st;
    const vis2 = clamp(v.vis / ratio, MIN_VIS, MAX_VIS);
    const first2 = idxF - fx / (plotW / vis2);
    setV({ ...v, vis: vis2, off: n - (first2 + vis2) });
  };

  const onPanGrant = (e) => {
    const ne = e.nativeEvent;
    const t = ne.touches && ne.touches[0] ? ne.touches[0] : ne;
    const single = !ne.touches || ne.touches.length < 2;
    const inPlot = ne.locationX <= plotW && ne.locationY < axisY;

    // Touching a stop loss, take profit or alert line. On the grip pill at the right end it moves at once;
    // on the line itself it moves after a very short hold.
    if (!hideDrawings && (onPosition || onAlertLine || onOpenPositionEdit) && inPlot && single) {
      const cands = [];
      if (onOpenPositionEdit && P.positions) {
        openPositions.forEach((q) => {
          if (Number.isFinite(q.stop)) cands.push({ kind: 'opstop', id: q.id, price: q.stop });
          if (Number.isFinite(q.target)) cands.push({ kind: 'optarget', id: q.id, price: q.target });
        });
      }
      if (position && onPosition) {
        cands.push({ kind: 'stop', price: position.stop });
        cands.push({ kind: 'target', price: position.target });
        // A pending order (limit, stop, stop limit) also has its entry, and a stop limit its trigger, to drag.
        if (position.pending) cands.push({ kind: 'entry', price: position.entry });
        if (position.pending && position.trigger != null) cands.push({ kind: 'trigger', price: position.trigger });
      }
      if (alertLine && onAlertLine) cands.push({ kind: 'alert', price: alertLine.price });
      let best = null; let bestD = Infinity;
      cands.forEach((cd) => {
        const d = Math.abs(ne.locationY - yAt(cd.price));
        if (d < bestD) { bestD = d; best = cd; }
      });
      if (best && bestD <= GRAB) {
        const gripLeft = best.kind === 'entry' || best.kind === 'trigger' ? boxRight - GRIP_W - 66 : boxRight - GRIP_W;
        const onGrip = ne.locationX >= gripLeft && ne.locationX <= (best.kind === 'entry' || best.kind === 'trigger' ? boxRight - 6 : 1e9);
        const G0 = { mode: 'hold', which: best.kind, armed: onGrip, id: best.id, px: t.pageX, py: t.pageY, d: null, p0: best.price, range: hi - lo, ph, timer: null };
        if (onGrip) setActive(best.kind);
        else G0.timer = setTimeout(() => { if (g.current === G0) { G0.armed = true; setActive(best.kind); } }, HOLD_MS);
        g.current = G0;
        return;
      }
    }

    // Drawings: grab a handle of the selected one, move the selected one, or tap one to select it.
    if (editable && !hideDrawings && onShapeEdit && inPlot && single) {
      const lx = ne.locationX; const ly = ne.locationY;
      const sel = shown.find((s) => s.id === selectedShape);
      if (sel) {
        let best = null; let bd = Infinity;
        anchorsOf(sel).forEach((h) => { const d = Math.hypot(h.x - lx, h.y - ly); if (d < bd) { bd = d; best = h; } });
        if (best && bd <= HANDLE_GRAB) {
          g.current = { mode: 'handle', handle: best, orig: sel, px0: t.pageX, py0: t.pageY, moved: 0 };
          return;
        }
        if (hitShape(sel, lx, ly)) {
          g.current = { mode: 'move', orig: sel, px0: t.pageX, py0: t.pageY, range: hi - lo, ph, step, moved: 0 };
          return;
        }
      }
      const hit = [...shown].reverse().find((s) => hitShape(s, lx, ly));
      g.current = { mode: 'pan', px: t.pageX, py: t.pageY, d: null, moved: 0, tapId: hit ? hit.id : null };
      return;
    }

    g.current = {
      mode: ne.locationX > plotW ? 'price' : ne.locationY > axisY ? 'time' : 'pan',
      px: t.pageX, py: t.pageY, d: null, moved: 0, tapId: null,
    };
  };
  const onPanMove = (e) => {
    const G = g.current; const t = e.nativeEvent.touches;
    if (!G || !t || !t.length || !plotW) return;

    if (G.mode === 'hold') {
      if (t.length >= 2) { clearTimeout(G.timer); G.mode = 'pan'; G.d = null; G.moved = 99; setActive(null); return; }
      if (!G.armed) {
        // Moved before the hold finished: this is a normal pan, not a line drag.
        if (Math.hypot(t[0].pageX - G.px, t[0].pageY - G.py) > 10) { clearTimeout(G.timer); G.mode = 'pan'; G.px = t[0].pageX; G.py = t[0].pageY; G.moved = 99; }
        return;
      }
      const raw = G.p0 - ((t[0].pageY - G.py) / G.ph) * G.range;
      if (G.which === 'alert') {
        const tickA = Math.pow(10, -decimals);
        onAlertLine && onAlertLine({ price: Number(Math.max(tickA, raw).toFixed(decimals)) });
        return;
      }
      if (G.which === 'opstop' || G.which === 'optarget') {
        const q = openPositions.find((x) => x.id === G.id);
        if (!q) return;
        const tk = Math.pow(10, -decimals);
        const lg = q.dir === 'Long';
        const isSl = G.which === 'opstop';
        // The stop loss stays on the losing side of the entry, the take profit on the winning side.
        const vv = (isSl ? lg : !lg) ? Math.min(raw, q.entry - tk) : Math.max(raw, q.entry + tk);
        setOpDrag({ id: G.id, which: isSl ? 'stop' : 'target', price: Number(vv.toFixed(decimals)) });
        G.last = { id: G.id, [isSl ? 'stop' : 'target']: Number(vv.toFixed(decimals)) };
        return;
      }
      const tick = Math.pow(10, -decimals);
      const long = position.dir === 'Long';
      let v = raw;
      if (G.which === 'entry') {
        // Between the stop loss and the take profit (and, for a stop limit, on the right side of its trigger).
        const lo2 = long ? position.stop + tick : position.target + tick;
        const hi2 = long ? position.target - tick : position.stop - tick;
        v = Math.max(lo2, Math.min(hi2, raw));
        if (position.trigger != null) v = long ? Math.min(v, position.trigger - tick) : Math.max(v, position.trigger + tick);
      } else if (G.which === 'trigger') {
        v = long ? Math.max(raw, position.entry + tick) : Math.min(raw, position.entry - tick);
      } else if (G.which === 'stop') v = long ? Math.min(raw, position.entry - tick) : Math.max(raw, position.entry + tick);
      else v = long ? Math.max(raw, position.entry + tick) : Math.min(raw, position.entry - tick);
      onPosition && onPosition({ [G.which]: Number(v.toFixed(decimals)) });
      return;
    }

    // Reshaping or moving a drawing. The change is shown at once and saved when the finger lifts.
    if (G.mode === 'handle' || G.mode === 'move') {
      if (t.length >= 2) return;
      const dx = t[0].pageX - G.px0; const dy = t[0].pageY - G.py0;
      let patch;
      if (G.mode === 'move') {
        const di = dx / (G.step || 1); const dp = -(dy / G.ph) * G.range;
        patch = {
          pts: G.orig.pts.map((q) => ({ ...q, i: q.i + di, p: q.p + dp })),
          ...(G.orig.stop != null ? { stop: G.orig.stop + dp } : null),
        };
      } else {
        const x = clampX(G.handle.x + dx); const y = clampY(G.handle.y + dy);
        const pt = G.handle.raw || !magnet ? rawPt(x, y) : toPt(x, y);
        patch = G.handle.set(pt, G.orig.pts, G.orig);
      }
      G.patch = patch;
      setOvr({ id: G.orig.id, patch });
      return;
    }

    if (t.length >= 2) {
      // Two fingers: pinch to zoom the time axis.
      const d = Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);
      if (G.d && d > 0) zoomTime(d / G.d, clamp((t[0].locationX + t[1].locationX) / 2, 0, plotW));
      G.d = d;
      G.moved = 99;
      return;
    }
    if (G.d) { G.d = null; G.px = t[0].pageX; G.py = t[0].pageY; return; } // one finger lifted after a pinch
    const dx = t[0].pageX - G.px; const dy = t[0].pageY - G.py;
    G.px = t[0].pageX; G.py = t[0].pageY;
    G.moved = (G.moved || 0) + Math.hypot(dx, dy);
    const v = cur();
    if (G.mode === 'price') setV({ ...v, vz: v.vz * Math.exp(-dy / 200) });
    else if (G.mode === 'time') zoomTime(Math.exp(-dx / 200), plotW);
    // Free movement off: only left and right, and the price scale stays fitted to what is on screen.
    else setV({ ...v, off: v.off + dx / (plotW / v.vis), vp: P.free ? v.vp + (dy * v.vz) / ph : 0 });
  };
  const finish = (commit) => {
    const G = g.current;
    if (G && G.timer) clearTimeout(G.timer);
    if (G && commit && G.last && onOpenPositionEdit) { const { id, ...patch } = G.last; onOpenPositionEdit(id, patch); }
    setOpDrag(null);
    if (G && commit) {
      if ((G.mode === 'handle' || G.mode === 'move') && G.patch) onShapeEdit && onShapeEdit(G.orig.id, G.patch);
      else if (G.mode === 'pan' && G.moved < 8) onSelectShape && onSelectShape(G.tapId || null);
    }
    g.current = null;
    setOvr(null);
    setActive(null);
  };

  /* ---------- touch handling (every tool except the cursor) ---------- */
  const interactive = tool !== 'cursor';
  const clampX = (x) => Math.max(0, Math.min(plotW, x));
  const clampY = (y) => Math.max(padTop, Math.min(axisY, y));
  const pos = (e) => ({ x: clampX(e.nativeEvent.locationX), y: clampY(e.nativeEvent.locationY) });
  const followsFinger = (t) => TAP_TOOLS.includes(t) || t === 'path';

  const onGrant = (e) => {
    const { x, y } = pos(e);
    if (tool === 'brush') setDraw({ pts: [{ x, y }] });
    else if (DRAG_TOOLS.includes(tool)) setDraw({ pts: [{ x, y }, { x, y }] });
    else {
      if (followsFinger(tool)) setDraw({ pts: [{ x, y }] });
      setCross({ x, y });
    }
  };
  const onMove = (e) => {
    const { x, y } = pos(e);
    if (tool === 'brush') setDraw((d) => (d && d.pts.length < 400 ? { pts: [...d.pts, { x, y }] } : d));
    else if (DRAG_TOOLS.includes(tool)) setDraw((d) => (d ? { pts: [d.pts[0], { x, y }] } : d));
    else {
      if (followsFinger(tool)) setDraw({ pts: [{ x, y }] });
      setCross({ x, y });
    }
  };
  const onRelease = (e) => {
    const { x, y } = pos(e);
    if (tool === 'brush' && draw) {
      if (draw.pts.length > 3 && onShape) onShape({ kind: 'brush', pts: draw.pts.map((q) => rawPt(q.x, q.y)) });
    } else if (tool === 'path') {
      if (n) setMulti((m) => [...m, toPt(x, y)]);
    } else if (POSITION_TOOLS.includes(tool)) {
      onShape && onShape(makePosition(tool, toPt(x, y)));
    } else if (TAP_TOOLS.includes(tool)) {
      onShape && onShape({ kind: tool, pts: [toPt(x, y)] });
    } else if (DRAG_TOOLS.includes(tool) && draw) {
      const p0 = draw.pts[0];
      if (Math.hypot(x - p0.x, y - p0.y) >= 8 && onShape) onShape({ kind: tool, pts: buildPts(tool, toPt(p0.x, p0.y), toPt(x, y)), off: (hi - lo) * 0.12 });
    }
    setDraw(null);
    if (tool !== 'crosshair') setCross(null);
  };
  const onEnd = () => { setDraw(null); setCross(null); };

  // "Tap to finish up": saves the path, or does nothing until it has two points.
  const finishMulti = () => {
    if (multi.length < 2) return;
    onShape && onShape({ kind: 'path', pts: multi });
    setMulti([]);
  };

  const crossK = cross && n ? candles[indexAt(cross.x)] : null;
  const tagTop = last ? Math.max(padTop - 8, Math.min(axisY - 24, yAt(last.c) - 16)) : 0;
  const inPlotY = (y) => y >= padTop && y <= axisY;
  const seriesFrom = Math.max(0, i0 - 1);
  const seriesTo = Math.min(n - 1, i1 + 1);

  /* ---------- position (entry / stop loss / take profit) ---------- */
  const showPos = !!position && !hideDrawings && n > 0;
  const posY = showPos ? { e: yAt(position.entry), s: yAt(position.stop), t: yAt(position.target), r: position.trigger != null ? yAt(position.trigger) : null } : null;
  const posX = showPos ? xAt(n - 1) : 0;
  const posAxis = showPos ? [
    ...(P.sltp ? [{ key: 'tp', y: posY.t, price: position.target, fill: c.green }] : []),
    ...(posY && posY.r != null ? [{ key: 'tr', y: posY.r, price: position.trigger, fill: c.blue }] : []),
    { key: 'en', y: posY.e, price: position.entry, fill: c.white },
    ...(P.sltp ? [{ key: 'sl', y: posY.s, price: position.stop, fill: c.red }] : []),
  ] : [];

  /* ---------- alert line ---------- */
  const showAlert = !!alertLine && !hideDrawings && n > 0;
  const alertY = showAlert ? yAt(alertLine.price) : 0;
  const gripA = active === 'alert';

  /* ---------- extras: ask line, open positions, OHLC readout ---------- */
  const showAsk = P.askLine && ask != null && n > 0;
  const askY = showAsk ? yAt(ask) : 0;
  const myPos = P.positions && !hideDrawings ? openPositions : [];
  const readK = crossK || last;
  const readCol = readK && readK.c >= readK.o ? upC : downC;

  /* ---------- drawn shapes ---------- */
  const tag = (x, y, text, fill, fg) => {
    const wt = text.length * 6.1 + 12;
    return (
      <>
        <Rect x={x - wt / 2} y={y - 9} width={wt} height={18} rx={5} fill={fill} />
        <SvgText x={x} y={y + 4} fill={fg} fontSize={10} fontWeight="800" textAnchor="middle">{text}</SvgText>
      </>
    );
  };

  const renderShape = (s, key, ghost) => {
    const pts = s.pts || [];
    if (!pts.length || !n) return null;
    const a = pts[0]; const b = pts[pts.length - 1];
    const ax = xAt(a.i); const ay = yAt(a.p); const bx = xAt(b.i); const by = yAt(b.p);
    // Style chosen in the drawing's toolbar. Anything not set keeps the defaults.
    const sc = s.color || c.lavender;
    const SW = s.width || 1.75;
    const dashStr = DASH[s.dash];
    const fillC = s.fillColor || sc;
    const fo = s.fillOn === false ? 0 : (s.fillOpacity != null ? s.fillOpacity : 0.14);
    const offP = s.off || (hi - lo) * 0.12;
    const ln = (x1, y1, x2, y2, extra) => <Line x1={x1} y1={y1} x2={x2} y2={y2} stroke={sc} strokeWidth={SW} strokeDasharray={dashStr} {...(extra || {})} />;
    const dot = (x, y) => <Circle cx={x} cy={y} r={3.5} fill={sc} />;
    const rng = () => {
      const k1 = clamp(Math.round(Math.min(a.i, b.i)), 0, n - 1);
      const k2 = clamp(Math.round(Math.max(a.i, b.i)), 0, n - 1);
      return [k1, k2];
    };
    let body = null;

    switch (s.kind) {
      case 'trend':
        body = <>{ln(ax, ay, bx, by)}{dot(ax, ay)}{dot(bx, by)}</>;
        break;
      case 'ray': {
        const r = reach(ax, ay, bx, by, false);
        body = <>{ln(r[0], r[1], r[2], r[3])}{dot(ax, ay)}</>;
        break;
      }
      case 'ext': {
        const r = reach(ax, ay, bx, by, true);
        body = <>{ln(r[0], r[1], r[2], r[3])}{dot(ax, ay)}{dot(bx, by)}</>;
        break;
      }
      case 'hline':
        body = (
          <>
            {ln(0, ay, plotW, ay)}
            <SvgText x={6} y={ay - 4} fill={c.text} fontSize={10} fontWeight="700">{`${s.alert ? 'ALERT · ' : ''}${fmt(a.p)}`}</SvgText>
          </>
        );
        break;
      case 'rect':
        body = <Rect x={Math.min(ax, bx)} y={Math.min(ay, by)} width={Math.max(1, Math.abs(bx - ax))} height={Math.max(1, Math.abs(by - ay))} fill={fillC} fillOpacity={fo} stroke={sc} strokeWidth={SW} strokeDasharray={dashStr} />;
        break;
      case 'triangle': {
        const q = pts.length >= 3 ? pts : [a, b, b];
        body = <Polygon points={q.map((m) => `${xAt(m.i)},${yAt(m.p)}`).join(' ')} fill={fillC} fillOpacity={fo} stroke={sc} strokeWidth={SW} strokeDasharray={dashStr} strokeLinejoin="round" />;
        break;
      }
      case 'hray':
        body = (
          <>
            {ln(ax, ay, plotW, ay)}
            {dot(ax, ay)}
            <SvgText x={ax + 6} y={ay - 4} fill={c.text} fontSize={10} fontWeight="700">{fmt(a.p)}</SvgText>
          </>
        );
        break;
      case 'vline':
        body = <>{ln(ax, padTop, ax, axisY, { strokeDasharray: dashStr || '6 4' })}{dot(ax, ay)}</>;
        break;
      case 'parallel': {
        const y1b = yAt(a.p - offP); const y2b = yAt(b.p - offP);
        body = (
          <>
            <Polygon points={`${ax},${ay} ${bx},${by} ${bx},${y2b} ${ax},${y1b}`} fill={fillC} fillOpacity={fo * 0.8} />
            {ln(ax, ay, bx, by)}
            {ln(ax, y1b, bx, y2b)}
            {ln(ax, (ay + y1b) / 2, bx, (by + y2b) / 2, { strokeDasharray: '4 4', strokeOpacity: 0.7 })}
            {dot(ax, ay)}{dot(bx, by)}
          </>
        );
        break;
      }
      case 'regression': {
        const [k1, k2] = rng();
        if (k2 - k1 < 2) { body = null; break; }
        const m = k2 - k1 + 1;
        let sx = 0; let sy = 0; let sxx = 0; let sxy = 0;
        for (let k = k1; k <= k2; k++) { const xx = k - k1; const yy = candles[k].c; sx += xx; sy += yy; sxx += xx * xx; sxy += xx * yy; }
        const den = m * sxx - sx * sx || 1;
        const slope = (m * sxy - sx * sy) / den;
        const icpt = (sy - slope * sx) / m;
        let ss = 0;
        for (let k = k1; k <= k2; k++) { const rr = candles[k].c - (icpt + slope * (k - k1)); ss += rr * rr; }
        const sd = Math.sqrt(ss / m);
        const pAt = (k, o) => icpt + slope * (k - k1) + o;
        const xa = xAt(k1); const xb = xAt(k2);
        body = (
          <>
            <Polygon points={`${xa},${yAt(pAt(k1, 2 * sd))} ${xb},${yAt(pAt(k2, 2 * sd))} ${xb},${yAt(pAt(k2, -2 * sd))} ${xa},${yAt(pAt(k1, -2 * sd))}`} fill={fillC} fillOpacity={fo * 0.6} />
            {ln(xa, yAt(pAt(k1, 0)), xb, yAt(pAt(k2, 0)))}
            {ln(xa, yAt(pAt(k1, 2 * sd)), xb, yAt(pAt(k2, 2 * sd)), { strokeDasharray: '5 4' })}
            {ln(xa, yAt(pAt(k1, -2 * sd)), xb, yAt(pAt(k2, -2 * sd)), { strokeDasharray: '5 4' })}
          </>
        );
        break;
      }
      case 'ellipse':
        body = <Ellipse cx={(ax + bx) / 2} cy={(ay + by) / 2} rx={Math.max(1, Math.abs(bx - ax) / 2)} ry={Math.max(1, Math.abs(by - ay) / 2)} fill={fillC} fillOpacity={fo * 0.8} stroke={sc} strokeWidth={SW} strokeDasharray={dashStr} />;
        break;
      case 'brush':
        body = <Polyline points={pts.map((q) => `${xAt(q.i)},${yAt(q.p)}`).join(' ')} fill="none" stroke={sc} strokeWidth={Math.max(2.5, SW)} strokeDasharray={dashStr} strokeLinejoin="round" strokeLinecap="round" />;
        break;
      case 'path': {
        if (pts.length < 2) { body = dot(ax, ay); break; }
        const p2 = pts[pts.length - 2];
        const px = xAt(p2.i); const py = yAt(p2.p);
        const ang = Math.atan2(by - py, bx - px);
        const hx1 = bx - 12 * Math.cos(ang - 0.45); const hy1 = by - 12 * Math.sin(ang - 0.45);
        const hx2 = bx - 12 * Math.cos(ang + 0.45); const hy2 = by - 12 * Math.sin(ang + 0.45);
        body = (
          <>
            <Polyline points={pts.map((q) => `${xAt(q.i)},${yAt(q.p)}`).join(' ')} fill="none" stroke={sc} strokeWidth={SW} strokeDasharray={dashStr} strokeLinejoin="round" strokeLinecap="round" />
            <Polygon points={`${bx},${by} ${hx1},${hy1} ${hx2},${hy2}`} fill={sc} />
          </>
        );
        break;
      }
      case 'arrow': {
        const ang = Math.atan2(by - ay, bx - ax);
        const hx1 = bx - 11 * Math.cos(ang - 0.45); const hy1 = by - 11 * Math.sin(ang - 0.45);
        const hx2 = bx - 11 * Math.cos(ang + 0.45); const hy2 = by - 11 * Math.sin(ang + 0.45);
        body = <>{ln(ax, ay, bx, by)}<Polygon points={`${bx},${by} ${hx1},${hy1} ${hx2},${hy2}`} fill={sc} /></>;
        break;
      }
      case 'text': {
        const t = String(s.text || 'Note');
        if (s.analysis) {
          // Analysis labels are small tags: centred on their candle, or ending at the point when align is 'right'.
          const w = t.length * 5.6 + 12;
          const x0 = s.align === 'right' ? ax - w : ax - w / 2;
          body = (
            <>
              <Rect x={x0} y={ay - 9} width={w} height={18} rx={5} fill={c.bg} fillOpacity={0.85} stroke={sc} strokeWidth={1} />
              <SvgText x={x0 + 6} y={ay + 3.5} fill={sc} fontSize={10} fontWeight="700">{t}</SvgText>
            </>
          );
          break;
        }
        const wt = t.length * 6.6 + 18;
        body = (
          <>
            <Rect x={ax} y={ay - 12} width={wt} height={24} rx={7} fill={c.elevated2} stroke={sc} strokeWidth={1} />
            <SvgText x={ax + 9} y={ay + 4} fill={c.text} fontSize={12} fontWeight="700">{t}</SvgText>
          </>
        );
        break;
      }
      case 'fibr':
      case 'fibe': {
        const lv = s.kind === 'fibr' ? FIB_R : FIB_E;
        const x1 = Math.min(ax, bx);
        body = (
          <>
            {ln(ax, ay, bx, by, { strokeDasharray: '4 4', strokeOpacity: 0.7 })}
            {lv.map((r) => {
              const p = s.kind === 'fibr' ? b.p + (a.p - b.p) * r : a.p + (b.p - a.p) * r;
              const y = yAt(p);
              return (
                <G key={r}>
                  <Line x1={x1} x2={plotW} y1={y} y2={y} stroke={sc} strokeOpacity={r === 0 || r === 1 ? 0.95 : 0.55} strokeWidth={1} />
                  <SvgText x={x1 + 4} y={y - 3} fill={c.text} fontSize={9} fontFamily={mono}>{`${r} (${fmt(p)})`}</SvgText>
                </G>
              );
            })}
          </>
        );
        break;
      }
      case 'fibc':
        body = (
          <>
            {FIB_C.map((r) => {
              const r2 = reach(ax, yAt(a.p + offP * r), bx, yAt(b.p + offP * r), false);
              return (
                <G key={r}>
                  <Line x1={r2[0]} y1={r2[1]} x2={r2[2]} y2={r2[3]} stroke={sc} strokeWidth={r === 0 ? SW : 1.25} strokeOpacity={r === 0 ? 1 : 0.65} />
                  <SvgText x={Math.min(Math.max(r2[2], 30), plotW) - 4} y={r2[3] - 3} fill={c.text} fontSize={9} fontFamily={mono} textAnchor="end">{String(r)}</SvgText>
                </G>
              );
            })}
          </>
        );
        break;
      case 'pitch': {
        const yU = yAt(b.p + offP); const yL = yAt(b.p - offP);
        const dxp = (bx - ax) || 1; const dyp = by - ay;
        const med = reach(ax, ay, bx, by, false);
        const upr = reach(bx, yU, bx + dxp, yU + dyp, false);
        const lwr = reach(bx, yL, bx + dxp, yL + dyp, false);
        body = (
          <>
            {ln(med[0], med[1], med[2], med[3])}
            {ln(upr[0], upr[1], upr[2], upr[3], { strokeDasharray: '5 4' })}
            {ln(lwr[0], lwr[1], lwr[2], lwr[3], { strokeDasharray: '5 4' })}
            {ln(ax, ay, bx, yU, { strokeOpacity: 0.4, strokeWidth: 1 })}
            {ln(ax, ay, bx, yL, { strokeOpacity: 0.4, strokeWidth: 1 })}
            {dot(ax, ay)}
          </>
        );
        break;
      }
      case 'long':
      case 'short':
      case 'rr': {
        const gm = posGeom(s);
        const { isLong, x1, x2, yE, yT, yS, tp, stopP } = gm;
        const reward = Math.abs(tp - a.p); const risk = Math.abs(a.p - stopP);
        const rr = risk > 0 ? reward / risk : 0;
        const pctT = a.p ? (reward / a.p) * 100 : 0; const pctS = a.p ? (risk / a.p) * 100 : 0;
        const tCol = s.targetColor || c.green; const sCol = s.stopColor || c.red;
        const zo = s.fillOn === false ? 0 : (s.fillOpacity != null ? s.fillOpacity : 0.2);
        body = (
          <>
            <Rect x={x1} y={Math.min(yE, yT)} width={x2 - x1} height={Math.max(1, Math.abs(yT - yE))} fill={tCol} fillOpacity={zo} />
            <Rect x={x1} y={Math.min(yE, yS)} width={x2 - x1} height={Math.max(1, Math.abs(yS - yE))} fill={sCol} fillOpacity={zo} />
            <Line x1={x1} x2={x2} y1={yE} y2={yE} stroke={s.color || c.text} strokeWidth={s.width || 1.5} strokeDasharray={dashStr} />
            <SvgText x={x1 + 6} y={yT + (isLong ? 13 : -4)} fill={tCol} fontSize={10} fontWeight="800">{`Target ${fmt(tp)} · ${pctT.toFixed(2)}%`}</SvgText>
            <SvgText x={x1 + 6} y={yS + (isLong ? -4 : 13)} fill={sCol} fontSize={10} fontWeight="800">{`Stop ${fmt(stopP)} · ${pctS.toFixed(2)}%`}</SvgText>
            <SvgText x={x1 + 6} y={yE + (isLong ? -4 : 13)} fill={c.text} fontSize={10} fontWeight="700">{`${isLong ? 'Buy' : 'Sell'} ${fmt(a.p)}`}</SvgText>
            {tag((x1 + x2) / 2, yE, `R:R ${rr.toFixed(2)}`, c.elevated2, c.text)}
          </>
        );
        break;
      }
      case 'pmeasure': {
        const diff = b.p - a.p; const pct = a.p ? (diff / a.p) * 100 : 0;
        const col = diff >= 0 ? c.green : c.red;
        const mx = (ax + bx) / 2;
        body = (
          <>
            <Rect x={Math.min(ax, bx)} y={Math.min(ay, by)} width={Math.max(1, Math.abs(bx - ax))} height={Math.max(1, Math.abs(by - ay))} fill={col} fillOpacity={0.12} stroke={col} strokeDasharray="4 3" strokeWidth={1} />
            <Line x1={mx} y1={ay} x2={mx} y2={by} stroke={col} strokeWidth={1.5} />
            {tag(mx, (ay + by) / 2, `${diff >= 0 ? '+' : '−'}${fmt(Math.abs(diff))} (${pct.toFixed(2)}%)`, col, c.black)}
          </>
        );
        break;
      }
      case 'tmeasure': {
        const bars = Math.round(Math.abs(b.i - a.i));
        const x1 = Math.min(ax, bx); const x2 = Math.max(ax, bx);
        body = (
          <>
            <Rect x={x1} y={padTop} width={Math.max(1, x2 - x1)} height={axisY - padTop} fill={fillC} fillOpacity={fo} />
            <Line x1={x1} x2={x1} y1={padTop} y2={axisY} stroke={sc} strokeWidth={1} />
            <Line x1={x2} x2={x2} y1={padTop} y2={axisY} stroke={sc} strokeWidth={1} />
            {tag((x1 + x2) / 2, (padTop + axisY) / 2, `${bars} bars · ${durText(bars * tfMin)}`, sc, c.black)}
          </>
        );
        break;
      }
      case 'avwap': {
        const k0 = clamp(Math.round(a.i), 0, n - 1);
        let sw = 0; let sv = 0; const xy = [];
        for (let k = k0; k < n; k++) {
          const q = candles[k]; const wq = (q.h - q.l) || 1e-9;
          sw += wq; sv += wq * ((q.h + q.l + q.c) / 3);
          xy.push([xAt(k), yAt(sv / sw)]);
        }
        const vc = s.color || ASK_COLOR;
        body = xy.length ? (
          <>
            <Polyline points={xy.map((q) => `${q[0]},${q[1]}`).join(' ')} fill="none" stroke={vc} strokeWidth={Math.max(2, SW)} strokeDasharray={dashStr} strokeLinejoin="round" />
            <Circle cx={xy[0][0]} cy={xy[0][1]} r={4} fill={vc} />
            <SvgText x={xy[0][0] + 8} y={xy[0][1] - 6} fill={vc} fontSize={10} fontWeight="800">AVWAP</SvgText>
          </>
        ) : null;
        break;
      }
      case 'vprofile': {
        const [k1, k2] = rng();
        if (k2 < k1) { body = null; break; }
        let l2 = Infinity; let h2 = -Infinity;
        for (let k = k1; k <= k2; k++) { l2 = Math.min(l2, candles[k].l); h2 = Math.max(h2, candles[k].h); }
        const BINS = 24; const bh = (h2 - l2) / BINS || 1;
        const hist = Array(BINS).fill(0);
        for (let k = k1; k <= k2; k++) {
          const b0 = clamp(Math.floor((candles[k].l - l2) / bh), 0, BINS - 1);
          const b1 = clamp(Math.floor((candles[k].h - l2) / bh), 0, BINS - 1);
          for (let q = b0; q <= b1; q++) hist[q] += 1;
        }
        const mxh = Math.max(...hist) || 1;
        const poc = hist.indexOf(mxh);
        const xa = xAt(k1); const span = Math.max(40, (xAt(k2) - xa) * 0.9);
        body = (
          <>
            <Line x1={xa} x2={xa} y1={yAt(h2)} y2={yAt(l2)} stroke={sc} strokeWidth={1} />
            {hist.map((v, q) => {
              const yTop = yAt(l2 + (q + 1) * bh); const yBot = yAt(l2 + q * bh);
              return <Rect key={q} x={xa} y={yTop} width={(v / mxh) * span} height={Math.max(1, yBot - yTop - 1)} fill={fillC} fillOpacity={q === poc ? 0.55 : 0.25} />;
            })}
            <SvgText x={xa + 4} y={yAt(h2) - 4} fill={c.text} fontSize={9} fontWeight="700">VP</SvgText>
          </>
        );
        break;
      }
      case 'elliott': {
        const wp = WAVES.map(([tx, ty]) => ({ x: xAt(a.i + (b.i - a.i) * tx), y: yAt(a.p + (b.p - a.p) * ty) }));
        body = (
          <>
            <Polyline points={wp.map((q) => `${q.x},${q.y}`).join(' ')} fill="none" stroke={sc} strokeWidth={Math.max(2, SW)} strokeDasharray={dashStr} strokeLinejoin="round" />
            {wp.map((q, k) => (
              <G key={k}>
                <Circle cx={q.x} cy={q.y} r={9} fill={c.bg} stroke={sc} strokeWidth={1.5} />
                <SvgText x={q.x} y={q.y + 3.5} fill={c.text} fontSize={10} fontWeight="800" textAnchor="middle">{String(k)}</SvgText>
              </G>
            ))}
          </>
        );
        break;
      }
      default:
        body = null;
    }

    // Text added with the T button of the drawing's toolbar (the Text tool keeps its own box).
    const noteEl = s.note && s.kind !== 'text' && body ? (
      <SvgText x={Math.min(ax, bx) + 6} y={Math.min(ay, by) - 8} fill={c.text} fontSize={12} fontWeight="700">{s.note}</SvgText>
    ) : null;
    return <G key={key} opacity={ghost ? 0.7 : 1}>{body}{noteEl}</G>;
  };

  // The drawing that follows the finger (or the points tapped so far for a path).
  let preview = null;
  if (n) {
    const lastTouch = draw ? draw.pts[draw.pts.length - 1] : null;
    if (tool === 'path') {
      const ps = [...multi];
      if (lastTouch) ps.push(rawPt(lastTouch.x, lastTouch.y));
      if (ps.length) preview = { kind: 'path', pts: ps };
    } else if (draw) {
      if (tool === 'brush') preview = { kind: 'brush', pts: draw.pts.map((q) => rawPt(q.x, q.y)) };
      else if (POSITION_TOOLS.includes(tool)) preview = makePosition(tool, rawPt(lastTouch.x, lastTouch.y));
      else if (TAP_TOOLS.includes(tool)) preview = { kind: tool, pts: [rawPt(lastTouch.x, lastTouch.y)], text: tool === 'text' ? 'Note' : undefined };
      else preview = { kind: tool, pts: buildPts(tool, rawPt(draw.pts[0].x, draw.pts[0].y), rawPt(lastTouch.x, lastTouch.y)), off: (hi - lo) * 0.12 };
    }
  }

  return (
    <View style={{ height, width: '100%' }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 && n > 0 ? (
        <>
          <Svg width={w} height={height}>
            <Defs>
              <LinearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={upC} stopOpacity="0.28" />
                <Stop offset="1" stopColor={upC} stopOpacity="0" />
              </LinearGradient>
              <ClipPath id={cid}>
                <Rect x={0} y={0} width={boxRight} height={axisY} />
              </ClipPath>
            </Defs>

            {/* grid and price axis */}
            {ticks.map((v, i) => (
              inPlotY(yAt(v)) ? (
                <React.Fragment key={i}>
                  {P.grid ? <Line x1={0} x2={boxRight} y1={yAt(v)} y2={yAt(v)} stroke={c.border} strokeDasharray="2 5" /> : null}
                  <SvgText x={plotW + 6} y={yAt(v) + 4} fill={c.muted} fontSize={10} fontFamily={mono}>{fmt(v)}</SvgText>
                </React.Fragment>
              ) : null
            ))}

            {/* time axis: tick marks hang below the box, labels sit under it, outside the border */}
            {timeTicks.map((i) => (
              <React.Fragment key={`t${i}`}>
                {P.grid ? <Line x1={xAt(i)} x2={xAt(i)} y1={padTop} y2={axisY} stroke={c.border} strokeOpacity={0.45} strokeDasharray="2 6" /> : null}
                <Line x1={xAt(i)} x2={xAt(i)} y1={axisY} y2={axisY + 4} stroke={c.borderStrong} />
                <SvgText x={xAt(i)} y={axisY + 18} fill={c.muted} fontSize={10} fontFamily={mono} textAnchor="middle">{timeLabel(i)}</SvgText>
              </React.Fragment>
            ))}

            {/* everything inside the plot is clipped so it never spills onto the axes */}
            <G clipPath={`url(#${cid})`}>
              {/* period separators: a line where the day changes (or the month, on daily and weekly charts) */}
              {P.separators && n && step ? Array.from({ length: Math.max(0, i1 - i0 + 1) }, (_, j) => {
                const i = i0 + j;
                if (i <= 0) return null;
                const t = new Date(base - (n - 1 - i) * Mms);
                const p = new Date(base - (n - i) * Mms);
                const hit = tfMin >= 1440 ? t.getMonth() !== p.getMonth() : t.getDate() !== p.getDate();
                return hit ? <Line key={`sep${i}`} x1={xAt(i) - step / 2} x2={xAt(i) - step / 2} y1={padTop} y2={axisY} stroke={c.borderStrong} strokeWidth={1} strokeDasharray="4 4" /> : null;
              }) : null}

              {/* zones */}
              {!hideDrawings ? zones.map((z) => (
                <React.Fragment key={z.id}>
                  <Rect x={0} y={yAt(z.high)} width={plotW} height={Math.max(2, yAt(z.low) - yAt(z.high))} fill={c.lime} fillOpacity={0.14} stroke={c.lime} strokeOpacity={0.6} strokeWidth={1} />
                  <SvgText x={6} y={yAt(z.high) + 12} fill={c.text} fontSize={10} fontWeight="700">{z.label || 'ZONE'}</SvgText>
                </React.Fragment>
              )) : null}

              {/* series */}
              {type === 'line' || type === 'area' ? (
                <>
                  {type === 'area' ? (
                    <Polygon
                      points={`${xAt(0)},${axisY} ${candles.map((k, i) => `${xAt(i)},${yAt(k.c)}`).join(' ')} ${xAt(n - 1)},${axisY}`}
                      fill={`url(#${gid})`}
                    />
                  ) : null}
                  <Polyline points={candles.map((k, i) => `${xAt(i)},${yAt(k.c)}`).join(' ')} fill="none" stroke={upC} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                </>
              ) : candles.slice(seriesFrom, seriesTo + 1).map((k, j) => {
                const i = seriesFrom + j;
                const col = k.c >= k.o ? upC : downC;
                const x = xAt(i);
                if (type === 'bars') {
                  return (
                    <React.Fragment key={i}>
                      <Line x1={x} x2={x} y1={yAt(k.h)} y2={yAt(k.l)} stroke={col} strokeWidth={1.5} />
                      <Line x1={x - bodyW / 2} x2={x} y1={yAt(k.o)} y2={yAt(k.o)} stroke={col} strokeWidth={1.5} />
                      <Line x1={x} x2={x + bodyW / 2} y1={yAt(k.c)} y2={yAt(k.c)} stroke={col} strokeWidth={1.5} />
                    </React.Fragment>
                  );
                }
                const top = yAt(Math.max(k.o, k.c)); const bot = yAt(Math.min(k.o, k.c));
                return (
                  <React.Fragment key={i}>
                    <Line x1={x} x2={x} y1={yAt(k.h)} y2={yAt(k.l)} stroke={col} strokeWidth={1} />
                    <Rect x={x - bodyW / 2} y={top} width={bodyW} height={Math.max(1.5, bot - top)} fill={col} />
                  </React.Fragment>
                );
              })}

              {/* last price line (the price tag itself is drawn below, with the countdown) */}
              {last && P.lastLine ? (
                <Line x1={0} x2={plotW} y1={yAt(last.c)} y2={yAt(last.c)} stroke={up ? upC : downC} strokeWidth={1} strokeDasharray="3 3" strokeOpacity={0.7} />
              ) : null}

              {/* ask price line */}
              {showAsk ? (
                <Line x1={0} x2={plotW} y1={askY} y2={askY} stroke={ASK_COLOR} strokeWidth={1} strokeDasharray="5 3" strokeOpacity={0.9} />
              ) : null}

              {/* open positions on this market: a box that starts at the candle where the trade was taken and runs right,
                  so it moves with the chart. Green when in profit, red when against you; it stops at the candle that hit
                  the stop loss or take profit. */}
              {myPos.map((p0) => {
                const p = opDrag && opDrag.id === p0.id ? { ...p0, [opDrag.which]: opDrag.price } : p0;
                const g = opGeom(p);
                if (!g || g.xR < 0 || g.xL > plotW) return null;
                const y = yAt(p.entry);
                const col = p.dir === 'Long' ? upC : downC;
                const hasBoth = Number.isFinite(p.stop) && Number.isFinite(p.target);
                const yS = Number.isFinite(p.stop) ? yAt(p.stop) : y;
                const yT = Number.isFinite(p.target) ? yAt(p.target) : y;
                const hitSl = g.hit && g.hit.kind === 'sl'; const hitTp = g.hit && g.hit.kind === 'tp';
                const win = hitTp || (!hitSl && g.inProfit);
                const gOp = hitTp ? 0.42 : win ? 0.3 : 0.07;
                const rOp = hitSl ? 0.42 : !win ? 0.3 : 0.07;
                const x1 = Math.max(0, g.xL); const x2 = Math.min(plotW, g.xR); const w = Math.max(1, x2 - x1);
                const dragSl = opDrag && opDrag.id === p.id && opDrag.which === 'stop';
                const dragTp = opDrag && opDrag.id === p.id && opDrag.which === 'target';
                return (
                  <React.Fragment key={`op${p.id}`}>
                    {hasBoth ? (
                      <>
                        <Rect x={x1} y={Math.min(y, yT)} width={w} height={Math.max(1, Math.abs(yT - y))} fill={c.green} fillOpacity={gOp} />
                        <Rect x={x1} y={Math.min(y, yS)} width={w} height={Math.max(1, Math.abs(yS - y))} fill={c.red} fillOpacity={rOp} />
                      </>
                    ) : null}
                    <Line x1={x1} x2={x2} y1={y} y2={y} stroke={col} strokeWidth={1.5} strokeDasharray="8 4" strokeOpacity={0.95} />
                    {Number.isFinite(p.stop) ? (
                      <>
                        <Line x1={x1} x2={x2} y1={yS} y2={yS} stroke={c.red} strokeWidth={dragSl ? 3 : hitSl ? 2.5 : 1.5} strokeDasharray={hitSl ? undefined : '3 4'} strokeOpacity={0.95} />
                        <SvgText x={x2 - 6} y={yS + (yS > y ? -4 : 12)} fill={c.red} fontSize={10} fontWeight="800" textAnchor="end">{`${hitSl ? 'Stop loss hit' : 'SL'} ${fmt(p.stop)}${amtText(p, p.stop)}`}</SvgText>
                      </>
                    ) : null}
                    {Number.isFinite(p.target) ? (
                      <>
                        <Line x1={x1} x2={x2} y1={yT} y2={yT} stroke={c.green} strokeWidth={dragTp ? 3 : hitTp ? 2.5 : 1.5} strokeDasharray={hitTp ? undefined : '3 4'} strokeOpacity={0.95} />
                        <SvgText x={x2 - 6} y={yT + (yT > y ? -4 : 12)} fill={c.green} fontSize={10} fontWeight="800" textAnchor="end">{`${hitTp ? 'Take profit hit' : 'TP'} ${fmt(p.target)}${amtText(p, p.target)}`}</SvgText>
                      </>
                    ) : null}
                    {g.hit ? <Line x1={x2} x2={x2} y1={y} y2={g.hit.kind === 'sl' ? yS : yT} stroke={c.white} strokeWidth={2} strokeOpacity={0.9} /> : null}
                    {onPositionPress ? null : <SvgText x={x1 + 6} y={y - 4} fill={col} fontSize={10} fontWeight="800">{`${p.dir === 'Long' ? 'BUY' : 'SELL'} ${p.size} @ ${fmt(p.entry)}`}</SvgText>}
                  </React.Fragment>
                );
              })}

              {/* levels */}
              {!hideDrawings ? lines.map((l, i) => {
                const y = yAt(l.price);
                return (
                  <React.Fragment key={l.id || i}>
                    <Line x1={0} x2={plotW} y1={y} y2={y} stroke={c.text} strokeWidth={l.weight || 1} strokeDasharray={DASH[l.style]} />
                    <SvgText x={6} y={y - 4} fill={c.text} fontSize={10} fontWeight="700">{l.label || 'LEVEL'}</SvgText>
                  </React.Fragment>
                );
              }) : null}

              {/* drawn shapes: lines, rectangles, triangles, channels, fibs, positions, measurements, text, path, brush... */}
              {!hideDrawings ? shown.map((sh) => renderShape(sh, sh.id)) : null}
              {preview ? renderShape(preview, 'preview', true) : null}

              {/* position: reward zone, risk zone, entry / stop loss / take profit lines */}
              {showPos ? (() => {
                const x0 = Math.max(0, posX - step / 2);
                const w0 = Math.max(0, plotW - x0);
                const slInside = posY.s > posY.e ? posY.s - 5 : posY.s + 13;
                const tpInside = posY.t > posY.e ? posY.t - 5 : posY.t + 13;
                const gx = boxRight - 66;
                const gripS = active === 'stop'; const gripT = active === 'target';
                return (
                  <>
                    <Rect x={x0} y={Math.min(posY.e, posY.t)} width={w0} height={Math.max(1, Math.abs(posY.t - posY.e))} fill={c.green} fillOpacity={gripT ? 0.24 : 0.13} />
                    <Rect x={x0} y={Math.min(posY.e, posY.s)} width={w0} height={Math.max(1, Math.abs(posY.s - posY.e))} fill={c.red} fillOpacity={gripS ? 0.26 : 0.14} />
                    <Line x1={x0} x2={plotW} y1={posY.e} y2={posY.e} stroke={c.white} strokeWidth={1.5} />
                    <Line x1={x0} x2={plotW} y1={posY.s} y2={posY.s} stroke={c.red} strokeWidth={gripS ? 3 : 1.75} strokeDasharray="6 4" />
                    <Line x1={x0} x2={plotW} y1={posY.t} y2={posY.t} stroke={c.green} strokeWidth={gripT ? 3 : 1.75} strokeDasharray="6 4" />
                    <SvgText x={x0 + 6} y={posY.e - 4} fill={c.text} fontSize={10} fontWeight="700">{`${position.entryText || (position.dir === 'Long' ? 'BUY' : 'SELL')} ${fmt(position.entry)}`}</SvgText>
                    {posY.r != null ? <Line x1={x0} x2={plotW} y1={posY.r} y2={posY.r} stroke={c.blue} strokeWidth={active === 'trigger' ? 3 : 1.5} strokeDasharray="3 4" /> : null}
                    {posY.r != null ? <SvgText x={x0 + 6} y={posY.r - 4} fill={c.blue} fontSize={10} fontWeight="700">{`TRIGGER ${fmt(position.trigger)}`}</SvgText> : null}
                    {P.sltp ? <SvgText x={x0 + 6} y={slInside} fill={c.red} fontSize={11} fontWeight="800">{position.slText || 'SL'}</SvgText> : null}
                    {P.sltp ? <SvgText x={x0 + 6} y={tpInside} fill={c.green} fontSize={11} fontWeight="800">{position.tpText || 'TP'}</SvgText> : null}
                    {/* grips */}
                    <Rect x={gx} y={posY.s - 10} width={60} height={20} rx={6} fill={c.red} fillOpacity={gripS ? 1 : 0.85} stroke={gripS ? c.white : 'none'} strokeWidth={1.5} />
                    <SvgText x={gx + 30} y={posY.s + 4} fill={c.black} fontSize={10} fontWeight="800" textAnchor="middle">≡ SL</SvgText>
                    <Rect x={gx} y={posY.t - 10} width={60} height={20} rx={6} fill={c.green} fillOpacity={gripT ? 1 : 0.85} stroke={gripT ? c.white : 'none'} strokeWidth={1.5} />
                    <SvgText x={gx + 30} y={posY.t + 4} fill={c.black} fontSize={10} fontWeight="800" textAnchor="middle">≡ TP</SvgText>
                    {position.pending ? (
                      <>
                        <Rect x={gx - 66} y={posY.e - 10} width={60} height={20} rx={6} fill={c.white} fillOpacity={active === 'entry' ? 1 : 0.88} stroke={active === 'entry' ? c.blue : 'none'} strokeWidth={1.5} />
                        <SvgText x={gx - 36} y={posY.e + 4} fill={c.black} fontSize={10} fontWeight="800" textAnchor="middle">≡ ENTRY</SvgText>
                        {posY.r != null ? (
                          <>
                            <Rect x={gx - 66} y={posY.r - 10} width={60} height={20} rx={6} fill={c.blue} fillOpacity={active === 'trigger' ? 1 : 0.88} stroke={active === 'trigger' ? c.white : 'none'} strokeWidth={1.5} />
                            <SvgText x={gx - 36} y={posY.r + 4} fill="#FFFFFF" fontSize={10} fontWeight="800" textAnchor="middle">≡ TRIGGER</SvgText>
                          </>
                        ) : null}
                      </>
                    ) : null}
                  </>
                );
              })() : null}

              {/* alert line: touch the pill and drag */}
              {showAlert ? (
                <>
                  <Line x1={0} x2={plotW} y1={alertY} y2={alertY} stroke={c.blue} strokeWidth={gripA ? 3 : 1.75} strokeDasharray="6 4" />
                  <Rect x={boxRight - 78} y={alertY - 10} width={72} height={20} rx={6} fill={c.blue} fillOpacity={gripA ? 1 : 0.9} stroke={gripA ? c.white : 'none'} strokeWidth={1.5} />
                  <SvgText x={boxRight - 42} y={alertY + 4} fill="#FFFFFF" fontSize={10} fontWeight="800" textAnchor="middle">≡ ALERT</SvgText>
                </>
              ) : null}
            </G>

            {/* rounded-square handles on the selected drawing: drag one to reshape it */}
            {selShape && !hideDrawings ? anchorsOf(selShape).map((h, k) => (
              <Rect
                key={`h${k}`}
                x={clamp(h.x, 0, plotW) - HANDLE / 2}
                y={clamp(h.y, padTop, axisY) - HANDLE / 2}
                width={HANDLE}
                height={HANDLE}
                rx={5}
                fill={c.bg}
                fillOpacity={0.9}
                stroke={c.blue}
                strokeWidth={2.5}
              />
            )) : null}

            {/* entry time marker */}
            {showPos && posX >= 0 && posX <= plotW ? (
              <>
                <Line x1={posX} x2={posX} y1={padTop} y2={axisY} stroke={c.white} strokeOpacity={0.5} strokeDasharray="2 4" />
                <Rect x={clamp(posX - 46, 0, plotW - 92)} y={axisY + 3} width={92} height={18} rx={4} fill={c.white} />
                <SvgText x={clamp(posX - 46, 0, plotW - 92) + 46} y={axisY + 16} fill={c.black} fontSize={10} fontWeight="700" fontFamily={mono} textAnchor="middle">{fullTime(n - 1)}</SvgText>
              </>
            ) : null}

            {/* price labels for levels, kept on the right axis */}
            {!hideDrawings ? lines.map((l, i) => {
              const y = yAt(l.price);
              if (!inPlotY(y)) return null;
              return (
                <React.Fragment key={`lb${l.id || i}`}>
                  <Rect x={plotW + 1} y={y - 9} width={AX - 2} height={18} rx={4} fill={c.elevated2} stroke={c.borderStrong} />
                  <SvgText x={plotW + 6} y={y + 4} fill={c.text} fontSize={10} fontFamily={mono}>{fmt(l.price)}</SvgText>
                </React.Fragment>
              );
            }) : null}

            {/* price labels for horizontal lines you drew */}
            {!hideDrawings ? shown.filter((s) => s.kind === 'hline').map((s) => {
              const y = yAt(s.pts[0].p);
              if (!inPlotY(y)) return null;
              return (
                <React.Fragment key={`hl${s.id}`}>
                  <Rect x={plotW + 1} y={y - 9} width={AX - 2} height={18} rx={4} fill={c.elevated2} stroke={c.borderStrong} />
                  <SvgText x={plotW + 6} y={y + 4} fill={c.text} fontSize={10} fontFamily={mono}>{fmt(s.pts[0].p)}</SvgText>
                </React.Fragment>
              );
            }) : null}

            {/* ask price label on the axis */}
            {showAsk && inPlotY(askY) ? (
              <>
                <Rect x={plotW + 1} y={askY - 9} width={AX - 2} height={18} rx={4} fill={ASK_COLOR} />
                <SvgText x={plotW + 6} y={askY + 4} fill="#000000" fontSize={10} fontWeight="800" fontFamily={mono}>{fmt(ask)}</SvgText>
              </>
            ) : null}

            {/* position price labels on the axis */}
            {posAxis.map((p) => (inPlotY(p.y) ? (
              <React.Fragment key={p.key}>
                <Rect x={plotW + 1} y={p.y - 9} width={AX - 2} height={18} rx={4} fill={p.fill} />
                <SvgText x={plotW + 6} y={p.y + 4} fill={c.black} fontSize={10} fontWeight="800" fontFamily={mono}>{fmt(p.price)}</SvgText>
              </React.Fragment>
            ) : null))}

            {/* alert price label on the axis */}
            {showAlert && inPlotY(alertY) ? (
              <>
                <Rect x={plotW + 1} y={alertY - 9} width={AX - 2} height={18} rx={4} fill={c.blue} />
                <SvgText x={plotW + 6} y={alertY + 4} fill="#FFFFFF" fontSize={10} fontWeight="800" fontFamily={mono}>{fmt(alertLine.price)}</SvgText>
              </>
            ) : null}

            {/* crosshair */}
            {cross ? (
              <>
                <Line x1={0} x2={boxRight} y1={cross.y} y2={cross.y} stroke={c.muted} strokeDasharray="3 3" />
                {tool === 'crosshair' ? <Line x1={cross.x} x2={cross.x} y1={padTop} y2={axisY} stroke={c.muted} strokeDasharray="3 3" /> : null}
                <Rect x={plotW + 1} y={cross.y - 9} width={AX - 2} height={18} rx={4} fill={c.white} />
                <SvgText x={plotW + 6} y={cross.y + 4} fill={c.black} fontSize={10} fontWeight="700" fontFamily={mono}>{fmt(priceAt(cross.y))}</SvgText>
                {tool === 'crosshair' ? (
                  <>
                    <Rect x={Math.max(0, Math.min(plotW - 56, cross.x - 28))} y={axisY + 3} width={56} height={18} rx={4} fill={c.white} />
                    <SvgText x={Math.max(0, Math.min(plotW - 56, cross.x - 28)) + 28} y={axisY + 16} fill={c.black} fontSize={10} fontWeight="700" fontFamily={mono} textAnchor="middle">{timeLabel(rawIdx(cross.x))}</SvgText>
                  </>
                ) : null}
              </>
            ) : null}

            {/* chart box: encloses the candles only. It starts at the left wall, and the time labels sit below it */}
            <Rect x={0.5} y={boxTop + 0.5} width={Math.max(0, plotW - 0.5)} height={Math.max(0, axisY - boxTop - 0.5)} fill="none" stroke={c.borderStrong} strokeWidth={1} />

            {/* price column: shares the chart box's right edge, then closes at the top and runs to the right wall. No bottom line */}
            <Line x1={plotW} x2={w - 0.5} y1={boxTop + 0.5} y2={boxTop + 0.5} stroke={c.borderStrong} strokeWidth={1} />
            <Line x1={w - 0.5} x2={w - 0.5} y1={boxTop + 0.5} y2={axisY} stroke={c.borderStrong} strokeWidth={1} />
          </Svg>

          {/* pan, zoom and edit layer: sits under the markers and is replaced by the drawing layer when a drawing tool is active */}
          {pannable && !interactive ? (
            <View
              style={{ position: 'absolute', left: 0, top: 0, width: w, height }}
              onStartShouldSetResponder={() => true}
              onMoveShouldSetResponder={() => true}
              onResponderTerminationRequest={() => false}
              onResponderGrant={onPanGrant}
              onResponderMove={onPanMove}
              onResponderRelease={() => finish(true)}
              onResponderTerminate={() => finish(false)}
            />
          ) : null}

          {/* current price and candle countdown */}
          {last ? (
            <View pointerEvents="none" style={{ position: 'absolute', left: plotW + 1, top: 0, width: AX - 2, height }}>
              <PriceTag top={tagTop} color={up ? upC : downC} price={fmt(last.c)} tfMin={tfMin} count={P.countdown} />
            </View>
          ) : null}

          {/* OHLC readout at the top left of the chart: the last candle, or the candle under the crosshair */}
          {P.ohlc && pannable && readK ? (
            <View pointerEvents="none" style={{ position: 'absolute', left: 56, top: topInset + 6, flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {[['O', readK.o], ['H', readK.h], ['L', readK.l], ['C', readK.c]].map(([k, v]) => (
                <Text key={k} style={{ color: readCol, fontFamily: mono, fontSize: 11, fontWeight: '700' }}>{k} {fmt(v)}</Text>
              ))}
            </View>
          ) : null}

          {/* data window: a pop-up beside the crosshair with the values on that candle */}
          {P.dataWindow && pannable && cross && crossK ? (
            <View pointerEvents="none" style={{ position: 'absolute', left: clamp(cross.x + 14, 56, Math.max(56, plotW - 150)), top: clamp(cross.y - 74, topInset + 4, Math.max(topInset + 4, height - 130)), width: 142, backgroundColor: c.elevated, borderRadius: 10, borderWidth: 1, borderColor: c.borderStrong, paddingHorizontal: 10, paddingVertical: 8, gap: 2 }}>
              <Text style={{ color: c.muted, fontFamily: mono, fontSize: 10 }}>{fullTime(indexAt(cross.x))}</Text>
              {[['Open', crossK.o], ['High', crossK.h], ['Low', crossK.l], ['Close', crossK.c]].map(([k, v]) => (
                <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={{ color: c.muted, fontSize: 11 }}>{k}</Text>
                  <Text style={{ color: c.text, fontFamily: mono, fontSize: 11 }}>{fmt(v)}</Text>
                </View>
              ))}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: c.muted, fontSize: 11 }}>Change</Text>
                <Text style={{ color: crossK.c >= crossK.o ? upC : downC, fontFamily: mono, fontSize: 11, fontWeight: '700' }}>{crossK.o ? `${crossK.c >= crossK.o ? '+' : '−'}${Math.abs(((crossK.c - crossK.o) / crossK.o) * 100).toFixed(2)}%` : '—'}</Text>
              </View>
            </View>
          ) : null}

          {/* OHLC readout while using the crosshair (hidden when the OHLC or data window settings already show it) */}
          {tool === 'crosshair' && crossK && !P.ohlc && !P.dataWindow ? (
            <View pointerEvents="none" style={{ position: 'absolute', left: 8, bottom: BOTTOM + 8, flexDirection: 'row', gap: 10, backgroundColor: c.elevated, borderRadius: 8, borderWidth: 1, borderColor: c.border, paddingHorizontal: 8, paddingVertical: 4 }}>
              {[['O', crossK.o], ['H', crossK.h], ['L', crossK.l], ['C', crossK.c]].map(([k, v]) => (
                <Text key={k} style={{ color: c.text, fontFamily: mono, fontSize: 11 }}>{k} {fmt(v)}</Text>
              ))}
            </View>
          ) : null}

          {/* event markers */}
          {markers.map((m) => {
            const k = candles.findIndex((x) => x.i === m.i);
            const idx = k >= 0 ? k : m.i;
            if (idx < 0 || idx >= n) return null;
            const x = xAt(idx);
            if (x < 10 || x > plotW - 10) return null;
            const y = Math.max(padTop, yAt(candles[idx].h) - 20);
            if (y > axisY - 10) return null;
            const on = selectedMarker === m.id;
            return (
              <Pressable key={m.id} onPress={() => onMarker && onMarker(on ? null : m)} hitSlop={8} accessibilityLabel={m.title}
                style={{ position: 'absolute', left: x - 10, top: y - 10, width: 20, height: 20, borderRadius: 10, backgroundColor: on ? c.white : c.bg, borderWidth: 1.5, borderColor: c.text, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: on ? c.black : c.text, fontSize: 10, fontWeight: '800' }}>{m.letter}</Text>
              </Pressable>
            );
          })}

          {/* tag on each open position's entry line: tap it to close the trade or move its stop loss and take profit */}
          {onPositionPress && !interactive ? myPos.map((p) => {
            const y = yAt(p.entry);
            if (!inPlotY(y)) return null;
            const col = p.dir === 'Long' ? upC : downC;
            const pnl = Number(p.pnl);
            return (
              <Pressable
                key={`optag${p.id}`}
                onPress={() => onPositionPress(p)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`${p.dir === 'Long' ? 'Buy' : 'Sell'} ${p.size} at ${fmt(p.entry)}. Tap to close or edit`}
                style={({ pressed }) => [{ position: 'absolute', left: Math.max(6, Math.min(plotW - 120, ((opGeom(p) || {}).xL || 50) + 6)), top: y - 13, height: 26, paddingLeft: 10, paddingRight: 6, borderRadius: 13, backgroundColor: col, flexDirection: 'row', alignItems: 'center', gap: 6 }, pressed && { opacity: 0.75 }]}
              >
                <Text style={{ color: c.black, fontSize: 10.5, fontWeight: '800' }}>{`${p.dir === 'Long' ? 'BUY' : 'SELL'} ${p.size}${Number.isFinite(pnl) ? ` · ${pnl >= 0 ? '+' : '−'}$${Math.abs(pnl).toFixed(2)}` : ''}`}</Text>
                <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: '#00000033', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="x" size={11} color={c.black} />
                </View>
              </Pressable>
            );
          }) : null}

          {/* drawing layer: only captures touches when a drawing tool is active */}
          {interactive ? (
            <View
              style={{ position: 'absolute', left: 0, top: 0, width: plotW, height }}
              onStartShouldSetResponder={() => true}
              onMoveShouldSetResponder={() => true}
              onResponderTerminationRequest={() => false}
              onResponderGrant={onGrant}
              onResponderMove={onMove}
              onResponderRelease={onRelease}
              onResponderTerminate={onEnd}
            />
          ) : null}

          {/* path tool: "Tap to finish up" banner with a trash button to throw the points away */}
          {tool === 'path' ? (
            <View style={{ position: 'absolute', left: 56, right: 12, top: topInset + 8, height: 44, borderRadius: 12, borderWidth: 1, borderColor: c.borderStrong, backgroundColor: c.elevated, flexDirection: 'row', alignItems: 'center', overflow: 'hidden' }}>
              <Pressable
                onPress={finishMulti}
                accessibilityRole="button"
                accessibilityLabel="Finish path"
                style={({ pressed }) => [{ flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.6 }]}
              >
                <Text style={{ color: multi.length >= 2 ? c.text : c.muted, fontWeight: '700', fontSize: 14 }}>{multi.length >= 2 ? 'Tap to finish up' : 'Tap the chart to add points'}</Text>
              </Pressable>
              <Pressable
                onPress={() => setMulti([])}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Discard path"
                style={({ pressed }) => [{ width: 48, height: 44, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.6 }]}
              >
                <Icon name="trash-2" size={18} color={c.muted} />
              </Pressable>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}