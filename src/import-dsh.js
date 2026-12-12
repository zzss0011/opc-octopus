/**
 * 从 DSH 工作台的 cost-meter 账本导入。
 *
 * DSH 账本的结构是：{ days: { "2026-12-09": { calls, input, output, cacheRead, cost, sessions[] } } }
 * 我们只做三件事：取数、归因、把会话 ID 换成匿名代号（可选）。
 * 金额不做任何换算——导入前是多少，导入后还是多少，否则就失去了"可反算"。
 */

import { emptyLedger } from './ledger.js';
import { attribute } from './config.js';

export const DSH_SOURCE = 'dsh-cost-meter';

/** 稳定匿名：同一个会话在每一天都映射到同一个代号 */
export function makeAnonymizer() {
  const map = new Map();
  return id => {
    if (!map.has(id)) map.set(id, `s${String(map.size + 1).padStart(2, '0')}`);
    return map.get(id);
  };
}

function dayCost(day) {
  if (typeof day.costCny === 'number') return day.costCny;
  let sum = 0;
  for (const v of Object.values(day.byProviderModel || {})) sum += v.costCny || 0;
  return sum;
}

/**
 * @param {object} dsh    DSH ledger.json 解析后的对象
 * @param {object} config OPC 配置（提供 attribution）
 * @param {{since?: string, until?: string, anonymize?: boolean}} opts
 */
export function importDshLedger(dsh, config, opts = {}) {
  if (!dsh || !dsh.days || typeof dsh.days !== 'object') {
    throw new Error('不是 DSH 账本：缺少 days 对象');
  }
  const { since, until, anonymize = false } = opts;
  const ledger = emptyLedger(dsh.config?.currency || 'CNY');
  ledger.source = DSH_SOURCE;
  const anon = anonymize ? makeAnonymizer() : null;

  const dates = Object.keys(dsh.days).sort()
    .filter(d => (!since || d >= since) && (!until || d <= until));

  for (const date of dates) {
    const raw = dsh.days[date];
    const sessions = (raw.sessions || []).map(s => ({
      id: anon ? anon(s.id) : s.id,
      product: attribute(config, s.id),
      cost: s.costCny || 0,
      calls: s.calls || 0,
      input: s.input || 0,
      output: s.output || 0,
      cacheRead: s.cacheRead || 0,
    }));

    // 有会话明细时以会话之和为准，保证「日汇总 = 会话之和」始终成立
    const sessionCost = sessions.reduce((a, s) => a + s.cost, 0);
    ledger.days[date] = {
      calls: raw.calls || sessions.reduce((a, s) => a + s.calls, 0),
      input: raw.input || 0,
      output: raw.output || 0,
      cacheRead: raw.cacheRead || 0,
      cost: sessions.length ? sessionCost : dayCost(raw),
      sessions,
    };
  }

  if (dsh.balanceRef && typeof dsh.balanceRef.total === 'number') {
    ledger.balance = { amount: dsh.balanceRef.total, date: dsh.balanceRef.date || null };
  }

  return ledger;
}

/** 导入结果的体检报告：日汇总与会话之和是否一致（不一致就说明源数据有问题，别硬导） */
export function verify(ledger) {
  const problems = [];
  for (const [date, day] of Object.entries(ledger.days)) {
    const sum = day.sessions.reduce((a, s) => a + s.cost, 0);
    if (Math.abs(sum - day.cost) > 0.000001) {
      problems.push(`${date}: 日汇总 ${day.cost.toFixed(4)} ≠ 会话之和 ${sum.toFixed(4)}`);
    }
  }
  return problems;
}
