import React, { useState } from 'react';
import { View, Pressable, Text } from 'react-native';
import { colors as c } from '../../../theme/tokens';
import { Icon, Row, Sheet, Button } from '../../../components/ui';
import ColorPicker from '../../../components/ui/ColorPicker';
import ColorPalette from './ColorPalette';
import useDragOffset from '../hooks/useDragOffset';

export const SWATCHES = ['#2962FF', '#8797FF', '#44D681', '#FF5F6D', '#F5B54A', '#E8D44D', '#E86D8A', '#B26BFF', '#00BCD4', '#FFFFFF', '#8C9696', '#000000'];
export const WIDTHS = [1, 2, 3, 4];
export const DASHES = [['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']];
export const FILLABLE = ['rect', 'triangle', 'ellipse', 'parallel', 'regression', 'tmeasure', 'vprofile', 'long', 'short', 'rr'];
export const POSITIONS = ['long', 'short', 'rr'];

/** A row of colour dots. none: adds a "no colour" dot first (used for fill). */
export function Swatches({ value, onPick, none, noneOn, onNone, white }) {
  const ring = white ? '#0B0B0F' : c.text;
  const edge = white ? '#E5E7EB' : c.borderStrong;
  return (
    <Row style={{ flexWrap: 'wrap' }} gap={8}>
      {none ? (
        <Pressable
          onPress={onNone}
          accessibilityRole="button"
          accessibilityLabel="No fill"
          style={{ width: 30, height: 30, borderRadius: 15, borderWidth: noneOn ? 3 : 1, borderColor: noneOn ? ring : edge, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="slash" size={14} color={white ? '#6B7280' : c.muted} />
        </Pressable>
      ) : null}
      {SWATCHES.map((hex) => {
        const on = !noneOn && String(value || '').toUpperCase() === hex;
        return (
          <Pressable
            key={hex}
            onPress={() => onPick(hex)}
            accessibilityRole="button"
            accessibilityLabel={`Colour ${hex}`}
            style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: hex, borderWidth: on ? 3 : 1, borderColor: on ? ring : edge }}
          />
        );
      })}
    </Row>
  );
}

// A line colour can carry opacity as the last two hex digits (#RRGGBBAA).
const alphaOf = (hex) => { const h = String(hex || ''); return h.length === 9 ? parseInt(h.slice(7), 16) / 255 : 1; };
const withAlpha = (hex, a) => {
  const base = String(hex).slice(0, 7).toUpperCase();
  return a >= 0.995 ? base : `${base}${Math.round(a * 255).toString(16).padStart(2, '0').toUpperCase()}`;
};

/** One button in the bar. */
function Tb({ onPress, label, children, on }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={3}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!on }}
      style={({ pressed }) => [{ minWidth: 34, height: 40, paddingHorizontal: 3, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? `${c.blue}33` : 'transparent' }, pressed && { opacity: 0.6 }]}
    >
      {children}
    </Pressable>
  );
}

/** An icon with a thin bar of the current colour under it, like the pen and fill buttons in TradingView. */
function ColorIcon({ name, color }) {
  return (
    <View style={{ alignItems: 'center', gap: 3 }}>
      <Icon name={name} size={17} color={c.black} />
      <View style={{ width: 20, height: 3, borderRadius: 2, backgroundColor: color, borderWidth: 0.5, borderColor: c.borderStrong }} />
    </View>
  );
}

/**
 * The floating toolbar over the chart while a drawing is selected, like the mobile TradingView one:
 * a grip to drag it anywhere, template, line colour, fill colour, text, width, line style, delete and "···".
 * Long / short / risk-reward boxes show target and stop colour buttons instead of line and fill.
 * The colour button opens the palette with an opacity slider and a "+" for any colour.
 * onChange(patch) saves a style change. onTemplate opens the template list. onMore opens the object menu.
 * bounds: { minX, maxX, minY, maxY } keeps the bar on screen while it is dragged.
 */
export default function ShapeStyleBar({ shape, onChange, onDelete, onText, onMore, onTemplate, bounds }) {
  const drag = useDragOffset(bounds);
  const [pal, setPal] = useState(null); // 'color' | 'fill' | 'target' | 'stop' | null
  const [custom, setCustom] = useState(false);
  const isPos = POSITIONS.includes(shape.kind);
  const fillable = FILLABLE.includes(shape.kind) && !isPos;
  const noStroke = shape.kind === 'text';

  const curColor = shape.color || c.lavender;
  const curFill = shape.fillOn === false ? 'transparent' : (shape.fillColor || curColor);
  const curTarget = shape.targetColor || c.green;
  const curStop = shape.stopColor || c.red;

  const wNow = Math.round(shape.width || 1.75);
  const wIdx = Math.max(0, WIDTHS.indexOf(wNow));
  const nextWidth = () => onChange({ width: WIDTHS[(wIdx + 1) % WIDTHS.length] });
  const dashNow = shape.dash || 'solid';
  const nextDash = () => {
    const i = DASHES.findIndex((d) => d[0] === dashNow);
    onChange({ dash: DASHES[(i + 1) % DASHES.length][0] });
  };

  const toggle = (k) => setPal(pal === k ? null : k);
  const palValue = pal === 'fill' ? shape.fillColor || curColor : pal === 'target' ? curTarget : pal === 'stop' ? curStop : curColor;
  const palOpacity = pal === 'color' ? alphaOf(shape.color) : (shape.fillOpacity != null ? shape.fillOpacity : (isPos ? 0.2 : 0.14));

  // The palette stays open after a pick, like the original, so colour and opacity can be tried together.
  const pick = (hex) => {
    if (pal === 'fill') onChange({ fillColor: hex, fillOn: true });
    else if (pal === 'target') onChange({ targetColor: hex });
    else if (pal === 'stop') onChange({ stopColor: hex });
    else onChange({ color: withAlpha(hex, alphaOf(shape.color)) });
  };
  const setOpacity = (v) => {
    if (pal === 'color') onChange({ color: withAlpha(curColor, v) });
    else onChange({ fillOpacity: v, fillOn: true });
  };

  return (
    <View style={{ gap: 6, alignItems: 'flex-start', transform: [{ translateX: drag.off.x }, { translateY: drag.off.y }] }}>
      <View style={{ height: 46, borderRadius: 14, borderWidth: 1, borderColor: c.borderStrong, backgroundColor: c.white, flexDirection: 'row', alignItems: 'center', paddingRight: 4 }}>
        <View {...drag.handlers} accessibilityLabel="Move drawing toolbar" style={{ width: 26, height: 46, alignItems: 'center', justifyContent: 'center', gap: 3 }}>
          {[0, 1, 2].map((r) => (
            <View key={r} style={{ flexDirection: 'row', gap: 3 }}>
              {[0, 1].map((k) => <View key={k} style={{ width: 3, height: 3, borderRadius: 2, backgroundColor: c.faint }} />)}
            </View>
          ))}
        </View>

        <Tb label="Template" onPress={onTemplate}><Icon name="grid" size={17} color={c.black} /></Tb>
        {isPos ? (
          <>
            <Tb label="Target colour" on={pal === 'target'} onPress={() => toggle('target')}><ColorIcon name="target" color={curTarget} /></Tb>
            <Tb label="Stop colour" on={pal === 'stop'} onPress={() => toggle('stop')}><ColorIcon name="octagon" color={curStop} /></Tb>
          </>
        ) : (
          <>
            {!noStroke ? <Tb label="Line colour" on={pal === 'color'} onPress={() => toggle('color')}><ColorIcon name="edit-2" color={String(curColor).slice(0, 7)} /></Tb> : null}
            {fillable ? <Tb label="Fill colour" on={pal === 'fill'} onPress={() => toggle('fill')}><ColorIcon name="droplet" color={curFill} /></Tb> : null}
          </>
        )}
        <Tb label="Text" onPress={onText}><ColorIcon name="type" color={c.muted} /></Tb>
        {!noStroke ? (
          <>
            <Tb label={`Line width ${wNow} pixels`} onPress={nextWidth}>
              <Text style={{ color: c.black, fontSize: 12, fontWeight: '700' }}>{wNow}px</Text>
            </Tb>
            <Tb label={`Line style ${dashNow}`} onPress={nextDash}>
              <View style={{ width: 20, height: 0, borderTopWidth: 2, borderColor: c.black, borderStyle: dashNow === 'solid' ? 'solid' : dashNow }} />
            </Tb>
          </>
        ) : null}
        <Tb label="Delete drawing" onPress={onDelete}><Icon name="trash-2" size={17} color={c.black} /></Tb>
        <Tb label="More: object menu" onPress={onMore}><Icon name="more-horizontal" size={18} color={c.black} /></Tb>
      </View>

      {pal ? (
        <ColorPalette
          value={palValue}
          onPick={pick}
          opacity={palOpacity}
          onOpacity={setOpacity}
          onCustom={() => setCustom(true)}
          onNone={pal === 'fill' ? () => onChange({ fillOn: false }) : undefined}
          noneOn={pal === 'fill' && shape.fillOn === false}
        />
      ) : null}

      <Sheet
        visible={custom}
        onClose={() => setCustom(false)}
        title="Custom colour"
        footer={<Row style={{ justifyContent: 'flex-end' }}><Button label="Done" icon="check" onPress={() => setCustom(false)} /></Row>}
      >
        <ColorPicker idPrefix="sb" value={String(palValue).slice(0, 7)} onChange={pick} />
      </Sheet>
    </View>
  );
}