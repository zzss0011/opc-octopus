/**
 * 通用 CSV 导入：把任何一张「日期 + 金额」的表变成账本。
 *
 * 这是 v0.2 新增的入口：除了 DSH cost-meter，任何能导出计的费系统都能进来。
 * 每行可以带产品线与会话代号；没有会话代号时按行合成一个虚拟会话。
 */

import { parseCsv, pick, num, day } from './csv.js';
import { emptyLedger, LEDGER_VERSION, saveLedger } from './ledger.js';

const FIELDS = {
  date: ['date', '日期'],
  product: ['product', '产品线', '产品', 'project'],
  session: ['session', '会话', 'sessionid'],
  model: ['model', '模型', 'provider'],
  calls: ['calls', '请求数', '调用数', 'requests'],
  input: ['input', 'input_tokens', '输入', 'prompt_tokens'],
  output: ['output', 'output_tokens', '输出', 'completion_tokens'],
  cacheRead: ['cacheread', 'cache_read', 'cache_hit', '缓存命中'],
  cost: ['cost', 'costcny', 'cny', '金额', '成本', 'amount'],
};

/** 读 CSV 为账本行 */
export function parseLedgerCsv(text) {
  const { header, rows } = parseCsv(text);
  const idx = {};
  for (const [key, names] of Object.entries(FIELDS)) idx[key] = pick(header, names);
  if (idx.date < 0) throw new Error('CSV 缺少日期列（date / 日期）');
  if (idx.cost < 0) throw new Error('CSV 缺少金额列（cost / 金额 / 成本）');

  return rows.map((row, n) => {
    const at = `第 ${n + 2} 行`;
    const date = day(row[idx.date], `${at}日期`);
    const product = idx.product >= 0 && row[idx.product] ? row[idx.product] : undefined;
    const session = idx.session >= 0 && row[idx.session] ? row[idx.session] : `csv-${date}-${n + 1}`;
    return {
      date,
      session,
      product,
      model: idx.model >= 0 && row[idx.model] ? row[idx.model] : '',
      calls: idx.calls >= 0 ? num(row[idx.calls], `${at} calls`) : 0,
      input: idx.input >= 0 ? num(row[idx.input], `${at} input`) : 0,
      output: idx.output >= 0 ? num(row[idx.output], `${at} output`) : 0,
      cacheRead: idx.cacheRead >= 0 ? num(row[idx.cacheRead], `${at} cacheRead`) : 0,
      cost: num(row[idx.cost], `${at}金额`),
    };
  });
}

/**
 * 把 CSV 行并进账本。同一 (date, session) 累加，不会重复计。
 * @param {object} ledger 目标账本
 * @param {object[]} rows parseLedgerCsv 输出
 * @param {(session: string) => string} [attribute] 会话 → 产品线的归因函数
 */
export function mergeRows(ledger, rows, attribute) {
  const next = {
    ...ledger,
    version: LEDGER_VERSION,
    days: { ...ledger.days },
  };
  let added = 0;
  let updated = 0;

  for (const row of rows) {
    const product = row.product || (attribute ? attribute(row.session) : 'unassigned');
    const day = next.days[row.date] || {
      date: row.date, cost: 0, calls: 0, input: 0, output: 0, cacheRead: 0, sessions: [],
    };
    const sessions = [...day.sessions];
    const at = sessions.findIndex(s => s.id === row.session);
    const base = at >= 0
      ? sessions[at]
      : { id: row.session, product, cost: 0, calls: 0, input: 0, output: 0, cacheRead: 0 };
    const merged = {
      ...base,
      product,
      cost: (base.cost || 0) + row.cost,
      calls: (base.calls || 0) + row.calls,
      input: (base.input || 0) + row.input,
      output: (base.output || 0) + row.output,
      cacheRead: (base.cacheRead || 0) + row.cacheRead,
    };
    if (at >= 0) sessions[at] = merged;
    else sessions.push(merged);
    if (at >= 0) updated += 1;
    else added += 1;

    const totals = { cost: 0, calls: 0, input: 0, output: 0, cacheRead: 0 };
    for (const s of sessions) {
      totals.cost += s.cost || 0;
      totals.calls += s.calls || 0;
      totals.input += s.input || 0;
      totals.output += s.output || 0;
      totals.cacheRead += s.cacheRead || 0;
    }
    next.days[row.date] = { ...day, ...totals, date: row.date, sessions };
  }

  return { ledger: next, added, updated };
}

/** 从 CSV 直接建一个新账本并落盘 */
export function importCsvFile(file, csvText, { balance } = {}) {
  const rows = parseLedgerCsv(csvText);
  const base = emptyLedger();
  const { ledger } = mergeRows(base, rows);
  if (balance && typeof balance.amount === 'number') {
    ledger.balance = { amount: balance.amount, date: balance.date || rows[0]?.date };
  }
  saveLedger(file, ledger);
  return { ledger, rows: rows.length };
}
