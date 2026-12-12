import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadLedger, aggregate, splitByClass, daysLeft, validateLedger, emptyLedger } from '../src/ledger.js';
import { loadConfig } from '../src/config.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const ledgerFile = path.join(here, '..', 'examples', 'sample-ledger.json');
const configFile = path.join(here, '..', 'examples', 'sample-config.json');

const ledger = loadLedger(ledgerFile);
const config = loadConfig(configFile);

test('样例账本能通过校验', () => {
  assert.doesNotThrow(() => validateLedger(ledger, ledgerFile));
});

test('聚合：天数、会话数、总额', () => {
  const agg = aggregate(ledger, '2026-12');
  assert.equal(agg.nDays, 4);
  assert.equal(agg.sessionCount, 16);
  assert.ok(Math.abs(agg.totals.cost - 32.823) < 1e-3);
  assert.equal(agg.totals.calls, 3545);
  assert.equal(agg.firstDate, '2026-12-09');
  assert.equal(agg.lastDate, '2026-12-12');
});

test('聚合：日汇总 = 会话之和（对账口径）', () => {
  for (const day of Object.values(ledger.days)) {
    const sum = day.sessions.reduce((a, s) => a + s.cost, 0);
    assert.ok(Math.abs(sum - day.cost) < 1e-5, `day ${day.date || ''} 对不上`);
  }
});

test('缓存占比与单位成本', () => {
  const agg = aggregate(ledger, '2026-12');
  assert.ok(agg.cacheRatio > 0.97 && agg.cacheRatio < 0.99);
  assert.ok(Math.abs(agg.unitCost - agg.totals.cost / agg.totals.calls) < 1e-9);
});

test('一次性 / 日常拆分', () => {
  const agg = aggregate(ledger, '2026-12');
  const split = splitByClass(agg, config);
  assert.ok(split.oneoffCost > split.recurringCost);
  assert.ok(Math.abs(split.oneoffCost + split.recurringCost - agg.totals.cost) < 1e-4);
  const ids = split.oneoff.map(p => p.product);
  assert.ok(ids.includes('sys'));
});

test('余额 → 还能撑几天', () => {
  const agg = aggregate(ledger, '2026-12');
  const left = daysLeft(ledger, agg);
  assert.ok(Math.abs(left - ledger.balance.amount / agg.avgDayCost) < 1e-9);
  assert.ok(left > 20 && left < 30);
});

test('空账本不崩', () => {
  const agg = aggregate(emptyLedger(), '2026-12');
  assert.equal(agg.nDays, 0);
  assert.equal(agg.totals.cost, 0);
});
