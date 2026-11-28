// The Twelve Data poller stays inside the plan's credits instead of using the day's allowance in half an hour.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCreditLedger, createTwelveData } from '../services/market-ingestor/src/adapters/twelvedata.js';
import { UpstreamError } from '../libs/http/index.js';

test('per-minute credits: polling stops at the plan and resumes when the minute is over', () => {
  let t = Date.UTC(2026, 10, 28, 10, 0, 0);
  const l = createCreditLedger({ perMinute: 8, perDay: 800, now: () => t });
  assert.equal(l.check(6).ok, true);           // polling may use 6 of the 8 (2 stay free for charts)
  l.spend(6);
  const g = l.check(2);
  assert.equal(g.ok, false); assert.equal(g.reason, 'minute');
  assert.ok(g.waitMs > 59000 && g.waitMs <= 61000);
  t += 61000;
  assert.equal(l.check(6).ok, true);
});

test('daily credits: polling keeps 30% back and waits for 00:00 UTC', () => {
  let t = Date.UTC(2026, 10, 28, 23, 0, 0);
  const l = createCreditLedger({ perMinute: 0, perDay: 800, now: () => t });
  l.spend(555);
  assert.equal(l.check(5).ok, true);           // 560 = 70% of 800
  l.spend(5);
  const g = l.check(1);
  assert.equal(g.ok, false); assert.equal(g.reason, 'day');
  assert.ok(g.waitMs <= 3600000 && g.waitMs > 3500000);
  t += 3600000 + 1000;                          // past midnight UTC
  assert.equal(l.check(1).ok, true);
  assert.equal(l.usage().usedToday, 0);
});

test('a paid plan (no daily cap) is never blocked by the day', () => {
  let t = Date.UTC(2026, 10, 28, 10, 0, 0);
  const l = createCreditLedger({ perMinute: 377, perDay: 0, now: () => t });
  for (let i = 0; i < 300; i += 1) { l.spend(300); t += 61000; }   // 90,000 credits in a day, never more than 300 a minute
  assert.equal(l.check(50).ok, true);
});

test('an error from Twelve Data pauses polling: a "day" message waits for the reset, a "minute" one for a minute', () => {
  let t = Date.UTC(2026, 10, 28, 10, 0, 0);
  const l = createCreditLedger({ perMinute: 8, perDay: 800, now: () => t });
  l.blocked('You have run out of API credits for the current minute.');
  assert.equal(l.check(1).reason, 'minute');
  t += 62000; assert.equal(l.check(1).ok, true);
  l.blocked('You have run out of API credits for the day.');
  assert.equal(l.check(1).reason, 'day');
});

test('the poller sends one chunk within the plan, says why it is waiting once, and does not hammer the API', async () => {
  const calls = [];
  const td = createTwelveData(
    { key: 'k', baseUrl: 'http://x', chunkSize: 8, pollIntervalMs: 10, creditsPerMinute: 8, creditsPerDay: 800 },
    { fetch: async (url) => { calls.push(new URL(url).searchParams.get('symbol')); return {}; } },
  );
  const errors = [], updates = [];
  const stop = td.startPolling({ getSymbols: () => ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], onUpdate: (q) => updates.push(q), onError: (e) => errors.push(e.message) });
  await new Promise((r) => setTimeout(r, 120));
  stop();
  assert.equal(calls.length, 1);                      // not one request every 10 ms
  assert.equal(calls[0], 'A,B,C,D,E,F');              // 6 symbols = 6 credits
  assert.equal(errors.length, 1);                     // reported once, not every cycle
  assert.match(errors[0], /per-minute credit limit/);
  assert.equal(td.usage().usedLastMinute, 6);
});

test('a real 429 from Twelve Data is passed on and pauses polling', async () => {
  const td = createTwelveData({ key: 'k', baseUrl: 'http://x', chunkSize: 8, pollIntervalMs: 10, creditsPerMinute: 8, creditsPerDay: 800 },
    { fetch: async () => ({ status: 'error', code: 429, message: 'You have run out of API credits for the current minute.' }) });
  await assert.rejects(() => td.fetchQuotes(['A']), (e) => e instanceof UpstreamError && e.status === 429);
  assert.equal(td.usage().pausedWhy, 'minute');
});
