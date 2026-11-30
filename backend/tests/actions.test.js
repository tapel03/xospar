// The mentor can propose risk changes; only well-formed ones reach the app.
import test from 'node:test';
import assert from 'node:assert/strict';
import { splitActions } from '../services/ai-gateway/src/actions.js';
import { analyticsOf } from '../services/journal/src/maths.js';

const reply = (o) => `Done.\n\`\`\`action\n${JSON.stringify(o)}\n\`\`\``;

test('"I risk 5% of my initial amount" becomes a risk card for the whole account', () => {
  const { text, actions } = splitActions(reply({ type: 'risk', scope: 'all', tradePct: 5, dailyPct: 3, base: 10000 }));
  assert.equal(text, 'Done.');
  assert.deepEqual(actions, [{ type: 'risk', scope: 'all', strategy: '', tradePct: 5, dailyPct: 3, base: 10000 }]);
});

test('a risk card for one strategy keeps only that strategy and its per-trade risk', () => {
  const { actions } = splitActions(reply({ type: 'risk', scope: 'strategy', strategy: 'London Breakout', tradePct: 2, dailyPct: 9, base: 500 }));
  assert.deepEqual(actions, [{ type: 'risk', scope: 'strategy', strategy: 'London Breakout', tradePct: 2, dailyPct: null, base: null }]);
});

test('two strategies with different risk give two cards', () => {
  const two = `${reply({ type: 'risk', scope: 'strategy', strategy: 'A', tradePct: 1 })}\n${reply({ type: 'risk', scope: 'strategy', strategy: 'B', tradePct: 3 })}`;
  assert.deepEqual(splitActions(two).actions.map((a) => [a.strategy, a.tradePct]), [['A', 1], ['B', 3]]);
});

test('nonsense risk is dropped, never passed to the app', () => {
  for (const bad of [
    { type: 'risk', scope: 'all' },                                     // nothing to set
    { type: 'risk', scope: 'all', tradePct: 0 },
    { type: 'risk', scope: 'all', tradePct: -2 },
    { type: 'risk', scope: 'all', tradePct: 80 },                       // far above any sane limit
    { type: 'risk', scope: 'all', tradePct: 'lots' },
    { type: 'risk', scope: 'strategy', tradePct: 2 },                   // which strategy?
  ]) assert.equal(splitActions(reply(bad)).actions.length, 0, JSON.stringify(bad));
});

test('analytics judge a trade by the limit it was placed under', () => {
  const trades = [{ id: 1, risk: 2, riskLimit: 2, pnl: 10, status: 'closed', closedAt: 1 }, { id: 2, risk: 2, pnl: -5, status: 'closed', closedAt: 2 }];
  // Global limit is 1%. Trade 1 had its own 2% limit, so it is within it; trade 2 is not.
  assert.equal(analyticsOf(trades, { maxRisk: 1 }).metrics.riskConsistency, '50%');
});
