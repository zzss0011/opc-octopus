/**
 * 5 秒钟能看完的状态：今天花了多少、这个月还剩多少额度、余额还能撑几天。
 *
 * 这是 OPC 每天真正会看的那一屏——月报是每月 1 号的事，这个是每天的事。
 * 中英双语：status({..., lang}) 决定告警文案，formatStatus() 决定排版文案。
 */

import { aggregate, daysLeft } from './ledger.js';
import { productMeta } from './config.js';
import { fmtMoney as money, fmtDays } from './report.js';

/**
 * @param {{ledger: object, config: object, today: string, month?: string, lang?: 'zh'|'en'}} args
 */
export function status({ ledger, config, today, month, lang = 'zh' }) {
  const m = month || today.slice(0, 7);
  const agg = aggregate(ledger, m);
  const day = ledger.days[today];
  const todayCost = day ? day.cost : 0;
  const monthCost = agg.totals.cost;
  const cap = config.budget?.monthlyCap ?? null;
  const dailyWarn = config.budget?.dailyWarn ?? null;
  const left = daysLeft(ledger, agg);
  const balance = ledger.balance?.amount ?? null;
  const en = lang === 'en';

  const warnings = [];
  if (cap != null && monthCost > cap) {
    warnings.push(en ? `Over the monthly cap: ${money(monthCost)} / ${money(cap)}` : `本月已超上限：${money(monthCost)} / ${money(cap)}`);
  } else if (cap != null && monthCost > cap * 0.8) {
    warnings.push(en
      ? `${Math.round((monthCost / cap) * 100)}% of the monthly cap used: ${money(monthCost)} / ${money(cap)}`
      : `本月已用 ${Math.round((monthCost / cap) * 100)}%：${money(monthCost)} / ${money(cap)}`);
  }
  if (dailyWarn != null && todayCost > dailyWarn) {
    warnings.push(en
      ? `Today ${money(todayCost)} is above the daily warning line ${money(dailyWarn)}`
      : `今天 ${money(todayCost)}，超过单日提醒线 ${money(dailyWarn)}`);
  }
  if (left != null && left < 7) {
    warnings.push(en ? `Only ${fmtDays(left)} days of runway left — top up` : `余额只够 ${fmtDays(left)} 天，该充值了`);
  }

  const todayByProduct = {};
  if (day) {
    for (const s of day.sessions) {
      const id = s.product || 'unassigned';
      todayByProduct[id] = (todayByProduct[id] || 0) + (s.cost || 0);
    }
  }

  return {
    date: today,
    lang,
    todayCost,
    todayCalls: day ? day.calls : 0,
    month: m,
    monthCost,
    monthCalls: agg.totals.calls,
    monthlyCap: cap,
    remaining: cap != null ? cap - monthCost : null,
    balance,
    daysLeft: left,
    avgDayCost: agg.avgDayCost,
    warnings,
    todayByProduct,
    products: agg.products.map(p => ({ ...p, ...productMeta(config, p.product) })),
  };
}

export function formatStatus(s) {
  const en = s.lang === 'en';
  const lines = [];
  lines.push(en
    ? `${s.date} · today ${money(s.todayCost)} (${s.todayCalls} calls)`
    : `${s.date} · 今天 ${money(s.todayCost)}（${s.todayCalls} 次调用）`);
  const capText = s.monthlyCap != null ? (en ? ` / cap ${money(s.monthlyCap)}` : ` / 上限 ${money(s.monthlyCap)}`) : '';
  lines.push(en ? `This month ${s.month}: ${money(s.monthCost)}${capText}` : `本月 ${s.month}：${money(s.monthCost)}${capText}`);
  if (s.balance != null) {
    const days = s.daysLeft != null ? (en ? `, about ${fmtDays(s.daysLeft)} days` : `，约 ${fmtDays(s.daysLeft)} 天`) : '';
    lines.push(en ? `Balance ${money(s.balance)}${days}` : `余额 ${money(s.balance)}${days}`);
  }
  for (const w of s.warnings) lines.push(`⚠ ${w}`);
  if (s.todayByProduct && Object.keys(s.todayByProduct).length) {
    const parts = Object.entries(s.todayByProduct)
      .sort((a, b) => b[1] - a[1])
      .map(([id, cost]) => {
        const p = s.products.find(x => x.product === id);
        const label = (en ? p?.labelEn : null) || p?.label || id;
        return `${label} ${money(cost)}`;
      });
    lines.push(en ? `Today on: ${parts.join(', ')}` : `今天花在：${parts.join('、')}`);
  }
  return lines.join('\n');
}
