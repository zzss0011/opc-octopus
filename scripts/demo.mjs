/**
 * 本地演示：一个进程里把「每天看的」和「每月看的」都打出来。
 *
 * 用法（真 Node）：      node scripts/demo.mjs
 * 用法（DSH 内置运行时）：设置 ELECTRON_RUN_AS_NODE=1 后用它跑本文件
 *
 * 环境变量：
 *   DEMO_MONTH=2026-12  DEMO_TODAY=2026-12-12  DEMO_LANG=zh|en  DEMO_LINES=60
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadLedger, loadConfig, renderReport, status, formatStatus } from '../src/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');

const month = process.env.DEMO_MONTH || '2026-12';
const today = process.env.DEMO_TODAY || '2026-12-12';
const lang = process.env.DEMO_LANG === 'en' ? 'en' : 'zh';
const maxLines = Number(process.env.DEMO_LINES || 60);

const ledger = loadLedger(path.join(root, 'examples', 'sample-ledger.json'));
const config = loadConfig(path.join(root, 'examples', 'sample-config.json'));

const statusText = formatStatus(status({ ledger, config, today, month, lang }));
const report = renderReport({ ledger, config, month, lang });
const lines = report.split('\n');
const shown = lines.slice(0, maxLines).join('\n');

const bar = lang === 'en' ? '─'.repeat(56) : '─'.repeat(56);
const out = [];
out.push(bar);
out.push(lang === 'en' ? ' opc status  (the 5-second screen)' : ' opc status （每天 5 秒看的那一屏）');
out.push(bar);
out.push(statusText);
out.push('');
out.push(bar);
out.push(lang === 'en' ? ` opc report  (first ${maxLines} lines of ${lines.length})` : ` opc report （${lines.length} 行里的前 ${maxLines} 行）`);
out.push(bar);
out.push(shown);
if (lines.length > maxLines) out.push(lang === 'en' ? `\n… (${lines.length - maxLines} more lines)` : `\n…（还有 ${lines.length - maxLines} 行）`);
out.push('');
out.push(lang === 'en' ? 'Next: point it at your own ledger' : '下一步：换成你自己的账本');
out.push(lang === 'en'
  ? '  node bin/opc.js import --from <dsh-ledger.json> --dir .demo'
  : '  node bin/opc.js import --from <DSH账本.json> --dir .demo');
out.push(lang === 'en' ? '  node bin/opc.js report --dir .demo' : '  node bin/opc.js report --dir .demo');
out.push('');

process.stdout.write(out.join('\n'));
