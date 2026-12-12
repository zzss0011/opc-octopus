import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { loadLedger, loadConfig } from '../src/index.js';
import { parseCsv, splitLine, num, day } from '../src/csv.js';
import { parseInvoice, reconcile, reconcileSummary } from '../src/reconcile.js';

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'opc-recon-'));

function ledgerOf() {
  return {
    version: 1,
    currency: 'CNY',
    balance: { amount: 100, date: '2026-12-12' },
    days: {
      '2026-12-09': {
        date: '2026-12-09', cost: 10, calls: 100, input: 1000, output: 500, cacheRead: 5000,
        sessions: [
          { id: 's-a', product: 'sys', cost: 8, calls: 80, input: 800, output: 400, cacheRead: 4000 },
          { id: 's-b', product: 'app', cost: 2, calls: 20, input: 200, output: 100, cacheRead: 1000 },
        ],
      },
      '2026-12-10': {
        date: '2026-12-10', cost: 6, calls: 60, input: 600, output: 300, cacheRead: 3000,
        sessions: [{ id: 's-a', product: 'sys', cost: 6, calls: 60, input: 600, output: 300, cacheRead: 3000 }],
      },
    },
  };
}

test('csv: 引号、逗号与 ¥ 金额', () => {
  assert.deepEqual(splitLine('a,"b,c",1'), ['a', 'b,c', '1']);
  assert.equal(num('¥1,234.50'), 1234.5);
  assert.equal(day('2026/12/9'), '2026-12-09');
  const { header, rows } = parseCsv('\uFEFFdate,cost\n# 注释\n2026-12-09,1.5\n');
  assert.deepEqual(header, ['date', 'cost']);
  assert.equal(rows.length, 1);
});

test('reconcile: 完全对得上时 balanced = true', () => {
  const csv = ['date,product,cost', '2026-12-09,sys,8', '2026-12-09,app,2', '2026-12-10,sys,6'].join('\n');
  const result = reconcile(ledgerOf(), parseInvoice(csv));
  assert.equal(result.balanced, true);
  assert.equal(result.month, '2026-12');
  assert.ok(Math.abs(result.totals.diff) < 1e-9);
  assert.equal(result.checks.find(c => c.name === '逐日').ok, true);
  assert.equal(result.checks.find(c => c.name === '产品线').ok, true);
  assert.match(reconcileSummary(result), /对得上/);
});

test('reconcile: 一天差 ¥5 → 定位到那天，且总判定失败', () => {
  const csv = ['date,product,cost', '2026-12-09,sys,8', '2026-12-09,app,2', '2026-12-10,sys,1'].join('\n');
  const result = reconcile(ledgerOf(), parseInvoice(csv));
  assert.equal(result.balanced, false);
  const bad = result.byDate.find(d => !d.ok);
  assert.equal(bad.date, '2026-12-10');
  assert.equal(bad.diff, -5);
  assert.match(reconcileSummary(result), /对不上/);
});

test('reconcile: 容差内的尾差不算错（0.4%）', () => {
  const csv = ['date,product,cost', '2026-12-09,sys,8.02', '2026-12-09,app,2', '2026-12-10,sys,6'].join('\n');
  const result = reconcile(ledgerOf(), parseInvoice(csv), { tolerance: 0.005 });
  assert.equal(result.balanced, true, `diff=${result.totals.diff}`);
});

test('reconcile: 账单缺产品线列时跳过产品线比对', () => {
  const csv = ['date,cost', '2026-12-09,10', '2026-12-10,6'].join('\n');
  const result = reconcile(ledgerOf(), parseInvoice(csv));
  assert.equal(result.balanced, true);
  assert.match(result.checks.find(c => c.name === '产品线').detail, /跳过/);
});

test('reconcile: 账单缺一天会报覆盖问题', () => {
  const csv = ['date,product,cost', '2026-12-09,sys,8', '2026-12-09,app,2'].join('\n');
  const result = reconcile(ledgerOf(), parseInvoice(csv));
  assert.equal(result.balanced, false);
  assert.deepEqual(result.missingDates, ['2026-12-10']);
});

test('reconcile: 中文表头也能读', () => {
  const csv = ['日期,产品线,金额', '2026-12-09,sys,8', '2026-12-10,sys,6'].join('\n');
  const result = reconcile(ledgerOf(), parseInvoice(csv), { month: '2026-12' });
  assert.equal(result.checks.find(c => c.name === '逐日').ok, false); // 09 少了 app 的 ¥2
});

test('reconcile: 读文件路径上的账本与配置不报错', () => {
  const dir = temp();
  const ledgerFile = path.join(dir, 'ledger.json');
  fs.writeFileSync(ledgerFile, JSON.stringify(ledgerOf()), 'utf8');
  assert.equal(loadLedger(ledgerFile).days['2026-12-09'].cost, 10);
  assert.throws(() => loadConfig(path.join(dir, 'nope.json')), /找不到配置文件/);
});
