import React from 'react';
import { View, ScrollView, Text, Pressable } from 'react-native';
import { colors as c, mono } from '../../../theme/tokens';
import { T, Row, Icon } from '../../../components/ui';
import { parseMarkdown, parseInline, plainText } from '../markdown';
import MentorChart from './MentorChart';

const Inline = ({ text }) => parseInline(text).map((r, i) => (
  <Text key={i} style={[r.bold && { fontWeight: '700', color: c.text }, r.italic && { fontStyle: 'italic' }]}>{r.text}</Text>
));

const STATUS = { PASS: () => c.green, FAIL: () => c.red, CHECK: () => '#F5A04A' };
const NUMERIC = /^[≤≥<>~+\-−]?\s*\$?\s*\d[\d\s,.:]*\s*(%|R|pips?)?$/;

function Cell({ value, head }) {
  const plain = value.replace(/\*\*/g, '').trim();
  const tone = !head && STATUS[plain.toUpperCase()];
  if (tone) {
    const col = tone();
    return (
      <View style={{ alignSelf: 'flex-start', borderWidth: 1, borderColor: `${col}66`, backgroundColor: `${col}1F`, borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2 }}>
        <Text style={{ color: col, fontSize: 11, fontWeight: '800' }}>{plain.toUpperCase()}</Text>
      </View>
    );
  }
  return (
    <Text selectable style={[{ color: head ? c.muted : c.text, fontSize: head ? 11.5 : 12.5, lineHeight: 17 }, head && { fontWeight: '700' }, !head && NUMERIC.test(plain) && { fontFamily: mono }]}>
      <Inline text={value} />
    </Text>
  );
}

/** Press and hold to quote this part. Without onReply it is a plain view. */
function Quotable({ onReply, text, style, children }) {
  if (!onReply) return <View style={style}>{children}</View>;
  return (
    <Pressable onLongPress={() => onReply(plainText(text))} delayLongPress={300} accessibilityHint="Press and hold to reply to this part"
      style={({ pressed }) => [style, pressed && { opacity: 0.6 }]}>
      {children}
    </Pressable>
  );
}

/** Columns share the width by how long their text is. More than four columns scroll sideways. */
function Table({ header, rows, onReply }) {
  const weights = header.map((h, k) => Math.min(22, Math.max(11, h.length + 2, ...rows.map((r) => r[k].length))));
  const wide = header.length > 4;
  const line = (row, head, key) => (
    <Quotable key={key} onReply={head ? null : onReply} text={row.map((v, k) => `${header[k]}: ${v}`).join(', ')} style={{ flexDirection: 'row', borderTopWidth: head ? 0 : 1, borderTopColor: c.border, backgroundColor: head ? c.elevated2 : 'transparent' }}>
      {row.map((v, k) => (
        <View key={k} style={[{ paddingHorizontal: 7, paddingVertical: 9, justifyContent: 'center' }, wide ? { width: 108 } : { flexGrow: weights[k], flexShrink: 1, flexBasis: 0 }]}>
          <Cell value={v} head={head} />
        </View>
      ))}
    </Quotable>
  );
  const body = <View style={wide ? null : { width: '100%' }}>{line(header, true, 'h')}{rows.map((r, i) => line(r, false, i))}</View>;
  return (
    <View style={{ borderWidth: 1, borderColor: c.borderStrong, borderRadius: 10, overflow: 'hidden', backgroundColor: c.surface }}>
      {wide ? <ScrollView horizontal showsHorizontalScrollIndicator>{body}</ScrollView> : body}
    </View>
  );
}

function Block({ b, onReply }) {
  if (b.type === 'heading') return <T v="label" style={{ textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 4 }}><Inline text={b.text} /></T>;
  if (b.type === 'rule') return <View style={{ height: 1, backgroundColor: c.border }} />;
  if (b.type === 'table') return <Table header={b.header} rows={b.rows} onReply={onReply} />;
  if (b.type === 'chart') return <MentorChart spec={b.spec} />;
  if (b.type === 'bullets') {
    return (
      <View style={{ gap: 7 }}>
        {b.items.map((x, i) => (
          <Quotable key={i} onReply={onReply} text={x}>
            <Row gap={8} style={{ alignItems: 'flex-start' }}>
              <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: c.muted, marginTop: 8 }} />
              <T style={{ flex: 1 }}><Inline text={x} /></T>
            </Row>
          </Quotable>
        ))}
      </View>
    );
  }
  if (b.type === 'steps') {
    return (
      <View style={{ gap: 9 }}>
        {b.items.map((x, i) => (
          <Quotable key={i} onReply={onReply} text={x}>
          <Row gap={10} style={{ alignItems: 'flex-start' }}>
            <View style={{ width: 22, height: 22, borderRadius: 6, backgroundColor: c.elevated2, borderWidth: 1, borderColor: c.borderStrong, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: c.text, fontSize: 11, fontWeight: '800' }}>{i + 1}</Text>
            </View>
            <T style={{ flex: 1 }}><Inline text={x} /></T>
          </Row>
          </Quotable>
        ))}
      </View>
    );
  }
  if (b.type === 'callout') {
    const warn = b.tone === 'warning';
    return (
      <View style={{ borderWidth: 1, borderRadius: 12, padding: 12, gap: 8, borderColor: warn ? `${c.red}55` : c.borderStrong, backgroundColor: warn ? `${c.red}14` : c.elevated }}>
        {b.title ? (
          <Row gap={8}>
            <Icon name={warn ? 'alert-triangle' : 'info'} size={14} color={warn ? c.red : c.muted} />
            <T v="label" style={{ flex: 1, color: warn ? c.red : c.text, textTransform: 'uppercase', letterSpacing: 0.6 }}><Inline text={b.title} /></T>
          </Row>
        ) : null}
        {b.blocks.map((x, i) => <Block key={i} b={x} onReply={onReply} />)}
      </View>
    );
  }
  return <Quotable onReply={onReply} text={b.text}><T><Inline text={b.text} /></T></Quotable>;
}

export default function RichText({ text, onReply }) {
  return <View style={{ gap: 12 }}>{parseMarkdown(text).map((b, i) => <Block key={i} b={b} onReply={onReply} />)}</View>;
}
