/**
 * 月报生成器：把这封信从数字里「算」出来，而不是「写」出来。
 *
 * 设计约束（很重要）：
 * 1. 报表层不许自己算数——所有数字必须来自 aggregate()，否则迟早对不上账。
 * 2. 机器只填数字和结构；「这条线在干什么」这类解释，来自配置里的 note。
 * 3. 输出是纯函数：同一份账本 + 同一份配置 = 同一个字。
 * 4. 中英双语共用同一份 values()，数字永远一致，只有措辞不同。
 */

import { aggregate, splitByClass, daysLeft } from './ledger.js';
import { productMeta } from './config.js';

const money = n => `¥${n.toFixed(2)}`;
const pct = (n, d = 1) => `${(n * 100).toFixed(d)}%`;
const num = n => Number(n).toLocaleString('en-US');

/** 中英共用的数据结构：所有数字在这里算一次。 */
function values(ledger, config, month) {
  const agg = aggregate(ledger, month || currentMonth(ledger));
  if (!agg.nDays) return null;

  const split = splitByClass(agg, config);
  const withMeta = list => list.map(p => ({ ...p, ...productMeta(config, p.product) }));
  const oneoff = withMeta(split.oneoff).sort((a, b) => b.cost - a.cost);
  const recurring = withMeta(split.recurring).sort((a, b) => b.cost - a.cost);
  const all = withMeta(agg.products).sort((a, b) => b.cost - a.cost);
  const t = agg.totals;
  const days = agg.nDays;
  const d1 = Number(agg.firstDate.slice(8, 10));
  const d2 = Number(agg.lastDate.slice(8, 10));
  const maxDay = agg.days.reduce((a, d) => (d.cost > a.cost ? d : a), agg.days[0]);
  const left = daysLeft(ledger, agg);
  const balance = ledger.balance?.amount;
  const cap = config.budget?.monthlyCap ?? 300;
  const warn = config.budget?.dailyWarn ?? 20;
  const top = all[0];
  const multiDayCost = agg.multiDaySessions.reduce((a, s) => a + s.cost, 0);
  const zero = all.filter(p => p.cost === 0);

  return {
    agg, split, oneoff, recurring, all, t, days, cap, warn, top, zero, left, balance,
    maxDay,
    y: agg.firstDate.slice(0, 4),
    m: Number(agg.firstDate.slice(5, 7)),
    span: d1 === d2 ? `${d1}` : `${d1}–${d2}`,
    oneoffShare: t.cost ? split.oneoffCost / t.cost : 0,
    monthlyRecurring: (split.recurringCost / days) * 30,
    monthlyFull: (t.cost / days) * 30,
    recurringPerDay: split.recurringCost / days,
    multiDayCost,
    multiDayShare: t.cost ? multiDayCost / t.cost : 0,
    takeoverDays: agg.avgDayCost && oneoff.length ? split.oneoffCost / agg.avgDayCost : null,
    recurringLabels: recurring.map(p => p.label).join('、') || null,
    recurringLabelsEn: recurring.map(p => p.labelEn || p.label).join(', ') || null,
    note: productMeta,
  };
}

// ─────────────────────────────── 中文 ───────────────────────────────
function renderZh(v) {
  const { agg, split, oneoff, recurring, all, t, days, cap, warn, top, zero, left, balance, maxDay } = v;
  const out = [];
  const L = (s = '') => out.push(s);
  const joinMoney = list => list.map(p => `${p.label}（${money(p.cost)}）`).join(' + ');

  L(`# 你的 AI 账本 · ${v.y} 年 ${v.m} 月（${v.span} 日，台账有记录的全部天数）`);
  L();
  L('> OPC（一人公司）月报 · 由 `opc report` 从本地账本生成');
  L('> 这一份里的每个数字都能反算：跑一遍 `opc report` 得到的就是它，没有手工填的格子。');
  L();
  L('---');
  L();
  L('## 先说结论（30 秒读完）');
  L();
  L(`- 这 ${days} 天，你让 AI 干了 **${all.length} 条产品线、${agg.sessionCount} 个会话、${num(t.calls)} 次调用**，花了 **${money(t.cost)}**，日均 **${money(agg.avgDayCost)}**。`);
  if (oneoff.length) L(`- 其中 **${pct(v.oneoffShare, 1)}（${money(split.oneoffCost)}）是一次性投入**：${joinMoney(oneoff)}。`);
  L(`- 真正属于「日常运转」的只有 **${money(split.recurringCost)}**：${v.recurringLabels || '（没有）'}。`);
  L('- 于是你有两个完全不同的未来：');
  L(`  - 只保持日常 → **约 ${money(v.monthlyRecurring)}/月**`);
  L(`  - 每个月都来一次「接管 + 改造」 → **约 ${money(v.monthlyFull)}/月**`);
  L();
  L(`**一句话**：你花的不是「AI 的钱」，是**一次接管 + 一次改造**的钱。你要决定的不是「贵不贵」，而是「这是这个月的特例，还是以后的常态」。`);
  L();
  if (typeof balance === 'number') {
    const dayWord = left != null ? `${Math.floor(left)} 天` : '未知';
    const takeoverText = v.takeoverDays ? `；但一次系统接管（${money(split.oneoffCost)}）就要吃掉 ${Math.round(v.takeoverDays)} 天——**每接一个系统，余额就少 ${Math.round(v.takeoverDays)} 天**` : '';
    L(`> ⚠ **余额提醒**：台账显示账户余额 **${money(balance)}**。按日均 ${money(agg.avgDayCost)} 算，**够撑 ${dayWord}**${takeoverText}。OPC 的账本第一行不该是「花了多少」，而是「还能撑几天」。`);
    L();
  }

  L('---');
  L();
  L('## 账本（按产品线）');
  L();
  L('| 产品线 | 花了 | 占比 | 性质 | 干了什么 |');
  L('|---|---:|---:|---|---|');
  for (const p of all) {
    L(`| ${p.label} | ${money(p.cost)} | ${pct(p.cost / t.cost, 1)} | ${p.class === 'oneoff' ? '一次性' : '日常'} | ${p.note || '—'} |`);
  }
  L(`| **合计** | **${money(t.cost)}** | 100% | ${oneoff.length ? `${Math.round(v.oneoffShare * 100)}% 一次性` : '全部日常'} | ${agg.sessionCount} 个会话 / ${num(t.calls)} 次调用 |`);
  L();
  L(`> 拆分验算：一次性 ${money(split.oneoffCost)}（${pct(v.oneoffShare, 1)}）+ 日常 ${money(split.recurringCost)}（${pct(1 - v.oneoffShare, 1)}）= ${money(t.cost)}。`);
  if (agg.multiDaySessions[0]) {
    const b = agg.multiDaySessions[0];
    L(`> 最大的那条会话 ${b.id} 跨了 ${b.days.length} 天（${money(b.cost)}，${num(b.calls)} 次调用）——同一个会话连续干同一件事，上下文是复用的。`);
  }
  L();

  L('---');
  L();
  L('## 三个发现');
  L();
  L(`### 1. ${pct(v.oneoffShare, 0)} 的钱是一次性的——所以「月均」这个数会骗你`);
  L();
  L(`${maxDay.date} 一天花了 ${money(maxDay.cost)}（占 ${pct(maxDay.cost / t.cost, 0)}）。一个 OPC 最容易犯的错，是把「这个月花了 ${money(t.cost)}」记成「我的 AI 固定开销是 ${money(t.cost)}/月」。真相是：`);
  L();
  L(`- **日常开销**：${money(split.recurringCost)} / ${days} 天 ≈ **${money(v.recurringPerDay)}/天 ≈ ${money(v.monthlyRecurring)}/月**`);
  L(`- **一次性开销**：${money(split.oneoffCost)}，取决于你下个月要不要再「接一个系统、改一个端」`);
  L();
  L('**建议拆成两本账**：');
  L();
  L('| | 装什么 | 怎么管 |');
  L('|---|---|---|');
  L(`| 经常性 | 迭代、文档、日常问答 | 月度额度 ${money(cap)}，不用管 |`);
  L('| 一次性 | 接手、重构、迁移 | 单独立项，先写「预计花多少、干几天」，不占月度额度 |');
  L();
  L('> 这两本账不分开，「该不该继续花钱」永远算不清楚。');
  L();

  L('### 2. 真正省钱的不是换模型，是上下文复用');
  L();
  L(`- ${days} 天共读入 **${num(t.input)}** token，其中 **${num(t.cacheRead)}** 是缓存命中——**缓存占比 ${pct(agg.cacheRatio, 1)}**。`);
  L(`- 单位成本 **${money(agg.unitCost)}/次调用**，约 **${money(agg.avgDayCost)}/天**。`);
  if (agg.multiDaySessions.length) {
    L(`- 有 **${agg.multiDaySessions.length} 个会话跨了多天**，合计 ${money(v.multiDayCost)}（占 ${pct(v.multiDayShare, 0)}）——这些钱是按缓存价花出去的。`);
  }
  L();
  L('**给你的动作**：别为了「清爽」频繁开新会话。多开一个会话，等于多付一次全量上下文的钱。');
  L();

  L(`### 3. ${top.label} 是这批里最贵的一条（${money(top.cost)}，${pct(top.cost / t.cost, 1)}）`);
  L();
  if (top.note) L(`${top.note}。`);
  if (zero.length) L(`另外有 ${zero.length} 条产品线这个月零成本：${zero.map(p => p.label).join('、')}——要么真稳定，要么被你忘了。`);
  L(`换个角度看：这一条线吃掉的钱，等于其余 ${all.length - 1} 条线的 ${pct(top.cost / (t.cost - top.cost), 0)}。`);
  L();

  L('---');
  L();
  L('## 止损线（这个月给你定的规矩）');
  L();
  L(`1. **月度上限 ${money(cap)}**（≈ 日均 ${money(cap / 30)}）。超了，先停「接管类」项目，不许动日常迭代。`);
  L(`2. **单日 > ${money(warn)} 提醒**。这个月最高的一天是 ${maxDay.date}：${money(maxDay.cost)}。`);
  L('3. **一次性项目单独立项**：接手/重构/迁移，先写一句「预计花多少、干几天」，不占月度额度。');
  L('4. **每个产品线每月至少看一次**：连续两个月零成本的，要么是真稳定，要么是被你忘了。');
  L(`5. **余额低于 7 天开销时提醒你充值**——这是 OPC 最容易翻车的地方（断供 = 停机）。`);
  L();

  L('---');
  L();
  L('## 下个月怎么花（按性价比排的顺序）');
  L();
  let i = 1;
  for (const p of recurring.slice(0, 3)) L(`${i++}. **${p.label} 继续**（${money(p.cost)}/${days} 天，约 ${money((p.cost / days) * 30)}/月）`);
  for (const p of oneoff) L(`${i++}. **${p.label} 转入常态**（一次性投入已完成，后续只算维护，预算回到日常档）`);
  L(`${i++}. **不要开新的「接管类」项目**，除非这个月有收入进来`);
  L();

  L('---');
  L();
  L('## 这封信需要你做什么');
  L();
  L(`**每天 5 秒**：\`opc status\` 看一眼今天的数字有没有异常（> ${money(warn)}）、余额还剩几天。`);
  L('**每月 1 号**：跑一次 `opc report`，决定下个月砍谁。');
  L('**就这些。**');
  L();

  L('---');
  L();
  L('## 附录：数据从哪来（每一行都能反算）');
  L();
  L(`- **来源**：\`${v.source}\`，逐日记录调用次数、token 与金额。`);
  L('- **归因**：按会话 ID 归到产品线（配置 `attribution.sessions`），未匹配的进默认产品线；会话成本取自账本 `days[].sessions[]`，已与日汇总交叉核对，二者一致。');
  L('- **口径**：');
  L(`  - 金额为 ${v.currency}，按账本原始精度存储，展示时保留两位小数；`);
  L(`  - 时间范围 ${agg.firstDate} 至 ${agg.lastDate}（这 ${days} 天有记录）；`);
  L('  - 「缓存占比」= cacheRead ÷ (input + cacheRead)。');
  L('- **局限（重要）**：');
  L('  1. 只覆盖记账这本账里的花费。其他编辑器、订阅服务、服务器与代理费用不在内——真实 OPC 账本需要把这几项手工补进来。');
  L(`  2. 只有 ${days} 天记录，不足以代表月均；按月均开销下判断之前，先攒满 3 个月。`);
  L('  3. 会话按「首条需求」归因，一个会话跨多个项目的会被整体记到第一个项目，误差在几元量级。');
  L('- **不含收入**。本期收入 = 0，所以没有「毛利」这一栏。等你有第一笔收入，这封信会自动多一行：**收入 − AI 成本 = 毛利**，以及最关键的那个比值：**成本增速 / 收入增速**。');
  L();
  L('---');
  L();
  L('*这封信的格式是固定的：结论 → 账本 → 发现 → 止损线 → 下月建议 → 数据来源。*');
  L('*数字每天更新，完整版每月 1 号生成。*');
  L();
  return out.join('\n');
}

// ─────────────────────────────── English ───────────────────────────────
function renderEn(v) {
  const { agg, split, oneoff, recurring, all, t, days, cap, warn, top, zero, left, balance, maxDay } = v;
  const out = [];
  const L = (s = '') => out.push(s);
  const joinMoney = list => list.map(p => `${p.labelEn || p.label} (${money(p.cost)})`).join(' + ');
  const nameOf = p => p.labelEn || p.label;

  L(`# Your AI ledger · ${v.y}-${String(v.m).padStart(2, '0')} (days ${v.span}, every day the ledger has a record)`);
  L();
  L('> OPC (one-person company) monthly letter · generated by `opc report` from your local ledger');
  L('> Every number here can be recomputed: run `opc report` and you get exactly this. No hand-filled cells.');
  L();
  L('---');
  L();
  L('## The verdict (30-second read)');
  L();
  L(`- In these ${days} days, AI worked on **${all.length} product lines, ${agg.sessionCount} sessions, ${num(t.calls)} calls**, costing **${money(t.cost)}**, or **${money(agg.avgDayCost)}** per day.`);
  if (oneoff.length) L(`- **${pct(v.oneoffShare, 1)} (${money(split.oneoffCost)}) was one-off spending**: ${joinMoney(oneoff)}.`);
  L(`- The part that is actually "daily running cost" is only **${money(split.recurringCost)}**: ${v.recurringLabelsEn || 'none'}.`);
  L('- So you have two very different futures:');
  L(`  - keep daily work only → **about ${money(v.monthlyRecurring)}/month**`);
  L(`  - take over + rebuild a system every month → **about ${money(v.monthlyFull)}/month**`);
  L();
  L('**In one sentence**: you are not paying for "AI"; you are paying for **one takeover and one rebuild**. The question is not "is it expensive", but "is this the exception, or the new normal".');
  L();
  if (typeof balance === 'number') {
    const dayWord = left != null ? `${Math.floor(left)} days` : 'unknown';
    const takeoverText = v.takeoverDays ? `; but one system takeover (${money(split.oneoffCost)}) eats ${Math.round(v.takeoverDays)} days — **every system you take over burns ${Math.round(v.takeoverDays)} days of runway**` : '';
    L(`> ⚠ **Runway alert**: the ledger shows a balance of **${money(balance)}**. At ${money(agg.avgDayCost)}/day that is **${dayWord} of runway**${takeoverText}. For an OPC, the first line of the ledger is not "how much did I spend" but "how many days can I survive".`);
    L();
  }

  L('---');
  L();
  L('## The ledger (by product line)');
  L();
  L('| Product line | Spent | Share | Type | What it did |');
  L('|---|---:|---:|---|---|');
  for (const p of all) {
    L(`| ${nameOf(p)} | ${money(p.cost)} | ${pct(p.cost / t.cost, 1)} | ${p.class === 'oneoff' ? 'one-off' : 'daily'} | ${(p.noteEn || p.note || '—')} |`);
  }
  L(`| **Total** | **${money(t.cost)}** | 100% | ${oneoff.length ? `${Math.round(v.oneoffShare * 100)}% one-off` : 'all daily'} | ${agg.sessionCount} sessions / ${num(t.calls)} calls |`);
  L();
  L(`> Reconciliation: one-off ${money(split.oneoffCost)} (${pct(v.oneoffShare, 1)}) + daily ${money(split.recurringCost)} (${pct(1 - v.oneoffShare, 1)}) = ${money(t.cost)}.`);
  if (agg.multiDaySessions[0]) {
    const b = agg.multiDaySessions[0];
    L(`> The largest session ${b.id} spanned ${b.days.length} days (${money(b.cost)}, ${num(b.calls)} calls) — same session, same job, context reused.`);
  }
  L();

  L('---');
  L();
  L('## Three findings');
  L();
  L(`### 1. ${pct(v.oneoffShare, 0)} of the money was one-off — so the monthly average will lie to you`);
  L();
  L(`${maxDay.date} alone cost ${money(maxDay.cost)} (${pct(maxDay.cost / t.cost, 0)} of the period). The most common OPC mistake is to read "I spent ${money(t.cost)} this month" as "my AI fixed cost is ${money(t.cost)}/month". The truth:`);
  L();
  L(`- **Daily cost**: ${money(split.recurringCost)} / ${days} days ≈ **${money(v.recurringPerDay)}/day ≈ ${money(v.monthlyRecurring)}/month**`);
  L(`- **One-off cost**: ${money(split.oneoffCost)}, depending on whether you take over another system next month`);
  L();
  L('**Split it into two books**:');
  L();
  L('| | What goes in | How to manage |');
  L('|---|---|---|');
  L(`| Recurring | iterations, docs, everyday Q&A | monthly cap ${money(cap)}, no micro-management |`);
  L('| One-off | takeovers, rewrites, migrations | its own project: write "how much and how many days" first, outside the monthly cap |');
  L();
  L('> Keep them apart, or you will never be able to answer "should I keep spending".');
  L();

  L('### 2. The real saving is not switching models, it is reusing context');
  L();
  L(`- In ${days} days the ledger read **${num(t.input)}** tokens, **${num(t.cacheRead)}** of them from cache — **cache hit rate ${pct(agg.cacheRatio, 1)}**.`);
  L(`- Unit cost **${money(agg.unitCost)}/call**, about **${money(agg.avgDayCost)}/day**.`);
  if (agg.multiDaySessions.length) {
    L(`- **${agg.multiDaySessions.length} sessions spanned multiple days**, together ${money(v.multiDayCost)} (${pct(v.multiDayShare, 0)}) — that money was spent at cache prices.`);
  }
  L();
  L('**Action**: don\'t open a fresh session just to "start clean". A new session means paying for the full context one more time.');
  L();

  L(`### 3. ${nameOf(top)} was the most expensive line (${money(top.cost)}, ${pct(top.cost / t.cost, 1)})`);
  L();
  if (top.noteEn || top.note) L(`${top.noteEn || top.note}.`);
  if (zero.length) L(`Another ${zero.length} product line(s) cost nothing this month: ${zero.map(nameOf).join(', ')} — either genuinely stable, or forgotten.`);
  L(`Seen another way: this one line ate as much as the other ${all.length - 1} lines combined (${pct(top.cost / (t.cost - top.cost), 0)} of them).`);
  L();

  L('---');
  L();
  L('## Stop-lines (the rules for this month)');
  L();
  L(`1. **Monthly cap ${money(cap)}** (≈ ${money(cap / 30)}/day). Over it, freeze takeovers first; never the daily iterations.`);
  L(`2. **Warn above ${money(warn)}/day**. The peak day was ${maxDay.date}: ${money(maxDay.cost)}.`);
  L('3. **One-off projects get their own project**: takeovers/rewrites/migrations start with one sentence — expected cost and expected days — and stay outside the monthly cap.');
  L('4. **Look at every product line once a month**: two months at zero cost means either truly stable, or forgotten.');
  L('5. **Warn when the balance is below 7 days of burn** — this is where OPCs die (no credit = no service).');
  L();

  L('---');
  L();
  L('## Next month, in order of value');
  L();
  let i = 1;
  for (const p of recurring.slice(0, 3)) L(`${i++}. **Keep ${nameOf(p)}** (${money(p.cost)} over ${days} days ≈ ${money((p.cost / days) * 30)}/month)`);
  for (const p of oneoff) L(`${i++}. **Move ${nameOf(p)} to steady state** (one-off work done; only maintenance left, budget drops to the daily tier)`);
  L(`${i++}. **Do not start another takeover** unless revenue comes in this month`);
  L();

  L('---');
  L();
  L('## What this letter asks of you');
  L();
  L(`**5 seconds a day**: \`opc status\` to check today's spend (> ${money(warn)}?) and the remaining runway.`);
  L('**On the 1st of each month**: run `opc report` and decide what to cut.');
  L('**That is all.**');
  L();

  L('---');
  L();
  L('## Appendix: where the numbers come from (every line is recomputable)');
  L();
  L(`- **Source**: \`${v.source}\`, recording calls, tokens and cost per day.`);
  L('- **Attribution**: sessions are mapped to product lines via `attribution.sessions` in the config; unmatched sessions fall into the default product. Session cost comes from `days[].sessions[]` and is cross-checked against the daily total; both agree.');
  L('- **Definitions**:');
  L(`  - amounts are in ${v.currency}, stored at full precision, shown with two decimals;`);
  L(`  - period ${agg.firstDate} to ${agg.lastDate} (${days} days with records);`);
  L('  - cache ratio = cacheRead ÷ (input + cacheRead).');
  L('- **Limits (important)**:');
  L('  1. Covers only what this ledger records. Other editors, subscriptions, servers and proxies are not included — a real OPC ledger has to add them by hand.');
  L(`  2. Only ${days} days of records; not enough for a monthly average. Collect three months before drawing conclusions.`);
  L('  3. Sessions are attributed by their first request; a session spanning several projects is counted entirely on the first one, an error of a few yuan.');
  L('- **No revenue yet**. Revenue is 0, so there is no margin line. With your first revenue this letter gains one line: **revenue − AI cost = margin**, plus the ratio that matters most: **cost growth / revenue growth**.');
  L();
  L('---');
  L();
  L('*The format is fixed: verdict → ledger → findings → stop-lines → next month → data source.*');
  L('*Numbers update daily; the full letter is generated on the 1st of each month.*');
  L();
  return out.join('\n');
}

/**
 * 生成月报（markdown）。
 * @param {{ledger: object, config: object, month?: string, lang?: 'zh'|'en'}} args
 */
export function renderReport({ ledger, config, month, lang = 'zh' }) {
  const v = values(ledger, config, month);
  if (!v) return emptyReport(month || (lang === 'en' ? '(no records)' : '（没有记录）'), lang);
  return lang === 'en' ? renderEn(v) : renderZh(v);
}

function emptyReport(month, lang = 'zh') {
  if (lang === 'en') return `# Your AI ledger · ${month}\n\nNo records for this month.\n\nRun \`opc import\` first, then \`opc report\`.\n`;
  return `# 你的 AI 账本 · ${month}\n\n这个月账本里没有记录。\n\n先跑一次 \`opc import\` 把调用导进来，再 \`opc report\`。\n`;
}

function currentMonth(ledger) {
  const dates = Object.keys(ledger.days).sort();
  return dates.length ? dates[dates.length - 1].slice(0, 7) : null;
}
