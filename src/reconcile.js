/**
 * 对账：账本 vs 供应商账单。
 *
 * 目标不是「假装一分不差」，而是把差异**定位到某个维度、某一天**，
 * 并明确告诉人：这部分差异需要解释，那部分差异可以忽略。
 */

import { parseCsv, pick, num, day } from './csv.js';
import { aggregate, UNASSIGNED } from './ledger.js';
import { splitByClass } from './ledger.js';

export const DEFAULT_TOLERANCE = 0.005; // 相对误差允许 0.5%
export const MIN_TOLERANCE = 0.01; // 绝对误差下限 ¥0.01

const FIELDS = {
  date: ['date', '日期'],
  product: ['product', '产品线', '产品', 'project'],
  model: ['model', '模型'],
  calls: ['calls', '请求数', '调用数', 'requests'],
  input: ['input', 'input_tokens', '输入', 'prompt_tokens'],
  output: ['output', 'output_tokens', '输出', 'completion_tokens'],
  cacheRead: ['cacheread', 'cache_read', 'cache_hit', '缓存命中'],
  cost: ['cost', 'costcny', 'cny', '金额', '成本', 'amount'],
};

/** 把一张账单 CSV 读成行 */
export function parseInvoice(text) {
  const { header, rows } = parseCsv(text);
  const idx = {};
  for (const [key, names] of Object.entries(FIELDS)) idx[key] = pick(header, names);
  if (idx.cost < 0) throw new Error('账单缺少金额列（cost / 金额 / 成本）');
  if (idx.date < 0) throw new Error('账单缺少日期列（date / 日期）');

  return rows.map((row, n) => {
    const product = idx.product >= 0 && row[idx.product] ? row[idx.product] : UNASSIGNED;
    const model = idx.model >= 0 && row[idx.model] ? row[idx.model] : '';
    return {
      line: n + 2,
      date: day(row[idx.date], `第 ${n + 2} 行日期`),
      product,
      model,
      calls: idx.calls >= 0 ? num(row[idx.calls], `第 ${n + 2} 行 calls`) : 0,
      input: idx.input >= 0 ? num(row[idx.input], `第 ${n + 2} 行 input`) : 0,
      output: idx.output >= 0 ? num(row[idx.output], `第 ${n + 2} 行 output`) : 0,
      cacheRead: idx.cacheRead >= 0 ? num(row[idx.cacheRead], `第 ${n + 2} 行 cacheRead`) : 0,
      cost: num(row[idx.cost], `第 ${n + 2} 行金额`),
    };
  });
}

const sum = (list, key) => list.reduce((a, r) => a + (r[key] || 0), 0);
const groupBy = (list, key) => {
  const map = new Map();
  for (const item of list) {
    const k = item[key];
    map.set(k, [...(map.get(k) || []), item]);
  }
  return map;
};

/**
 * 对账主函数。
 * @param {object} ledger 账本
 * @param {object[]} invoice parseInvoice 的输出
 * @param {{month?: string, tolerance?: number}} options
 */
export function reconcile(ledger, invoice, options = {}) {
  const tolerance = options.tolerance ?? DEFAULT_TOLERANCE;
  const months = [...new Set(invoice.map(r => r.date.slice(0, 7)))];
  const month = options.month || (months.length === 1 ? months[0] : null);
  const rows = month ? invoice.filter(r => r.date.startsWith(month)) : invoice;

  const agg = aggregate(ledger, month);
  const ledgerTotal = agg.totals.cost;
  const invoiceTotal = sum(rows, 'cost');
  const diff = invoiceTotal - ledgerTotal;
  const allowed = Math.max(MIN_TOLERANCE, Math.abs(invoiceTotal) * tolerance);

  const checks = [];
  checks.push({
    name: '总额',
    ok: Math.abs(diff) <= allowed,
    detail: `账本 ¥${ledgerTotal.toFixed(4)} vs 账单 ¥${invoiceTotal.toFixed(4)}，差异 ¥${diff.toFixed(4)}（允许 ±¥${allowed.toFixed(2)}）`,
  });

  // 逐日
  const byDate = [];
  const ledgerDays = new Map(agg.days.map(d => [d.date, d.cost]));
  const invoiceDays = groupBy(rows, 'date');
  for (const date of [...new Set([...ledgerDays.keys(), ...invoiceDays.keys()])].sort()) {
    const l = ledgerDays.get(date) || 0;
    const i = sum(invoiceDays.get(date) || [], 'cost');
    const d = i - l;
    byDate.push({ date, ledger: l, invoice: i, diff: d, ok: Math.abs(d) <= allowed });
  }
  const badDays = byDate.filter(d => !d.ok);
  checks.push({
    name: '逐日',
    ok: badDays.length === 0,
    detail: badDays.length
      ? `${badDays.length} 天对不上：${badDays.slice(0, 5).map(d => `${d.date} 差 ¥${d.diff.toFixed(2)}`).join('，')}`
      : `${byDate.length} 天全部一致`,
  });

  // 产品线维度（账单里带了 product 才比）
  const hasProduct = rows.some(r => r.product !== UNASSIGNED);
  const byProduct = [];
  if (hasProduct) {
    const ledgerProducts = new Map(agg.products.map(p => [p.product, p.cost]));
    const invoiceProducts = groupBy(rows, 'product');
    for (const product of [...new Set([...ledgerProducts.keys(), ...invoiceProducts.keys()])].sort()) {
      const l = ledgerProducts.get(product) || 0;
      const i = sum(invoiceProducts.get(product) || [], 'cost');
      byProduct.push({ product, ledger: l, invoice: i, diff: i - l });
    }
    checks.push({
      name: '产品线',
      ok: byProduct.every(p => Math.abs(p.diff) <= allowed),
      detail: byProduct.every(p => Math.abs(p.diff) <= allowed) ? '各产品线一致' : '存在产品线级差异',
    });
  } else {
    checks.push({ name: '产品线', ok: true, detail: '账单未提供产品线列，跳过' });
  }

  // 覆盖度：账本有账单没有的日期（可能是账单只导出了部分）
  const missing = agg.days.filter(d => !invoiceDays.has(d.date)).map(d => d.date);
  checks.push({
    name: '覆盖',
    ok: missing.length === 0,
    detail: missing.length ? `账单缺少 ${missing.length} 天：${missing.slice(0, 5).join('，')}` : '账本与账单日期覆盖一致',
  });

  const balanced = checks.filter(c => c.name !== '覆盖').every(c => c.ok);
  return {
    month,
    currency: ledger.currency || 'CNY',
    tolerance,
    allowed,
    totals: { ledger: ledgerTotal, invoice: invoiceTotal, diff },
    balanced,
    checks,
    byDate,
    byProduct,
    missingDates: missing,
    rows: rows.length,
    split: splitByClass(agg, { products: {} }),
  };
}

/** 给人看的一句话结论 */
export function reconcileSummary(result) {
  if (result.rows === 0) return '账单里没有当月数据，无法对账。';
  const { totals } = result;
  if (result.balanced) {
    return `对得上：账本 ¥${totals.ledger.toFixed(2)}，账单 ¥${totals.invoice.toFixed(2)}，差异 ¥${totals.diff.toFixed(2)}。`;
  }
  return `对不上：账本 ¥${totals.ledger.toFixed(2)}，账单 ¥${totals.invoice.toFixed(2)}，差异 ¥${totals.diff.toFixed(2)}——按下面逐项看是哪种差异。`;
}
