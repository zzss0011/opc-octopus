/**
 * 月报（v0.2 改版）。
 *
 * 五点不变式：
 * 1. 报表层不许自己算数——所有数字来自 aggregate()。
 * 2. 金额低于 ¥1 不显示小数、不外推月化（小样本外推是谎言）。
 * 3. 会话默认脱敏成 S01、S02…，完整 ID 只在 verbose 时出现。
 * 4. 月报必须给出「下个月该不该再接管一次」的判据，而不是只留两个未来。
 * 5. 中英双语共用同一份 values()，只有措辞不同，数字永远一致。
 */

import { aggregate, splitByClass, daysLeft, UNASSIGNED } from './ledger.js';
import { productMeta } from './config.js';

export const MIN_SHOW_MONEY = 1;

export function fmtMoney(n) {
  const v = Number(n) || 0;
  if (v > 0 && v < MIN_SHOW_MONEY) return '< ¥1';
  return `¥${v.toFixed(2)}`;
}

export function fmtPct(n) {
  return `${((Number(n) || 0) * 100).toFixed(1)}%`;
}

export function fmtInt(n) {
  return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function fmtDays(n) {
  if (n == null || !Number.isFinite(n)) return '—';
  if (n >= 100) return '100+';
  return n.toFixed(1);
}

function currentMonth(ledger) {
  const dates = Object.keys(ledger.days || {}).sort();
  return dates.length ? dates[dates.length - 1].slice(0, 7) : new Date().toISOString().slice(0, 7);
}

/** 会话代号：按花费从高到低编成 S01、S02…（报表里不出现真实 ID） */
export function sessionAliases(agg) {
  const map = new Map();
  agg.sessions.forEach((s, i) => map.set(s.id, `S${String(i + 1).padStart(2, '0')}`));
  return map;
}

/**
 * 决策规则：三条，每条给一个判定，不允许含糊成「看情况」。
 * A 接管 —— 本月的一次性成本值不值？
 * B 日常 —— 日常线是否超过警戒线？
 * C 余额 —— 还能撑几天，什么时候充值？
 */
export function decisions(v) {
  const { agg, split, config, ledger, runway } = v;
  const cap = Number(config.budget?.monthlyCap) || 0;
  const warn = Number(config.budget?.dailyWarn) || 0;
  const total = agg.totals.cost;
  const share = total > 0 ? split.oneoffCost / total : 0;
  const items = [];

  if (total === 0) {
    items.push({
      key: 'takeover', verdict: 'unknown',
      zh: '本月还没有任何账，先接入一类账单再判断。',
      en: 'No spend recorded this month; connect an invoice source before judging.',
    });
  } else if (split.oneoffCost >= 5 && share >= 0.5) {
    items.push({
      key: 'takeover', verdict: 'yes',
      zh: `值得再接管一次：一次性支出占 ${fmtPct(share)}，且换回来的产品线已经在持续产生价值。`,
      en: `Worth one more takeover: one-off work is ${fmtPct(share)} of spend and the lines it produced are still running.`,
    });
  } else if (cap > 0 && total > cap * 0.8) {
    items.push({
      key: 'takeover', verdict: 'no',
      zh: `先别再接管：本月已用掉预算的 ${fmtPct(total / cap)}，先把现金留给已有产品线。`,
      en: `Hold off on takeover: ${fmtPct(total / cap)} of the monthly budget is already spent.`,
    });
  } else {
    items.push({
      key: 'takeover', verdict: 'neutral',
      zh: '可以维持现状：成本以日常为主，接管不是本月的主要支出。',
      en: 'Keep the current pace: recurring work dominates, takeover was not the main cost.',
    });
  }

  if (warn > 0 && agg.avgDayCost > warn) {
    items.push({
      key: 'daily', verdict: 'tighten',
      zh: `日常线要收紧：日均 ${fmtMoney(agg.avgDayCost)}，超过警戒 ${fmtMoney(warn)}，先砍掉最贵的那一条。`,
      en: `Tighten recurring spend: ${fmtMoney(agg.avgDayCost)}/day exceeds the ${fmtMoney(warn)} warning line.`,
    });
  } else {
    items.push({
      key: 'daily', verdict: 'ok',
      zh: `日常线健康：日均 ${fmtMoney(agg.avgDayCost)}，在警戒线内。`,
      en: `Recurring spend is healthy: ${fmtMoney(agg.avgDayCost)}/day, within the warning line.`,
    });
  }

  if (runway != null && runway < 7) {
    items.push({
      key: 'runway', verdict: 'recharge',
      zh: `该充值了：按最近日均还能撑 ${fmtDays(runway)} 天，低于 7 天红线。`,
      en: `Top up now: about ${fmtDays(runway)} days of runway left, under the 7-day floor.`,
    });
  } else if (runway != null) {
    items.push({
      key: 'runway', verdict: 'ok',
      zh: `余额足够：还能撑 ${fmtDays(runway)} 天。`,
      en: `Runway is fine: about ${fmtDays(runway)} days left.`,
    });
  } else {
    items.push({
      key: 'runway', verdict: 'unknown',
      zh: '余额未知：在配置或账单里补一个余额，才能算还能撑几天。',
      en: 'Balance unknown: add one to the config or ledger to compute runway.',
    });
  }

  return items;
}

/** 报表的唯一数据源 */
export function values(ledger, config, month, options = {}) {
  const targetMonth = month || currentMonth(ledger);
  const agg = aggregate(ledger, targetMonth);
  const split = splitByClass(agg, config);
  const runway = daysLeft(ledger, agg);
  const cap = Number(config.budget?.monthlyCap) || 0;
  const warn = Number(config.budget?.dailyWarn) || 0;
  const projection = agg.nDays >= 3 && agg.avgDayCost >= MIN_SHOW_MONEY
    ? agg.avgDayCost * 30
    : null;
  const aliases = sessionAliases(agg);
  const v = {
    ledger, config, agg, split, runway, cap, warn, projection, aliases,
    month: targetMonth,
    today: options.today || null,
    verbose: Boolean(options.verbose),
  };
  v.findings = findings(v);
  v.ruleItems = decisions(v);
  return v;
}

/** 三个自动发现的结论（每条都必须带数字） */
export function findings(v) {
  const { agg, split, aliases } = v;
  const list = [];
  const top = agg.products[0];
  if (top) {
    list.push({
      zh: `${productMeta(v.config, top.product).label} 一条线吃掉 ${fmtPct(top.cost / agg.totals.cost)} 的钱（${fmtMoney(top.cost)}）。`,
      en: `${productMeta(v.config, top.product).labelEn || productMeta(v.config, top.product).label} accounts for ${fmtPct(top.cost / agg.totals.cost)} of spend (${fmtMoney(top.cost)}).`,
    });
  }
  const oneoff = split.oneoffCost;
  const recurring = split.recurringCost;
  if (agg.totals.cost > 0) {
    list.push({
      zh: `一次性 ${fmtMoney(oneoff)}（${fmtPct(oneoff / agg.totals.cost)}），日常 ${fmtMoney(recurring)}（${fmtPct(recurring / agg.totals.cost)}）。`,
      en: `One-off ${fmtMoney(oneoff)} (${fmtPct(oneoff / agg.totals.cost)}), recurring ${fmtMoney(recurring)} (${fmtPct(recurring / agg.totals.cost)}).`,
    });
  }
  const multi = agg.multiDaySessions[0];
  if (multi) {
    list.push({
      zh: `最长的会话 ${aliases.get(multi.id)} 横跨 ${multi.days.length} 天、${fmtInt(multi.calls)} 次调用——上下文复用省下的钱，体现在缓存比 ${fmtPct(agg.cacheRatio)}。`,
      en: `Longest session ${aliases.get(multi.id)} spans ${multi.days.length} days and ${fmtInt(multi.calls)} calls; context reuse shows up as a ${fmtPct(agg.cacheRatio)} cache hit ratio.`,
    });
  }
  return list.slice(0, 3);
}

/* ---------------- 渲染 ---------------- */

const L = {
  zh: {
    title: m => `# ${m} 的账`,
    draft: '> 这是你自己的一页账单：数字来自你的账本，不是估算。',
    sec1: '## 1. 这个月花了多少',
    sec2: '## 2. 钱花在哪',
    sec3: '## 3. 三个发现',
    sec4: '## 4. 下个月该不该再接管一次？（决策规则）',
    sec5: '## 5. 止损线',
    sec6: '## 6. 下个月建议',
    sec7: '## 附录：口径与假设',
    col: ['项目', '金额'],
    col2: ['产品线', '金额', '占比', '调用', '类型'],
    totalCost: '总成本', calls: '调用次数', sessions: '会话数', avgDay: '日均',
    cache: '缓存命中占比', balance: '余额', runway: '余额还能撑',
    days: '天', callsUnit: '次',
    oneoff: '一次性', recurring: '日常',
    cap: '月度预算', dailyWarn: '日均警戒',
    remarkDefault: '—',
    empty: '这个月没有记录。先用 `opc import` 导入账单。',
    footnote: [
      '- 金额保留两位小数；小于 ¥1 的项目显示为 `< ¥1`，且不做月化外推。',
      '- 缓存命中按「缓存读 / (输入 + 缓存读)」计算，钱已经算进总成本。',
      '- 会话代号 S01、S02… 按花费排序；真实会话 ID 只出现在 `--verbose` 里。',
      '- 这里的数字没有第三方核对；要核对就跑 `opc reconcile --invoice <供应商账单.csv>`。',
    ],
    ruleLabel: { yes: '值得', no: '不值得', neutral: '维持', tighten: '收紧', ok: '健康', recharge: '该充值', unknown: '无法判断' },
    advice: [
      '把最贵的一条产品线拆成更小的任务，它已经在吃预算。',
      '下一次接管前，先看上一份月报里的「单位成本」有没有降。',
    ],
  },
  en: {
    title: m => `# The ledger for ${m}`,
    draft: '> Your own one-page bill: numbers come from your ledger, not estimates.',
    sec1: '## 1. What did this month cost',
    sec2: '## 2. Where the money went',
    sec3: '## 3. Three findings',
    sec4: '## 4. Should you take on one more build next month? (decision rules)',
    sec5: '## 5. Stop-loss lines',
    sec6: '## 6. Next month, do this',
    sec7: '## Appendix: definitions and assumptions',
    col: ['Item', 'Amount'],
    col2: ['Line', 'Amount', 'Share', 'Calls', 'Type'],
    totalCost: 'Total cost', calls: 'Calls', sessions: 'Sessions', avgDay: 'Daily average',
    cache: 'Cache hit share', balance: 'Balance', runway: 'Runway',
    days: 'days', callsUnit: 'calls',
    oneoff: 'one-off', recurring: 'recurring',
    cap: 'Monthly budget', dailyWarn: 'Daily warning line',
    remarkDefault: '—',
    empty: 'No records this month. Import an invoice first with `opc import`.',
    footnote: [
      '- Amounts keep two decimals; anything under ¥1 renders as `< ¥1` and is never annualised.',
      '- Cache hit share = cache read / (input + cache read); its cost is already in the total.',
      '- Session aliases S01, S02… are ordered by spend; real session ids only appear with `--verbose`.',
      '- These numbers are not third-party verified; run `opc reconcile --invoice <vendor.csv>` to compare.',
    ],
    ruleLabel: { yes: 'worth it', no: 'not yet', neutral: 'keep', tighten: 'tighten', ok: 'healthy', recharge: 'top up', unknown: 'cannot tell' },
    advice: [
      'Split the most expensive line into smaller tasks; it is already eating the budget.',
      'Before the next takeover, check whether unit cost dropped since the last letter.',
    ],
  },
};

function table(header, rows) {
  const head = `| ${header.join(' | ')} |`;
  const sep = `| ${header.map(() => '---').join(' | ')} |`;
  return [head, sep, ...rows.map(r => `| ${r.join(' | ')} |`)];
}

function productLabel(config, id, lang) {
  const meta = productMeta(config, id);
  if (lang === 'en') return meta.labelEn || meta.label || id;
  return meta.label || id;
}

function productNote(config, id, lang) {
  const meta = productMeta(config, id);
  const note = lang === 'en' ? meta.noteEn || meta.note : meta.note;
  return note || '';
}

/**
 * 渲染月报。
 * @param {{ledger:object, config:object, month?:string, lang?:'zh'|'en', today?:string, verbose?:boolean}} options
 */
export function renderReport({ ledger, config, month, lang = 'zh', today = null, verbose = false }) {
  const v = values(ledger, config, month, { today, verbose });
  const t = L[lang === 'en' ? 'en' : 'zh'];
  const en = lang === 'en';
  const { agg } = v;
  if (agg.nDays === 0) return `${t.title(v.month)}\n\n${t.empty}\n`;

  const out = [];
  out.push(t.title(v.month), '');
  out.push(t.draft, '');
  if (agg.nDays < 7) {
    out.push(en ? `> Only ${agg.nDays} day(s) of data — treat shares as directional, not settled.` : `> 只有 ${agg.nDays} 天数据，比例只作方向参考，别当定论。`, '');
  }

  // 1
  out.push(t.sec1, '');
  out.push(...table(t.col, [
    [t.totalCost, fmtMoney(agg.totals.cost)],
    [t.calls, `${fmtInt(agg.totals.calls)} ${t.callsUnit}`],
    [t.sessions, `${agg.sessionCount}`],
    [t.avgDay, `${fmtMoney(agg.avgDayCost)}${v.projection ? `（${en ? 'roughly' : '约'} ${fmtMoney(v.projection)}/${en ? 'mo' : '月'}）` : ''}`],
    [t.cache, fmtPct(agg.cacheRatio)],
    [t.balance, v.ledger.balance?.amount != null ? fmtMoney(v.ledger.balance.amount) : (en ? 'not set' : '未填')],
    [t.runway, v.runway != null ? `${fmtDays(v.runway)} ${t.days}` : '—'],
  ]), '');

  // 2
  out.push(t.sec2, '');
  out.push(...table(t.col2, agg.products.map(p => [
    productLabel(config, p.product, lang),
    fmtMoney(p.cost),
    fmtPct(agg.totals.cost ? p.cost / agg.totals.cost : 0),
    fmtInt(p.calls),
    productMeta(config, p.product).class === 'oneoff' ? t.oneoff : t.recurring,
  ])), '');

  // 3
  out.push(t.sec3, '');
  v.findings.forEach((f, i) => out.push(`${i + 1}. ${en ? f.en : f.zh}`));
  out.push('');

  // 4
  out.push(t.sec4, '');
  out.push(...table(
    [en ? 'Rule' : '规则', en ? 'Verdict' : '判定', en ? 'Why' : '依据'],
    v.ruleItems.map(item => [
      { takeover: en ? 'Takeover' : '接管', daily: en ? 'Recurring' : '日常', runway: en ? 'Runway' : '余额' }[item.key],
      t.ruleLabel[item.verdict] || item.verdict,
      en ? item.en : item.zh,
    ]),
  ), '');

  // 5
  out.push(t.sec5, '');
  const lines = [];
  lines.push(`- ${t.cap}：${v.cap ? fmtMoney(v.cap) : (en ? 'not set' : '未设置')}${v.cap ? `，${en ? 'used' : '已用'} ${fmtPct(agg.totals.cost / v.cap)}` : ''}`);
  lines.push(`- ${t.dailyWarn}：${v.warn ? fmtMoney(v.warn) : (en ? 'not set' : '未设置')}${v.warn ? `，${en ? 'current' : '当前'} ${fmtMoney(agg.avgDayCost)}` : ''}`);
  lines.push(`- ${t.balance}：${v.ledger.balance?.amount != null ? fmtMoney(v.ledger.balance.amount) : (en ? 'not set' : '未填')}`);
  out.push(...lines, '');

  // 6
  out.push(t.sec6, '');
  t.advice.forEach((a, i) => out.push(`${i + 1}. ${a}`));
  out.push('');

  // 7
  out.push(t.sec7, '');
  out.push(...t.footnote, '');
  if (verbose) {
    out.push(en ? 'Session ids:' : '会话 ID 对照：', '');
    for (const [id, alias] of v.aliases) out.push(`- ${alias} = ${id}`);
    out.push('');
  }
  return out.join('\n');
}

export { currentMonth };
