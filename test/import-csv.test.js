import { test } from 'node:test';
import assert from 'node:assert/strict';

import { emptyLedger } from '../src/ledger.js';
import { parseLedgerCsv, mergeRows } from '../src/import-csv.js';
import { aggregate } from '../src/ledger.js';

const CSV = [
  'date,product,session,cost,calls,input,output,cacheRead',
  '2026-12-09,sys,chat-1,8.00,80,800,400,4000',
  '2026-12-09,app,chat-2,2.00,20,200,100,1000',
  '2026-12-10,sys,chat-1,6.00,60,600,300,3000',
].join('\n');

test('import-csv: 读表并生成行', () => {
  const rows = parseLedgerCsv(CSV);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].date, '2026-12-09');
  assert.equal(rows[0].product, 'sys');
  assert.equal(rows[0].cost, 8);
});

test('import-csv: 并入空账本后聚合正确', () => {
  const { ledger, added } = mergeRows(emptyLedger(), parseLedgerCsv(CSV));
  assert.equal(added, 3);
  const agg = aggregate(ledger, '2026-12');
  assert.equal(agg.totals.cost, 16);
  assert.equal(agg.totals.calls, 160);
  assert.equal(agg.products[0].product, 'sys');
  assert.equal(agg.products[0].cost, 14);
});

test('import-csv: 同一 (date, session) 累加而不是重复建行', () => {
  const rows = parseLedgerCsv(CSV);
  const first = mergeRows(emptyLedger(), rows.slice(0, 1));
  const second = mergeRows(first.ledger, rows.slice(0, 1));
  assert.equal(second.added, 0);
  assert.equal(second.updated, 1);
  const agg = aggregate(second.ledger, '2026-12');
  assert.equal(agg.totals.cost, 16);
  assert.equal(second.ledger.days['2026-12-09'].sessions.length, 1);
});

test('import-csv: 没有 product 列时按归因函数或 unassigned', () => {
  const csv = ['date,cost', '2026-12-09,3'].join('\n');
  const { ledger } = mergeRows(emptyLedger(), parseLedgerCsv(csv), () => 'fallback');
  assert.equal(ledger.days['2026-12-09'].sessions[0].product, 'fallback');
  const noAttr = mergeRows(emptyLedger(), parseLedgerCsv(csv));
  assert.equal(noAttr.ledger.days['2026-12-09'].sessions[0].product, 'unassigned');
});

test('import-csv: 中文表头', () => {
  const csv = ['日期,产品线,金额', '2026-12-09,sys,5'].join('\n');
  const rows = parseLedgerCsv(csv);
  assert.equal(rows[0].cost, 5);
  assert.equal(rows[0].product, 'sys');
});

test('import-csv: 行内错误带行号', () => {
  const csv = ['date,cost', '2026-12-09,abc'].join('\n');
  assert.throws(() => parseLedgerCsv(csv), /第 2 行/);
});
