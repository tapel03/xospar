import React, { useState } from 'react';
import { View, Pressable, Text } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { colors as c } from '../../../theme/tokens';
import { Screen, PageTitle, T, Card, Row, Icon, Button, Disclaimer, useLayout } from '../../../components/ui';
import Dropdown from '../../../components/ui/Dropdown';
import OutlookArt, { BiasPill, themeMeta } from '../components/OutlookArt';
import { MONTHS, MONTH_SHORT } from '../data/outlook';
import { useOutlookResults, YEARS, SAMPLE_RESULTS, VERDICT, MARKET_NAMES, outlookFor, statusOf, defaultFocus, takeFocus, resultOf, scoreOf, patternOf } from '../data/outlookYears';

const AMBER = '#F5B54A';
const DIR = {
  up: { icon: 'trending-up', get color() { return c.green; }, word: 'Rose' },
  down: { icon: 'trending-down', get color() { return c.red; }, word: 'Fell' },
  volatile: { icon: 'activity', color: AMBER, word: 'Choppy' },
  flat: { icon: 'minus', get color() { return c.muted; }, word: 'Sideways' },
};
const FUTURE_WORD = { up: 'Could rise', down: 'Could fall', volatile: 'Choppy', flat: 'Sideways' };
const toneColor = (t) => (t === 'good' ? c.green : t === 'bad' ? c.red : AMBER);
const verdictColor = (v) => toneColor(VERDICT[v].tone);
const dirColor = (d) => (d === 'up' ? c.green : d === 'down' ? c.red : d === 'volatile' ? AMBER : c.borderStrong);

/** The three connected pages, side by side at the top. */
function Shortcut({ icon, label, sub, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [{ flex: 1, minHeight: 72, padding: 10, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, justifyContent: 'space-between' }, pressed && { opacity: 0.75 }]}
    >
      <View style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: c.elevated2, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={14} />
      </View>
      <View>
        <T v="small" bold numberOfLines={1}>{label}</T>
        <T v="caption" muted numberOfLines={1}>{sub}</T>
      </View>
    </Pressable>
  );
}

/** One row: pick the year and the month. Two dropdowns replace the old pill rows. */
function Picker({ year, month, onYear, onMonth }) {
  return (
    <Row gap={10} style={{ alignItems: 'flex-end', marginBottom: 14 }}>
      <View style={{ flex: 1, gap: 4 }}>
        <T v="caption" muted>Year</T>
        <Dropdown label="Year" width="100%" value={String(year)} options={YEARS.map(String)} onChange={(v) => onYear(Number(v))} />
      </View>
      <View style={{ flex: 1.4, gap: 4 }}>
        <T v="caption" muted>Month</T>
        <Dropdown label="Month" width="100%" value={MONTHS[month]} options={MONTHS} onChange={(v) => onMonth(MONTHS.indexOf(v))} />
      </View>
    </Row>
  );
}

/** How the year went: counts, an overall fit figure and a bar for every month. Only for years with results. */
function Scorecard({ year, sel, onSelect }) {
  const s = scoreOf(year);
  if (!s.total) return null;
  return (
    <Card style={{ marginBottom: 14, gap: 10 }}>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }} gap={8}>
        <T v="h3">{year} scorecard</T>
        {SAMPLE_RESULTS ? <T v="caption" muted>Sample results</T> : null}
      </Row>
      <Row gap={16} style={{ flexWrap: 'wrap' }}>
        <View><T v="h2" mono style={{ color: c.green }}>{s.played}</T><T v="caption" muted>Played out</T></View>
        <View><T v="h2" mono style={{ color: AMBER }}>{s.partly}</T><T v="caption" muted>Partly</T></View>
        <View><T v="h2" mono style={{ color: c.red }}>{s.missed}</T><T v="caption" muted>Missed</T></View>
        <View><T v="h2" mono>{s.pct}%</T><T v="caption" muted>Overall fit</T></View>
      </Row>
      <Row gap={4}>
        {MONTH_SHORT.map((x, i) => {
          const r = resultOf(year, i);
          const col = r ? verdictColor(r.verdict) : c.border;
          return (
            <Pressable key={x} onPress={() => onSelect(i)} hitSlop={4} accessibilityLabel={`${MONTHS[i]}${r ? `, ${VERDICT[r.verdict].label}` : ''}`} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
              <View style={{ width: '100%', height: 8, borderRadius: 4, backgroundColor: col, borderWidth: i === sel ? 2 : 0, borderColor: c.white }} />
              <Text style={{ fontSize: 9, color: i === sel ? c.text : c.muted, fontWeight: i === sel ? '800' : '500' }}>{x[0]}</Text>
            </Pressable>
          );
        })}
      </Row>
    </Card>
  );
}

/**
 * The year as a grid. Rows are the markets, columns are the months.
 * Colour = what the market actually did. A tick means the prediction matched, a cross means it did not.
 * Tap a column to open that month. The right-hand column is how often each market was called right.
 */
function PatternCard({ year, sel, onSelect }) {
  const p = patternOf(year);
  if (!p) return null;
  const pct = (n) => { const h = p.hit[n]; return h.total ? Math.round((h.right / h.total) * 100) : 0; };
  const months = p.playedMonths.map((i) => MONTH_SHORT[i]).join(', ');
  return (
    <Card style={{ marginBottom: 14, gap: 12 }}>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }} gap={8}>
        <View>
          <T v="h3">{year} pattern</T>
          <T v="caption" muted>Which market moved in which month, and whether the prediction was right.</T>
        </View>
        {SAMPLE_RESULTS ? <T v="caption" muted>Sample results</T> : null}
      </Row>

      <View style={{ gap: 6 }}>
        <Row gap={0}>
          <View style={{ width: 52 }} />
          <Row gap={3} style={{ flex: 1 }}>
            {MONTH_SHORT.map((x, i) => (
              <Pressable key={x} onPress={() => onSelect(i)} hitSlop={4} accessibilityLabel={MONTHS[i]} style={{ flex: 1, alignItems: 'center' }}>
                <Text style={{ fontSize: 9, color: i === sel ? c.text : c.muted, fontWeight: i === sel ? '800' : '500' }}>{x[0]}</Text>
              </Pressable>
            ))}
          </Row>
          <View style={{ width: 44 }} />
        </Row>

        {MARKET_NAMES.map((name) => (
          <Row key={name} gap={0}>
            <T v="small" bold style={{ width: 52 }}>{name}</T>
            <Row gap={3} style={{ flex: 1 }}>
              {p.cells[name].map((cell, i) => (
                <Pressable key={i} onPress={() => onSelect(i)} hitSlop={2} accessibilityLabel={cell ? `${name}, ${MONTHS[i]}: ${DIR[cell.actual].word}, prediction ${cell.match ? 'right' : 'wrong'}` : `${name}, ${MONTHS[i]}: no result`}
                  style={{ flex: 1, height: 26, borderRadius: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: cell ? dirColor(cell.actual) : c.elevated, borderWidth: i === sel ? 2 : 0, borderColor: c.white, opacity: cell ? 1 : 0.5 }}>
                  {cell ? <Text style={{ fontSize: 10, fontWeight: '900', color: '#FFFFFF' }}>{cell.match ? '✓' : '✕'}</Text> : null}
                </Pressable>
              ))}
            </Row>
            <T v="caption" mono bold style={{ width: 44, textAlign: 'right' }}>{pct(name)}%</T>
          </Row>
        ))}
      </View>

      <Row gap={12} style={{ flexWrap: 'wrap' }}>
        {[['up', 'Rose'], ['down', 'Fell'], ['volatile', 'Choppy'], ['flat', 'Sideways']].map(([d, w]) => (
          <Row key={d} gap={5}><View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: dirColor(d) }} /><T v="caption" muted>{w}</T></Row>
        ))}
        <T v="caption" muted>✓ prediction right · ✕ wrong</T>
      </Row>

      <View style={{ padding: 12, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.elevated, gap: 4 }}>
        <T v="label">Overall</T>
        <T v="small">{p.best} was called right most often ({pct(p.best)}%), and {p.worst} least often ({pct(p.worst)}%).{months ? ` The scenario played out fully in ${months}.` : ' No month played out fully.'}</T>
      </View>
    </Card>
  );
}

/** One market, predicted next to what happened. */
function CompareRow({ name, predicted, actual, first }) {
  const a = DIR[actual] || DIR.flat;
  const match = predicted === actual;
  return (
    <Row gap={10} style={{ paddingVertical: 10, borderTopWidth: first ? 0 : 1, borderTopColor: c.border }}>
      <T v="h3" style={{ width: 62 }}>{name}</T>
      <View style={{ flex: 1 }}>
        <T v="caption" muted>Predicted</T>
        <T v="small">{FUTURE_WORD[predicted] || 'Sideways'}</T>
      </View>
      <View style={{ flex: 1 }}>
        <T v="caption" muted>Happened</T>
        <Row gap={5}><Icon name={a.icon} size={13} color={a.color} /><T v="small" bold style={{ color: a.color }}>{a.word}</T></Row>
      </View>
      <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: `${match ? c.green : c.red}22`, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={match ? 'check' : 'x'} size={14} color={match ? c.green : c.red} />
      </View>
    </Row>
  );
}

/** "What actually happened", shown for months that have passed. */
function ResultCard({ year, month, m, r }) {
  const col = verdictColor(r.verdict);
  return (
    <Card style={{ marginTop: 16, gap: 10, borderColor: `${col}66` }}>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }} gap={8}>
        <T v="h2">What actually happened</T>
        <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: `${col}22`, borderWidth: 1, borderColor: `${col}55` }}>
          <T v="caption" bold style={{ color: col }}>{VERDICT[r.verdict].label}</T>
        </View>
      </Row>
      <T>{r.note}</T>
      <View>
        {m.markets.map(([name, dir], i) => <CompareRow key={name} name={name} predicted={dir} actual={r.moves[name] || 'flat'} first={i === 0} />)}
      </View>
      <T v="caption" muted>Worked out from monthly candles: gold (XAU/USD), the dollar index, WTI oil and the S&P 500.</T>
    </Card>
  );
}

/** One key moment with its own small picture. */
function Moment({ theme, title, note, first }) {
  return (
    <Row gap={12} style={{ paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: c.border, alignItems: 'center' }}>
      <OutlookArt theme={theme} height={64} radius={14} tag={false} style={{ width: 64 }} />
      <View style={{ flex: 1, gap: 2 }}>
        <T v="h3">{title}</T>
        <T v="small" muted>{note}</T>
      </View>
    </Row>
  );
}

/** One market tile for months that have not happened yet. */
function ImpactTile({ name, dir, note }) {
  const d = DIR[dir] || DIR.flat;
  return (
    <View style={{ flexGrow: 1, flexBasis: '47%', padding: 14, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, gap: 8 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="h3">{name}</T>
        <View style={{ width: 30, height: 30, borderRadius: 10, backgroundColor: `${d.color}22`, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={d.icon} size={15} color={d.color} />
        </View>
      </Row>
      <T v="small" bold style={{ color: d.color }}>{FUTURE_WORD[dir] || 'Sideways'}</T>
      <T v="caption" muted>{note}</T>
    </View>
  );
}

export default function EconomicsScreen({ go }) {
  useOutlookResults();   // real monthly results arrive after the screen opens
  const nav = useNavigation();
  const { wide } = useLayout();
  const home = defaultFocus();
  const [focus, setF] = useState(() => takeFocus() || home);
  const { year, month: sel } = focus;
  const setYear = (y) => setF((p) => ({ ...p, year: y }));
  const setSel = (i) => setF((p) => ({ ...p, month: i }));
  const atNow = year === home.year && sel === home.month;

  const m = outlookFor(year)[sel];
  const status = statusOf(year, sel);
  const result = status === 'past' ? resultOf(year, sel) : null;
  const meta = themeMeta(m.theme);
  const tc = m.tone === 'Risk-on' ? c.green : m.tone === 'Risk-off' ? c.red : c.muted;
  const ask = (prompt) => nav.navigate('Main', { tab: 'mentor', prompt, ts: Date.now() });
  const when = status === 'past' ? 'predicted, now in the past' : status === 'current' ? 'this month' : 'coming up';

  return (
    <Screen>
      <PageTitle
        kicker="Year by year"
        title="Economic outlook"
        onBack={go ? () => go('overview') : undefined}
        right={!atNow ? <Button small variant="secondary" icon="rotate-ccw" label="Now" onPress={() => setF(home)} /> : null}
      />

      {/* Connected pages, at the top */}
      <Row gap={8} style={{ alignItems: 'stretch', marginBottom: 14 }}>
        <Shortcut icon="calendar" label="Calendar" sub="Economic events" onPress={() => go && go('calendar')} />
        <Shortcut icon="map" label="Events map" sub="What is moving" onPress={() => go && go('map')} />
        <Shortcut icon="message-square" label="Mentor" sub="Ask about it" onPress={() => ask(`Walk me through the ${MONTHS[sel]} ${year} outlook: ${m.title}.`)} />
      </Row>

      <Picker year={year} month={sel} onYear={setYear} onMonth={setSel} />

      <Scorecard year={year} sel={sel} onSelect={setSel} />
      <PatternCard year={year} sel={sel} onSelect={setSel} />

      <OutlookArt theme={m.theme} height={wide ? 260 : 210} radius={22} label={MONTHS[sel].toUpperCase()} />

      <View style={{ marginTop: 16, gap: 8 }}>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          <T v="caption" muted>{MONTHS[sel]} {year} · {when}</T>
          <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: `${tc}22` }}>
            <T v="caption" bold style={{ color: tc }}>{m.tone}</T>
          </View>
        </Row>
        <T v="h1" style={{ fontSize: 28, lineHeight: 34 }}>{m.title}</T>
        <T muted>{m.summary}</T>
        <T v="caption" muted>These are predictions written in advance, not events that happened.</T>
      </View>

      {result ? <ResultCard year={year} month={sel} m={m} r={result} /> : null}
      {status === 'past' && !result ? (
        <Card style={{ marginTop: 16 }}><T v="small" muted>No market data for {MONTHS[sel]} {year} yet. Results are worked out from monthly prices when the backend can reach them.</T></Card>
      ) : null}
      {status === 'current' ? (
        <Card style={{ marginTop: 16 }}><T v="small" muted>This month is still in progress. The result will show here once it has passed.</T></Card>
      ) : null}

      <Card style={{ marginTop: 16, gap: 10 }}>
        <T v="h2">{status === 'past' ? 'What was expected' : 'What to expect'}</T>
        {m.expect.map((x) => (
          <Row key={x} gap={12} style={{ alignItems: 'flex-start' }}>
            <View style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: `${meta.color}22`, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="check" size={14} color={meta.color} />
            </View>
            <T style={{ flex: 1 }}>{x}</T>
          </Row>
        ))}
      </Card>

      <Card pad={14} style={{ marginTop: 16 }}>
        <T v="h2" style={{ marginBottom: 4 }}>Key moments</T>
        {m.moments.map(([theme, title, note], i) => <Moment key={title} theme={theme} title={title} note={note} first={i === 0} />)}
      </Card>

      {status !== 'past' ? (
        <>
          <T v="h2" style={{ marginTop: 24, marginBottom: 10 }}>How it could move markets</T>
          <Row style={{ flexWrap: 'wrap', alignItems: 'stretch' }} gap={10}>
            {m.markets.map(([name, dir, note]) => <ImpactTile key={name} name={name} dir={dir} note={note} />)}
          </Row>
        </>
      ) : null}

      <Card style={{ marginTop: 16, gap: 12, borderColor: `${AMBER}66` }}>
        <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }} gap={8}>
          <Row gap={10}>
            <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: `${AMBER}26`, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: AMBER, fontWeight: '800', fontSize: 14 }}>Au</Text>
            </View>
            <T v="h2">Gold in {MONTHS[sel]}</T>
          </Row>
          <BiasPill bias={m.gold.bias} />
        </Row>
        <View style={{ gap: 2 }}><T v="label" muted>WHY</T><T>{m.gold.why}</T></View>
        {status !== 'past' ? (
          <View style={{ gap: 2 }}><T v="label" muted>HOW TO PLAN FOR IT</T><T>{m.gold.plan}</T></View>
        ) : null}
        <View style={{ padding: 12, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.elevated, gap: 2 }}>
          <T v="label">What would change this</T>
          <T v="small" muted>{m.gold.risk}</T>
        </View>
        {status !== 'past' ? (
          <Row style={{ flexWrap: 'wrap' }} gap={8}>
            <Button small icon="message-square" label="Should I plan for gold?" onPress={() => ask(`The ${MONTHS[sel]} outlook says gold could be ${m.gold.bias.toLowerCase()}. How does that fit my strategy and risk rules?`)} />
            <Button small variant="secondary" icon="bell" label="Set a gold alert" onPress={() => nav.navigate('AssetDetail', { sym: 'XAU/USD' })} />
          </Row>
        ) : (
          <Row style={{ flexWrap: 'wrap' }} gap={8}>
            <Button small icon="message-square" label="What can I learn from it?" onPress={() => ask(`Compare the ${MONTHS[sel]} ${year} outlook with what happened, and tell me what I can learn for my own trading.`)} />
          </Row>
        )}
      </Card>

      <Disclaimer style={{ marginTop: 24 }}>Not financial advice. Scenarios are for education and describe what could matter, not what will happen. Past patterns do not guarantee future results.</Disclaimer>
    </Screen>
  );
}