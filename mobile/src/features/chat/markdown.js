// A small Markdown reader for mentor replies: headings, paragraphs, bullets, numbered steps,
// tables, callouts and dividers. Pure functions, no React, so it is easy to test.

const isTableLine = (l) => /^\s*\|.*\|\s*$/.test(l);
const isDivider = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l) && l.includes('|');
const cells = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|').replace(/<br\s*\/?>/gi, ' '));

const RANGES = ['1m', '5m', '15m', '30m', '1H', '2H', '4H', '1D', '1W', '1M'];

/** A checked chart description, or null if the model sent something unusable. */
export function chartSpec(json) {
  let s;
  try { s = JSON.parse(json); } catch { return null; }
  const title = typeof s?.title === 'string' ? s.title.slice(0, 60) : '';
  if (s?.type === 'price' && typeof s.sym === 'string') return { type: 'price', sym: s.sym, range: RANGES.includes(s.range) ? s.range : '1H', title };
  if (s?.type !== 'bar' && s?.type !== 'line') return null;
  const { labels, values } = s;
  if (!Array.isArray(labels) || !Array.isArray(values) || labels.length !== values.length || values.length < 2 || values.length > 30) return null;
  if (!values.every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
  return { type: s.type, title, labels: labels.map((x) => String(x).slice(0, 24)), values, unit: typeof s.unit === 'string' ? s.unit.slice(0, 6) : '' };
}

/** A line without its bold and italic marks, for quoting. */
export const plainText = (text) => parseInline(text).map((r) => r.text).join('');

export function parseMarkdown(source) {
  const lines = String(source || '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let para = [];
  const flush = () => { if (para.length) { blocks.push({ type: 'p', text: para.join(' ') }); para = []; } };
  const addItem = (type, text) => {
    const last = blocks[blocks.length - 1];
    if (!para.length && last && last.type === type) last.items.push(text); else { flush(); blocks.push({ type, items: [text] }); }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const t = line.trim();
    let m;
    if (!t) { flush(); continue; }
    if (t.startsWith('```')) {
      flush();
      const kind = t.slice(3).trim().toLowerCase();
      const body = [];
      for (i += 1; i < lines.length && !lines[i].trim().startsWith('```'); i += 1) body.push(lines[i]);
      if (kind === 'chart') {
        const spec = chartSpec(body.join('\n'));
        blocks.push(spec ? { type: 'chart', spec } : { type: 'p', text: '_A chart could not be drawn. Ask me to try again._' });
      } else if (body.length) blocks.push({ type: 'p', text: body.join(' ') });
      continue;
    }
    if (isTableLine(line) && i + 1 < lines.length && isDivider(lines[i + 1])) {
      flush();
      const header = cells(line);
      const rows = [];
      for (i += 2; i < lines.length && isTableLine(lines[i]); i += 1) {
        const row = cells(lines[i]);
        rows.push(header.map((_, k) => row[k] || ''));
      }
      i -= 1;
      blocks.push({ type: 'table', header, rows });
    } else if ((m = /^#{1,6}\s+(.*)$/.exec(t))) { flush(); blocks.push({ type: 'heading', text: m[1] }); }
    else if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) { flush(); blocks.push({ type: 'rule' }); }
    else if (t.startsWith('>')) {
      flush();
      const quoted = [];
      for (; i < lines.length && lines[i].trim().startsWith('>'); i += 1) quoted.push(lines[i].trim().replace(/^>\s?/, ''));
      i -= 1;
      const tag = /^\[!(\w+)\]\s*(.*)$/.exec(quoted[0] || '');
      const body = tag ? quoted.slice(1) : quoted;
      blocks.push({
        type: 'callout',
        tone: tag && /warn|danger|caution|breach/i.test(tag[1]) ? 'warning' : 'info',
        title: tag ? tag[2] : '',
        blocks: parseMarkdown(body.join('\n')),
      });
    } else if ((m = /^[-*•]\s+(.*)$/.exec(t))) addItem('bullets', m[1]);
    else if ((m = /^\d{1,2}[.)]\s+(.*)$/.exec(t))) addItem('steps', m[1]);
    else {
      const last = blocks[blocks.length - 1];
      // An indented line belongs to the list item above it.
      if (!para.length && /^\s{2,}/.test(line) && last && (last.type === 'bullets' || last.type === 'steps')) last.items[last.items.length - 1] += ` ${t}`;
      else para.push(t);
    }
  }
  flush();
  return blocks;
}

/** Splits a line into plain, bold and italic runs. */
export function parseInline(text) {
  const out = [];
  const re = /\*\*(.+?)\*\*|__(.+?)__|(?<![\w*])\*(?!\s)([^*]+?)\*(?!\w)|(?<!\w)_(?!\s)([^_]+?)_(?!\w)|`([^`]+)`/g;
  let at = 0; let m;
  const s = String(text || '');
  while ((m = re.exec(s))) {
    if (m.index > at) out.push({ text: s.slice(at, m.index) });
    if (m[1] || m[2]) out.push({ text: m[1] || m[2], bold: true });
    else if (m[3] || m[4]) out.push({ text: m[3] || m[4], italic: true });
    else out.push({ text: m[5] });
    at = re.lastIndex;
  }
  if (at < s.length) out.push({ text: s.slice(at) });
  return out;
}
