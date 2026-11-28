// The AI router falls back to the next provider and benches one that is out of tokens.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAiRouter, buildProviders, benchFor } from '../services/ai-gateway/src/router.js';
import { loadConfig } from '../libs/config/index.js';

const err = (status, msg = `http ${status}`) => Object.assign(new Error(msg), { status });
const fake = (name, impl) => { const p = { name, enabled: true, calls: 0, async chat(i) { p.calls++; return impl(i, p.calls); } }; return p; };
const input = { system: 'sys', messages: [{ role: 'user', text: 'hi' }] };

test('falls back to the backup when the main provider is out of tokens', async () => {
  const main = fake('OpenRouter 1', () => { throw err(429); });
  const backup = fake('OpenRouter 2', () => 'from backup');
  let t = 1_000_000;
  const r = createAiRouter({}, [main, backup], { now: () => t });
  assert.deepEqual(await r.chat(input), { reply: 'from backup', provider: 'OpenRouter 2' });
  // Benched: the next message goes straight to the backup.
  await r.chat(input);
  assert.equal(main.calls, 1);
  assert.ok(r.status().find((s) => s.name === 'OpenRouter 1').benchedUntil);
  // After the bench time the main provider is tried again.
  t += 11 * 60_000;
  await r.chat(input);
  assert.equal(main.calls, 2);
});

test('an empty reply or a timeout also falls through, without benching', async () => {
  const empty = fake('OpenRouter 1', () => '   ');
  const down = fake('OpenRouter 2', () => { throw err(undefined, 'timeout'); });
  const ok = fake('OpenRouter 3', () => 'hello');
  const r = createAiRouter({}, [empty, down, ok]);
  assert.equal((await r.chat(input)).provider, 'OpenRouter 3');
  assert.ok(r.status().every((s) => !s.benchedUntil));
});

test('benched providers are still tried last if everything else fails', async () => {
  let n = 0;
  const main = fake('OpenRouter 1', () => { n++; if (n === 1) throw err(429); return 'recovered'; });
  const backup = fake('OpenRouter 2', () => { throw err(500); });
  const r = createAiRouter({}, [main, backup]);
  await assert.rejects(() => r.chat(input), /All OpenRouter keys failed/);   // 1: 429, 2: 500
  assert.equal((await r.chat(input)).reply, 'recovered');                // 2 first, then benched 1
});

test('OpenRouter slots come from the environment, in number order', () => {
  const c = loadConfig({ OPENROUTER_API_KEY_3: 'c', OPENROUTER_API_KEY: 'a', OPENROUTER_API_KEY_2: 'b', OPENROUTER_MODEL_2: 'm2' });
  const names = buildProviders(c.ai).filter((p) => p.enabled).map((p) => p.name);
  assert.deepEqual(names, ['OpenRouter 1', 'OpenRouter 2', 'OpenRouter 3']);
  assert.deepEqual(c.ai.openRouters.map((x) => x.model), ['openrouter/free', 'm2', 'openrouter/free']);
  assert.deepEqual(loadConfig({}).ai.openRouters, []);
  assert.equal(benchFor(err(402)), 10 * 60_000);
  assert.equal(benchFor(err(500)), 0);
});
