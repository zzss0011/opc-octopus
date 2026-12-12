/**
 * OPC 账本内核：数据结构、聚合与口径计算。
 *
 * 账本只回答三个问题：花了多少、花在哪个产品线、还能撑几天。
 * 所有金额一律用「原始精度」存储，只在展示层取整——避免对账时被四舍五入吃掉差异。
 */

import fs from 'node:fs';
import path from 'node:path';

export const LEDGER_VERSION = 1;
export const UNASSIGNED = 'unassigned';

/** 空账本 */
export function emptyLedger(currency = 'CNY') {
  return { version: LEDGER_VERSION, currency, balance: null, days: {} };
}

export function loadLedger(file) {
  const raw = fs.readFileSync(file, 'utf8');
  const ledger = JSON.parse(raw);
  validateLedger(ledger, file);
  return ledger;
}

export function saveLedger(file, ledger) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(ledger, null, 2) + '\n', 'utf8');
}

export function validateLedger(ledger, file = 'ledger') {
  const fail = msg => {
    throw new Error(`账本格式不对（${file}）：${msg}`);
  };
  if (!ledger || typeof ledger !== 'object') fail('不是一个对象');
  if (ledger.version !== LEDGER_VERSION) fail(`version 应为 ${LEDGER_VERSION}，实际 ${ledger.version}`);
  if (!ledger.days || typeof ledger.days !== 'object') fail('缺少 days');
  for (const [date, day] of Object.entries(ledger.days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(`日期格式应为 YYYY-MM-DD：${date}`);
    if (typeof day.cost !== 'number') fail(`${date} 缺少 cost`);
    if (!Array.isArray(day.sessions)) fail(`${date} 缺少 sessions`);
  }
  return ledger;
}

/** 某个月（YYYY-MM）里有记录的所有日期，升序 */
export function monthDates(ledger, month) {
  return Object.keys(ledger.days)
    .filter(d => !month || d.startsWith(month))
    .sort();
}

/**
 * 聚合一个时间窗口的全部数字。
 * 返回结构是报表的唯一数据源——报表层不允许自己再算数。
 */
export function aggregate(ledger, month) {
  const dates = monthDates(ledger, month);
  const totals = { cost: 0, calls: 0, input: 0, output: 0, cacheRead: 0 };
  const byProduct = new Map();
  const sessions = new Map();
  const days = [];
  const products = new Set();

  for (const date of dates) {
    const day = ledger.days[date];
    const dayTotals = {
      cost: day.cost,
      calls: day.calls || 0,
      input: day.input || 0,
      output: day.output || 0,
      cacheRead: day.cacheRead || 0,
    };
    days.push({ date, ...dayTotals, sessions: day.sessions.length });

    for (const key of Object.keys(totals)) totals[key] += dayTotals[key];

    for (const s of day.sessions) {
      const product = s.product || UNASSIGNED;
      products.add(product);

      const p = byProduct.get(product) || {
        product, cost: 0, calls: 0, input: 0, output: 0, cacheRead: 0, sessions: new Set(),
      };
      p.cost += s.cost || 0;
      p.calls += s.calls || 0;
      p.input += s.input || 0;
      p.output += s.output || 0;
      p.cacheRead += s.cacheRead || 0;
      p.sessions.add(s.id);
      byProduct.set(product, p);

      const prior = sessions.get(s.id) || {
        id: s.id, product, cost: 0, calls: 0, input: 0, output: 0, cacheRead: 0, days: [],
      };
      prior.cost += s.cost || 0;
      prior.calls += s.calls || 0;
      prior.input += s.input || 0;
      prior.output += s.output || 0;
      prior.cacheRead += s.cacheRead || 0;
      if (!prior.days.includes(date)) prior.days.push(date);
      sessions.set(s.id, prior);
    }
  }

  const nDays = dates.length;
  const sessionList = [...sessions.values()].sort((a, b) => b.cost - a.cost);
  const productList = [...byProduct.values()]
    .map(p => ({ ...p, sessions: p.sessions.size }))
    .sort((a, b) => b.cost - a.cost);

  return {
    month: month || (dates.length ? dates[0].slice(0, 7) : null),
    dates,
    nDays,
    firstDate: dates[0] || null,
    lastDate: dates[dates.length - 1] || null,
    totals,
    avgDayCost: nDays ? totals.cost / nDays : 0,
    unitCost: totals.calls ? totals.cost / totals.calls : 0,
    cacheRatio: (totals.input + totals.cacheRead) ? totals.cacheRead / (totals.input + totals.cacheRead) : 0,
    products: productList,
    productIds: [...products],
    sessions: sessionList,
    sessionCount: sessionList.length,
    multiDaySessions: sessionList.filter(s => s.days.length > 1),
    days,
  };
}

/** 按配置里的 class 把产品线分成「一次性」和「经常性」两组 */
export function splitByClass(agg, config) {
  const group = { oneoff: [], recurring: [] };
  for (const p of agg.products) {
    const cls = config.products?.[p.product]?.class === 'oneoff' ? 'oneoff' : 'recurring';
    group[cls].push(p);
  }
  const sum = list => list.reduce((a, p) => a + p.cost, 0);
  return {
    oneoff: group.oneoff,
    recurring: group.recurring,
    oneoffCost: sum(group.oneoff),
    recurringCost: sum(group.recurring),
  };
}

/** 余额还能撑几天（按最近窗口的日均） */
export function daysLeft(ledger, agg) {
  const balance = ledger.balance?.amount;
  if (typeof balance !== 'number' || !agg.avgDayCost) return null;
  return balance / agg.avgDayCost;
}
