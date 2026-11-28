// Photos, PDFs, Word and text files reach the model, and bad files are refused with a clear message.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { deflateRawSync } from 'node:zlib';
import { prepareAttachments, attachToLastMessage, kindOf } from '../services/ai-gateway/src/attachments.js';
import { loadConfig } from '../libs/config/index.js';
import { createLogger } from '../libs/logger/index.js';
import { createBus } from '../services/market-ingestor/src/publish.js';
import { createNewsSource } from '../services/news/src/routes.js';
import { createAiRouter } from '../services/ai-gateway/src/router.js';
import { createQuota } from '../services/ai-gateway/src/quota.js';
import { buildApp } from '../gateway/src/app.js';

const b64 = (s) => Buffer.from(s).toString('base64');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64').toString('base64');

// A minimal .docx (a zip with one stored/deflated document.xml) built by hand so no fixture file is needed.
function tinyDocx(text) {
  const files = {
    '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/document.xml': `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`,
  };
  const crc = (buf) => { let c, crcv = 0xffffffff; for (const b of buf) { c = (crcv ^ b) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcv = (crcv >>> 8) ^ c; } return (crcv ^ 0xffffffff) >>> 0; };
  const locals = [], central = []; let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content), comp = deflateRawSync(data), nm = Buffer.from(name), c = crc(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(c, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nm.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(c, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(offset, 42);
    locals.push(lh, nm, comp); central.push(ch, nm); offset += 30 + nm.length + comp.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(3, 8); end.writeUInt16LE(3, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

test('no attachments means nothing changes', async () => {
  assert.equal(await prepareAttachments(undefined), null);
  assert.equal(await prepareAttachments([]), null);
  const msgs = [{ role: 'user', text: 'hi' }];
  assert.equal(attachToLastMessage(msgs, null), msgs);
});

test('kinds are told apart by mime type or extension', () => {
  assert.equal(kindOf({ name: 'a.jpg', mime: 'image/jpeg' }), 'image');
  assert.equal(kindOf({ name: 'statement.pdf', mime: '' }), 'pdf');
  assert.equal(kindOf({ name: 'trades.csv', mime: 'text/csv' }), 'text');
  assert.equal(kindOf({ name: 'notes.docx', mime: '' }), 'docx');
  assert.equal(kindOf({ name: 'old.doc', mime: 'application/msword' }), 'doc');
  assert.equal(kindOf({ name: 'x.exe', mime: 'application/octet-stream' }), null);
});

test('text, image, pdf and docx all become content parts', async () => {
  const p = await prepareAttachments([
    { name: 'trades.csv', mime: 'text/csv', data: b64('pair,r\nEURUSD,1.5') },
    { name: 'chart.png', mime: 'image/png', data: `data:image/png;base64,${PNG}` },   // a data: URL prefix is tolerated
    { name: 'stmt.pdf', mime: 'application/pdf', data: b64('%PDF-1.4 fake') },
    { name: 'plan.docx', mime: '', data: tinyDocx('Risk one percent per trade').toString('base64') },
  ]);
  assert.equal(p.hasImages, true); assert.equal(p.hasPdf, true); assert.equal(p.count, 4);
  assert.match(p.parts[0].text, /Attached file: trades\.csv[\s\S]*EURUSD,1\.5/);
  assert.equal(p.parts.find((x) => x.type === 'image_url').image_url.url, `data:image/png;base64,${PNG}`);
  assert.equal(p.parts.find((x) => x.type === 'file').file.filename, 'stmt.pdf');
  assert.match(p.parts.at(-1).text, /Risk one percent per trade/);
  const [m] = attachToLastMessage([{ role: 'user', text: 'review these' }], p);
  assert.equal(m.parts[0].text, 'review these');
});

test('bad files are refused with a message the app can show', async () => {
  const bad = async (att, code, status) => await assert.rejects(() => prepareAttachments(att), (e) => e.code === code && e.status === status);
  await bad([{ name: 'a.exe', mime: 'application/octet-stream', data: b64('x') }], 'unsupported_file', 415);
  await bad([{ name: 'old.doc', mime: 'application/msword', data: b64('x') }], 'unsupported_file', 415);
  await bad([{ name: 'a.txt', mime: 'text/plain', data: '' }], 'bad_attachments', 400);
  await bad(Array.from({ length: 6 }, () => ({ name: 'a.txt', mime: 'text/plain', data: b64('x') })), 'too_many_files', 413);
  await bad([{ name: 'big.txt', mime: 'text/plain', data: Buffer.alloc(6 * 1024 * 1024 + 1, 97).toString('base64') }], 'file_too_large', 413);
  await bad('nope', 'bad_attachments', 400);
});

test('long text files are cut, not rejected', async () => {
  const p = await prepareAttachments([{ name: 'log.txt', mime: 'text/plain', data: b64('x'.repeat(50000)) }]);
  assert.match(p.parts[0].text, /was cut here/);
  assert.ok(p.parts[0].text.length < 21000);
});

// ---- through the real HTTP route, with a fake OpenRouter that records what it receives ----
let upstream, app, base; const seen = [];
before(async () => {
  upstream = http.createServer((req, res) => {
    let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => {
      seen.push(JSON.parse(body)); res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ choices: [{ message: { content: 'I read your file.' } }] }));
    });
  });
  await new Promise((r) => upstream.listen(0, r));
  const config = loadConfig({ OPENROUTER_API_KEY_1: 'k', OPENROUTER_MODEL: 'text-model', OPENROUTER_VISION_MODEL: 'vision-model', OPENROUTER_BASE_URL: `http://127.0.0.1:${upstream.address().port}`, AI_DAILY_QUOTA: '50', RATE_LIMIT_PER_MINUTE: '1000' });
  const logger = createLogger('test', 'error');
  app = await buildApp({ config, providers: {}, bus: createBus(), ingestor: { health: () => ({}) }, newsSource: createNewsSource(config, logger), router: createAiRouter(config.ai), quota: createQuota({ dailyLimit: 50 }), logger });
  await app.listen({ port: 0, host: '127.0.0.1' });
  base = `http://127.0.0.1:${app.server.address().port}`;
});
after(async () => { await app.close(); upstream.close(); });
const post = (body) => fetch(`${base}/v1/ai/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('POST /v1/ai/chat sends a photo to the vision model', async () => {
  seen.length = 0;
  const res = await post({ messages: [{ role: 'user', text: 'what is on this chart?' }], persona: 'market', attachments: [{ name: 'c.png', mime: 'image/png', data: PNG }] });
  assert.equal(res.status, 200); assert.equal((await res.json()).reply, 'I read your file.');
  assert.equal(seen[0].model, 'vision-model');
  const content = seen[0].messages.at(-1).content;
  assert.ok(Array.isArray(content));
  assert.equal(content[0].text, 'what is on this chart?');
  assert.ok(content.some((p) => p.type === 'image_url' && p.image_url.url.startsWith('data:image/png;base64,')));
});

test('POST /v1/ai/chat enables the PDF reader and keeps the normal model for documents', async () => {
  seen.length = 0;
  const res = await post({ messages: [{ role: 'user', text: 'summarise' }], attachments: [{ name: 's.pdf', mime: 'application/pdf', data: b64('%PDF-1.4') }] });
  assert.equal(res.status, 200);
  assert.equal(seen[0].model, 'text-model');
  assert.deepEqual(seen[0].plugins, [{ id: 'file-parser', pdf: { engine: 'pdf-text' } }]);
  assert.equal(seen[0].messages.at(-1).content.find((p) => p.type === 'file').file.filename, 's.pdf');
});

test('POST /v1/ai/chat accepts a body over 1 MB, and plain chat is unchanged', async () => {
  seen.length = 0;
  const big = Buffer.alloc(3 * 1024 * 1024, 97).toString('base64');
  assert.equal((await post({ messages: [{ role: 'user', text: 'read' }], attachments: [{ name: 'big.txt', mime: 'text/plain', data: big }] })).status, 200);
  seen.length = 0;
  await post({ messages: [{ role: 'user', text: 'hello' }] });
  assert.equal(seen[0].messages.at(-1).content, 'hello');   // still a plain string
  assert.equal(seen[0].plugins, undefined);
});

test('POST /v1/ai/chat explains a refused file', async () => {
  const res = await post({ messages: [{ role: 'user', text: 'x' }], attachments: [{ name: 'a.exe', mime: 'application/octet-stream', data: b64('x') }] });
  assert.equal(res.status, 415);
  assert.equal((await res.json()).error, 'unsupported_file');
});
