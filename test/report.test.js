import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadLedger } from '../src/ledger.js';
import { loadConfig } from '../src/config.js';
import { renderReport } from '../src/report.js';
import { status, formatStatus } from '../src/status.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const ledger = loadLedger(path.join(here, '..', 'examples', 'sample-ledger.json'));
const config = loadConfig(path.join(here, '..', 'examples', 'sample-config.json'));

test('月报（中文）：包含总额、产品线、附录', () => {
  const md = renderReport({ ledger, config, month: '2026-12' });
  assert.match(md, /^# 2026-12 的账/);
  assert.ok(md.includes('¥32.82'));
  assert.ok(md.includes('系统接管'));
  assert.ok(md.includes('## 附录：口径与假设'));
  assert.ok(md.includes('一次性'));
});

test('月报（英文）：同一份数字，措辞不同', () => {
  const md = renderReport({ ledger, config, month: '2026-12', lang: 'en' });
  assert.match(md, /^# The ledger for 2026-12/);
  assert.ok(md.includes('¥32.82'));
  assert.ok(md.includes('System takeover'));
  assert.ok(md.includes('## Appendix: definitions and assumptions'));
  assert.ok(!md.includes('系统接管'));
});

test('月报：同输入同输出（纯函数）', () => {
  const a = renderReport({ ledger, config, month: '2026-12' });
  const b = renderReport({ ledger, config, month: '2026-12' });
  assert.equal(a, b);
});

test('月报：没有记录的月份给提示而不是崩', () => {
  const md = renderReport({ ledger, config, month: '1999-01' });
  assert.ok(md.includes('没有记录'));
});

test('status：今天、本月、余额', () => {
  const s = status({ ledger, config, today: '2026-12-12' });
  assert.equal(s.date, '2026-12-12');
  assert.ok(s.todayCost > 5 && s.todayCost < 6);
  assert.ok(s.monthCost > 32 && s.monthCost < 33);
  assert.ok(s.daysLeft > 20);
  assert.equal(s.warnings.length, 0);
});

test('status：超线时告警，且中英文都有', () => {
  const s = status({ ledger, config, today: '2026-12-12', lang: 'en' });
  const tight = status({
    ledger: { ...ledger, balance: { amount: 10, date: '2026-12-12' } },
    config,
    today: '2026-12-12',
    lang: 'en',
  });
  assert.ok(tight.warnings.some(w => w.includes('runway')));
  assert.equal(typeof formatStatus(s), 'string');
});

test('status 文本中英不同', () => {
  const zh = formatStatus(status({ ledger, config, today: '2026-12-12' }));
  const en = formatStatus(status({ ledger, config, today: '2026-12-12', lang: 'en' }));
  assert.ok(zh.includes('今天'));
  assert.ok(en.includes('today'));
});

test('v0.2：报里默认不出现真实会话 ID，--verbose 才出现', () => {
  const plain = renderReport({ ledger, config, month: '2026-12' });
  assert.ok(plain.includes('S01'));
  assert.ok(!plain.includes('session-'));
  const verbose = renderReport({ ledger, config, month: '2026-12', verbose: true });
  assert.ok(verbose.includes('S01 ='));
});

test('v0.2：低于 ¥1 的金额不外推月化', () => {
  const tiny = {
    version: 1,
    currency: 'CNY',
    balance: null,
    days: {
      '2026-12-01': { date: '2026-12-01', cost: 0.3, calls: 3, input: 10, output: 5, cacheRead: 0, sessions: [{ id: 'x', product: 'unassigned', cost: 0.3, calls: 3 }] },
      '2026-12-02': { date: '2026-12-02', cost: 0.3, calls: 3, input: 10, output: 5, cacheRead: 0, sessions: [{ id: 'x', product: 'unassigned', cost: 0.3, calls: 3 }] },
      '2026-12-03': { date: '2026-12-03', cost: 0.3, calls: 3, input: 10, output: 5, cacheRead: 0, sessions: [{ id: 'x', product: 'unassigned', cost: 0.3, calls: 3 }] },
    },
  };
  const md = renderReport({ ledger: tiny, config, month: '2026-12' });
  assert.ok(md.includes('< ¥1'));
  assert.ok(!md.includes('约 ¥9'));
});

test('v0.2：决策规则三行齐全', () => {
  const md = renderReport({ ledger, config, month: '2026-12' });
  assert.ok(md.includes('接管'));
  assert.ok(md.includes('日常'));
  assert.ok(md.includes('余额'));
});
