#!/usr/bin/env node
/**
 * opc —— OPC 八爪鱼的命令行。
 *
 * 三条命令覆盖 90% 的日常：opc status（每天 5 秒）、opc report（每月 1 号）、
 * opc import（把工作台的账导进来）。其余是辅助。
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

import { loadLedger, saveLedger, emptyLedger } from '../src/ledger.js';
import { emptyConfig, loadConfig, saveConfig, DEFAULT_CONFIG_FILE, DEFAULT_LEDGER_FILE, attribute } from '../src/config.js';
import { renderReport } from '../src/report.js';
import { status, formatStatus } from '../src/status.js';
import { importDshLedger, verify } from '../src/import-dsh.js';
import { parseInvoice, reconcile, reconcileSummary } from '../src/reconcile.js';
import { parseLedgerCsv, mergeRows } from '../src/import-csv.js';

const VERSION = '0.2.0';

/** The DSH cost meter's ledger, the join point where real numbers come from. */
function defaultDshLedger() {
  return path.join(os.homedir(), '.dsh', 'storages', 'cost-meter', 'ledger.json');
}

const HELP = `opc ${VERSION} —— 一人公司的 AI 账本

用法：
  opc init                          初始化（生成 ${DEFAULT_CONFIG_FILE}）
  opc import --from <ledger.json>   从 DSH 工作台导入账本（--anon 匿名化会话 ID）
  opc import --csv <bill.csv>       从任意 CSV 导入（列：date,product,cost,…）
  opc report [--month 2026-12]      生成月报（--out <file>；--verbose 显示真实会话 ID）
  opc status [--today 2026-12-12]   今天花了多少、还剩多少天
  opc reconcile --invoice <bill.csv> 账本 vs 供应商账单，逐日逐线找差异
  opc budget --monthly 300 --daily-warn 20   设止损线
  opc attrib --session <id> --product <key>  手动归因一条会话（key 见配置里的产品线）

全局参数：
  --dir <目录>        工作目录（默认当前目录，配置在 ${DEFAULT_CONFIG_FILE}）
  --config <file>     指定配置文件
  --ledger <file>     指定账本文件
  --lang zh|en        输出语言（默认 zh）
  -h, --help          帮助
  -v, --version       版本
`;

function parseArgs(argv) {
  const [cmd, ...rest] = argv;
  const flags = {};
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (!a.startsWith('--') && a !== '-h' && a !== '-v') continue;
    const key = a.replace(/^--?/, '');
    const next = rest[i + 1];
    if (next && !next.startsWith('-')) {
      flags[key] = next;
      i++;
    } else {
      flags[key] = true;
    }
  }
  return { cmd, flags };
}

function paths(flags) {
  const dir = flags.dir ? path.resolve(flags.dir) : process.cwd();
  return {
    dir,
    config: flags.config ? path.resolve(flags.config) : path.join(dir, DEFAULT_CONFIG_FILE),
    ledger: flags.ledger ? path.resolve(flags.ledger) : path.join(dir, DEFAULT_LEDGER_FILE),
  };
}

function need(flags, key, hint) {
  if (!flags[key] || flags[key] === true) throw new Error(`缺少 --${key}。${hint || ''}`);
  return flags[key];
}

function todayStr() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function ensureConfig(file) {
  if (fs.existsSync(file)) return loadConfig(file);
  return emptyConfig();
}

const commands = {
  init({ flags }) {
    const p = paths(flags);
    if (fs.existsSync(p.config)) {
      console.log(`配置已存在：${p.config}`);
    } else {
      saveConfig(p.config, emptyConfig());
      console.log(`已创建 ${path.relative(p.dir, p.config) || p.config}`);
    }
    const from = flags.from || (flags['no-import'] ? '' : defaultDshLedger());
    if (from && fs.existsSync(from)) {
      const config = loadConfig(p.config);
      const dsh = JSON.parse(fs.readFileSync(from, 'utf8'));
      const ledger = importDshLedger(dsh, config, {});
      saveLedger(p.ledger, ledger);
      const dates = Object.keys(ledger.days).sort();
      const total = Object.values(ledger.days).reduce((sum, day) => sum + (day.cost || 0), 0);
      console.log(
        `已从本机 DSH 账本导入真实调用：${dates.length} 天（${dates[0]} 至 ${dates[dates.length - 1]}），合计 ¥${total.toFixed(2)}`,
      );
    } else if (!fs.existsSync(p.ledger)) {
      saveLedger(p.ledger, emptyLedger());
      console.log(`已创建 ${path.relative(p.dir, p.ledger) || p.ledger}（空账本）`);
    }
    console.log(`
下一步：
  1. opc status                        今天花了多少（5 秒）
  2. 打开 .opc/config.json，给产品线起名、标出哪些是一次性投入
  3. opc report                        生成第一份月报

没有自动导到？手动指定：opc init --from <DSH账本.json>；只想要空账本：opc init --no-import`);
  },

  import({ flags }) {
    const p = paths(flags);
    if (flags.csv) {
      const rows = parseLedgerCsv(fs.readFileSync(path.resolve(flags.csv), 'utf8'));
      const config = ensureConfig(p.config);
      if (!fs.existsSync(p.config)) saveConfig(p.config, config);
      const base = fs.existsSync(p.ledger) ? loadLedger(p.ledger) : emptyLedger();
      const { ledger, added, updated } = mergeRows(base, rows, s => attribute(config, s));
      if (flags.balance) ledger.balance = { amount: Number(flags.balance), date: flags['balance-date'] || todayStr() };
      saveLedger(p.ledger, ledger);
      const dates = Object.keys(ledger.days).sort();
      console.log(`已从 CSV 导入 ${rows.length} 行（新增 ${added} / 累加 ${updated}）→ ${p.ledger}`);
      console.log(`账本覆盖 ${dates.length} 天（${dates[0]} 至 ${dates[dates.length - 1]}）`);
      return;
    }
    const from = need(flags, 'from', '例如 opc import --from C:\\Users\\me\\.dsh\\storages\\cost-meter\\ledger.json');
    const dsh = JSON.parse(fs.readFileSync(from, 'utf8'));
    const config = ensureConfig(p.config);
    if (!fs.existsSync(p.config)) saveConfig(p.config, config);
    const ledger = importDshLedger(dsh, config, {
      since: flags.since,
      until: flags.until,
      anonymize: Boolean(flags.anon),
    });
    const problems = verify(ledger);
    saveLedger(p.ledger, ledger);
    const dates = Object.keys(ledger.days);
    console.log(`已导入 ${dates.length} 天（${dates[0] || '-'} 至 ${dates[dates.length - 1] || '-'}）→ ${p.ledger}`);
    if (problems.length) {
      console.log('⚠ 源账本存在对不上的地方（已按会话之和写入）：');
      for (const line of problems.slice(0, 5)) console.log('  ' + line);
    }
    console.log('提示：未归类的会话会进默认产品线，检查一下 attribution.sessions。');
  },

  report({ flags }) {
    const p = paths(flags);
    const ledger = loadLedger(p.ledger);
    const config = loadConfig(p.config);
    const md = renderReport({
      ledger, config, month: flags.month,
      lang: flags.lang === 'en' ? 'en' : 'zh',
      verbose: Boolean(flags.verbose),
    });
    if (flags.out) {
      fs.writeFileSync(path.resolve(flags.out), md, 'utf8');
      console.log(`已写入 ${flags.out}`);
    } else {
      console.log(md);
    }
  },

  status({ flags }) {
    const p = paths(flags);
    const ledger = loadLedger(p.ledger);
    const config = loadConfig(p.config);
    const today = flags.today || todayStr();
    console.log(formatStatus(status({ ledger, config, today, month: flags.month, lang: flags.lang === 'en' ? 'en' : 'zh' })));
  },

  reconcile({ flags }) {
    const p = paths(flags);
    const ledger = loadLedger(p.ledger);
    const invoiceFile = need(flags, 'invoice', '例如 opc reconcile --invoice 账单.csv');
    const rows = parseInvoice(fs.readFileSync(path.resolve(invoiceFile), 'utf8'));
    const result = reconcile(ledger, rows, { month: flags.month });
    console.log(reconcileSummary(result));
    console.log('');
    for (const c of result.checks) console.log(`${c.ok ? '✓' : '✗'} ${c.name}：${c.detail}`);
    if (!result.balanced) {
      const bad = result.byProduct.filter(x => Math.abs(x.diff) > result.allowed);
      if (bad.length) {
        console.log('');
        console.log('产品线差异：');
        for (const x of bad) console.log(`  ${x.product}  账本 ¥${x.ledger.toFixed(2)}  账单 ¥${x.invoice.toFixed(2)}  差 ¥${x.diff.toFixed(2)}`);
      }
      const badDays = result.byDate.filter(x => !x.ok);
      if (badDays.length) {
        console.log('');
        console.log('逐日差异：');
        for (const x of badDays.slice(0, 10)) console.log(`  ${x.date}  账本 ¥${x.ledger.toFixed(2)}  账单 ¥${x.invoice.toFixed(2)}  差 ¥${x.diff.toFixed(2)}`);
      }
      process.exitCode = 1;
    }
  },

  budget({ flags }) {
    const p = paths(flags);
    const config = loadConfig(p.config);
    if (flags.monthly) config.budget.monthlyCap = Number(flags.monthly);
    if (flags['daily-warn']) config.budget.dailyWarn = Number(flags['daily-warn']);
    saveConfig(p.config, config);
    console.log(`月度上限 ${config.budget.monthlyCap}，单日提醒 ${config.budget.dailyWarn}`);
  },

  attrib({ flags }) {
    const p = paths(flags);
    const config = loadConfig(p.config);
    const session = need(flags, 'session', '会话 ID 见账本 days[].sessions[].id');
    const product = need(flags, 'product', '产品线键名，见配置 products 下的键（如 sys）');
    config.attribution.sessions[session] = product;
    if (!config.products[product]) {
      config.products[product] = { label: product, class: 'recurring', note: '' };
    }
    saveConfig(p.config, config);
    console.log(`${session} → ${product}（下次 opc report / status 生效）`);
  },
};

function main() {
  const argv = process.argv.slice(2);
  if (!argv.length || argv[0] === '-h' || argv[0] === '--help' || argv[0] === 'help') {
    console.log(HELP);
    return;
  }
  if (argv[0] === '-v' || argv[0] === '--version') {
    console.log(VERSION);
    return;
  }
  const { cmd, flags } = parseArgs(argv);
  const run = commands[cmd];
  if (!run) {
    console.error(`没有这个命令：${cmd}\n`);
    console.log(HELP);
    process.exitCode = 1;
    return;
  }
  try {
    run({ flags });
  } catch (err) {
    console.error(`✗ ${err.message}`);
    process.exitCode = 1;
  }
}

main();
