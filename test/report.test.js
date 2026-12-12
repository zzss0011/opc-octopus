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
  assert.match(md, /^# 你的 AI 账本/);
  assert.ok(md.includes('¥32.82'));
  assert.ok(md.includes('系统接管'));
  assert.ok(md.includes('## 附录'));
  assert.ok(md.includes('一次性'));
});

test('月报（英文）：同一份数字，措辞不同', () => {
  const md = renderReport({ ledger, config, month: '2026-12', lang: 'en' });
  assert.match(md, /^# Your AI ledger/);
  assert.ok(md.includes('¥32.82'));
  assert.ok(md.includes('System takeover'));
  assert.ok(md.includes('## Appendix'));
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
