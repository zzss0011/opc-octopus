import test from 'node:test';
import assert from 'node:assert/strict';

import { importDshLedger, verify, makeAnonymizer } from '../src/import-dsh.js';
import { emptyConfig } from '../src/config.js';

/** 构造一份 DSH cost-meter 风格的最小账本 */
function dshLedger({ dayCost = 10, sessionSum = 9.5 } = {}) {
  return {
    version: 3,
    balanceRef: { total: 123.45 },
    days: {
      '2026-12-01': {
        date: '2026-12-01',
        calls: 100,
        input: 1000,
        output: 200,
        cacheRead: 8000,
        cost: dayCost,
        costCny: dayCost,
        sessions: [
          { id: 'a', costCny: sessionSum, apiCostCny: sessionSum, calls: 100, input: 1000, output: 200, cacheRead: 8000 },
        ],
      },
    },
  };
}

test('导入：有会话明细时以会话之和为准（对账口径）', () => {
  const ledger = importDshLedger(dshLedger(), emptyConfig());
  assert.equal(ledger.days['2026-12-01'].cost, 9.5);
  assert.equal(ledger.days['2026-12-01'].sessions.length, 1);
});

test('导入：余额从 balanceRef 带过来', () => {
  const ledger = importDshLedger(dshLedger(), emptyConfig());
  assert.equal(ledger.balance.amount, 123.45);
});

test('导入：since / until 过滤', () => {
  const dsh = dshLedger();
  dsh.days['2026-11-01'] = { ...dsh.days['2026-12-01'], date: '2026-11-01' };
  const only = importDshLedger(dsh, emptyConfig(), { since: '2026-12-01' });
  assert.deepEqual(Object.keys(only.days), ['2026-12-01']);
});

test('导入：匿名化是稳定映射', () => {
  const anon = makeAnonymizer();
  assert.equal(anon('very-secret-id'), anon('very-secret-id'));
  assert.ok(anon('very-secret-id').startsWith('s'));
});

test('verify：对得上的账本没有告警', () => {
  const ledger = importDshLedger(dshLedger(), emptyConfig());
  assert.deepEqual(verify(ledger), []);
});

test('verify：被篡改的账本能被发现', () => {
  const ledger = importDshLedger(dshLedger(), emptyConfig());
  ledger.days['2026-12-01'].cost = 99;
  assert.ok(verify(ledger).length > 0);
});
