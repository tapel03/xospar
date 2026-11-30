import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import Svg, { Polyline, Line, Circle } from 'react-native-svg';
import { colors as c } from '../../../theme/tokens';
import { T, Row } from '../../../components/ui';
import { marketsApi } from '../../markets/marketsApi';

const fmt = (v) => (Math.abs(v) >= 1000 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(2) : String(Number(v.toFixed(5))));

const Frame = ({ title, children }) => (
  <View style={{ borderWidth: 1, borderColor: c.borderStrong, borderRadius: 12, backgroundColor: c.surface, padding: 12, gap: 10 }}>
    {title ? <T v="h3">{title}</T> : null}
    {children}
  </View>
);

/** Horizontal bars: names stay readable on a phone. Gains are green, losses red. */
function Bars({ labels, values, unit }) {
  const max = Math.max(...values.map(Math.abs)) || 1;
  return (
    <View style={{ gap: 10 }}>
      {values.map((v, i) => (
        <View key={i} style={{ gap: 4 }}>
          <Row style={{ justifyContent: 'space-between' }}><T v="caption" muted style={{ flex: 1 }}>{labels[i]}</T><T v="caption" mono>{fmt(v)}{unit}</T></Row>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: c.border, overflow: 'hidden' }}>
            <View style={{ height: 8, borderRadius: 4, width: `${(Math.abs(v) / max) * 100}%`, backgroundColor: v < 0 ? c.red : c.green }} />
          </View>
        </View>
      ))}
    </View>
  );
}

const HEIGHT = 140;

function Trend({ values, from, to, unit = '', dots }) {
  const [width, setWidth] = useState(0);
  const min = Math.min(...values); const max = Math.max(...values); const span = max - min || 1;
  const x = (i) => 4 + (i / (values.length - 1)) * (width - 8);
  const y = (v) => 6 + (1 - (v - min) / span) * (HEIGHT - 12);
  const col = values[values.length - 1] >= values[0] ? c.green : c.red;
  return (
    <View style={{ gap: 4 }}>
      <T v="caption" mono muted>Highest {fmt(max)}{unit}</T>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: HEIGHT }}>
        {width ? (
          <Svg width={width} height={HEIGHT}>
            {[6, HEIGHT / 2, HEIGHT - 6].map((g) => <Line key={g} x1="0" x2={width} y1={g} y2={g} stroke={c.border} strokeWidth="1" />)}
            <Polyline points={values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} fill="none" stroke={col} strokeWidth="2" strokeLinejoin="round" />
            {dots ? values.map((v, i) => <Circle key={i} cx={x(i)} cy={y(v)} r="3" fill={col} />) : null}
          </Svg>
        ) : null}
      </View>
      <T v="caption" mono muted>Lowest {fmt(min)}{unit}</T>
      <Row style={{ justifyContent: 'space-between' }}><T v="caption" muted>{from}</T><T v="caption" muted>{to}</T></Row>
    </View>
  );
}

/** Real candles from our backend, drawn as closing prices. */
function PriceChart({ sym, range, title }) {
  const [state, setState] = useState({ status: 'loading' });
  useEffect(() => {
    let live = true;
    marketsApi.candles(sym, range)
      .then((res) => {
        if (!live) return;
        const closes = res?.status === 'ready' ? res.candles.map((k) => Number(k.close)).filter(Number.isFinite) : [];
        setState(closes.length > 1 ? { status: 'ready', closes } : { status: 'none' });
      })
      .catch(() => { if (live) setState({ status: 'none' }); });
    return () => { live = false; };
  }, [sym, range]);
  return (
    <Frame title={title || `${sym}, ${range}`}>
      {state.status === 'ready'
        ? <Trend values={state.closes} from={`${state.closes.length} candles ago`} to={`Last ${fmt(state.closes[state.closes.length - 1])}`} />
        : <T v="small" muted>{state.status === 'loading' ? 'Loading prices…' : `Price data for ${sym} is unavailable right now.`}</T>}
    </Frame>
  );
}

export default function MentorChart({ spec }) {
  if (spec.type === 'price') return <PriceChart sym={spec.sym} range={spec.range} title={spec.title} />;
  return (
    <Frame title={spec.title}>
      {spec.type === 'bar'
        ? <Bars labels={spec.labels} values={spec.values} unit={spec.unit} />
        : <Trend values={spec.values} unit={spec.unit} from={spec.labels[0]} to={spec.labels[spec.labels.length - 1]} dots />}
    </Frame>
  );
}
