// Voice typing: a recording goes to Groq's speech-to-text and the words come back; bad requests are refused clearly.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { loadConfig } from '../libs/config/index.js';
import { createLogger } from '../libs/logger/index.js';
import { createBus } from '../services/market-ingestor/src/publish.js';
import { createNewsSource } from '../services/news/src/routes.js';
import { createAiRouter } from '../services/ai-gateway/src/router.js';
import { createQuota } from '../services/ai-gateway/src/quota.js';
import { prepareAudio, VoiceError } from '../services/ai-gateway/src/transcribe.js';
import { buildApp } from '../gateway/src/app.js';

const AUDIO = Buffer.from('not really audio, the fake Groq does not listen').toString('base64');

test('prepareAudio accepts phone and browser recordings and refuses the rest', () => {
  assert.equal(prepareAudio({ audio: AUDIO, mime: 'audio/mp4' }).ext, 'm4a');
  assert.equal(prepareAudio({ audio: AUDIO, mime: 'audio/webm;codecs=opus' }).ext, 'webm');
  assert.equal(prepareAudio({ audio: AUDIO, mime: 'audio/mp4', language: 'EN' }).language, 'en');
  assert.equal(prepareAudio({ audio: AUDIO, mime: 'audio/mp4', language: 'not a code' }).language, '');
  assert.throws(() => prepareAudio({ mime: 'audio/mp4' }), (e) => e instanceof VoiceError && e.status === 400);
  assert.throws(() => prepareAudio({ audio: AUDIO, mime: 'text/plain' }), (e) => e instanceof VoiceError && e.status === 415);
  assert.throws(() => prepareAudio({ audio: Buffer.alloc(11 * 1024 * 1024).toString('base64'), mime: 'audio/mp4' }), (e) => e instanceof VoiceError && e.status === 413);
});

// ---- through the real HTTP route, with a fake Groq that records what it receives ----
let groq, app, base, groqMode = 'ok'; const seen = [];
const logger = createLogger('test', 'error');
const start = async (env) => {
  const config = loadConfig({ GROQ_BASE_URL: `http://127.0.0.1:${groq.address().port}`, RATE_LIMIT_PER_MINUTE: '1000', ...env });
  const a = await buildApp({ config, providers: {}, bus: createBus(), ingestor: { health: () => ({}) }, newsSource: createNewsSource(config, logger), router: createAiRouter(config.ai), quota: createQuota({ dailyLimit: 50 }), logger });
  await a.listen({ port: 0, host: '127.0.0.1' });
  return a;
};
before(async () => {
  groq = http.createServer((req, res) => {
    const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => {
      seen.push({ url: req.url, auth: req.headers.authorization, type: req.headers['content-type'], body: Buffer.concat(chunks).toString('latin1') });
      res.setHeader('content-type', 'application/json');
      if (groqMode === 'busy') { res.statusCode = 429; return res.end('{"error":"rate"}'); }
      res.end(JSON.stringify({ text: '  Buy gold on the retest.  ' }));
    });
  });
  await new Promise((r) => groq.listen(0, r));
  app = await start({ GROQ_API_KEY: 'gsk_test', GROQ_STT_MODEL: 'whisper-test' });
  base = `http://127.0.0.1:${app.server.address().port}`;
});
after(async () => { await app.close(); groq.close(); });
const post = (body, url = base) => fetch(`${url}/v1/ai/transcribe`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('a recording is sent to Groq with the key and model, and the words come back trimmed', async () => {
  seen.length = 0; groqMode = 'ok';
  const res = await post({ audio: AUDIO, mime: 'audio/mp4' });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { text: 'Buy gold on the retest.' });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, '/audio/transcriptions');
  assert.equal(seen[0].auth, 'Bearer gsk_test');
  assert.match(seen[0].type, /^multipart\/form-data/);
  assert.match(seen[0].body, /whisper-test/);
  assert.match(seen[0].body, /filename="voice\.m4a"/);
});

test('bad recordings are refused before anything is sent to Groq', async () => {
  seen.length = 0;
  assert.equal((await post({ mime: 'audio/mp4' })).status, 400);
  assert.equal((await post({ audio: AUDIO, mime: 'text/plain' })).status, 415);
  assert.equal(seen.length, 0);
});

test('Groq being busy comes back as 429 with a plain message', async () => {
  groqMode = 'busy';
  const res = await post({ audio: AUDIO, mime: 'audio/mp4' });
  assert.equal(res.status, 429);
  assert.match((await res.json()).message, /busy/i);
  groqMode = 'ok';
});

test('without a Groq key the route says voice typing is not set up', async () => {
  const bare = await start({});
  const res = await post({ audio: AUDIO, mime: 'audio/mp4' }, `http://127.0.0.1:${bare.server.address().port}`);
  assert.equal(res.status, 424);
  assert.match((await res.json()).message, /not set up/i);
  await bare.close();
});