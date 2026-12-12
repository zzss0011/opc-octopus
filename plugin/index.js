/**
 * opc-octopus — DeepSeek Harness Host plugin (Host-only bundle).
 *
 * v0.2 exposes the local OPC ledger three ways:
 *
 *   opc_status — today's spend, this month's total, balance runway and warnings
 *   opc_report — the monthly markdown report
 *   GET /plugins/opc/status  — the same snapshot as JSON, for the client widget
 *   GET /plugins/opc/report  — the monthly markdown report over HTTP
 *
 * The plugin reads exactly two files from a project directory:
 *
 *   .opc/ledger.json   written by `opc import`
 *   .opc/config.json   written by `opc init`
 *
 * It never writes a file and never collects telemetry. The HTTP routes are
 * registered only when a web carrier is present, and answer read-only JSON.
 * Every failure is turned into a readable Chinese message; `execute` never throws.
 *
 * The core library lives one level up in this repository (`../src/index.js`).
 * A local-directory DSH installation links the checkout, so that relative import
 * resolves without an extra dependency. When the plugin is published under its
 * own package name, the loader falls back to the `opc-octopus` package.
 */

import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Cordis plugin name; keep in sync with package.json and cordis.patch.yml. */
export const name = 'opc-octopus';

/** The Host must provide the tool registry; without it the plugin stays inactive. */
export const inject = ['tools'];

const LEDGER_REL = '.opc/ledger.json';
const CONFIG_REL = '.opc/config.json';
const PLUGIN_PACKAGE = 'opc-octopus';
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const CORE_SYMBOLS = Object.freeze([
  'loadLedger',
  'loadConfig',
  'aggregate',
  'renderReport',
  'status',
  'formatStatus',
]);

/**
 * Tool output schema shared by both tools. The value is always `{ text }`:
 * plain text for `opc_status`, markdown for `opc_report`.
 */
const TEXT_OUTPUT = Object.freeze({
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      text: {
        type: 'string',
        description: '要展示给用户的文本；opc_report 返回 markdown。',
      },
    },
    required: ['text'],
  },
  render(_args, value) {
    const text = value && typeof value === 'object' && typeof value.text === 'string' ? value.text : '';
    return [{ type: 'text', text }];
  },
});

/**
 * Load the core library once, lazily, without failing module evaluation.
 * A missing core must not prevent the plugin row from loading: the tools stay
 * registered and explain what is wrong when called.
 */
const corePromise = loadCore();

export function apply(ctx) {
  return ctx.effect(() => {
    const disposers = [
      ctx.tools.register(createStatusTool(ctx)),
      ctx.tools.register(createReportTool(ctx)),
    ];
    const webServer = typeof ctx.get === 'function' ? ctx.get('webServer') : undefined;
    if (webServer && typeof webServer.register === 'function') {
      disposers.push(webServer.register({
        kind: 'exact',
        path: '/plugins/opc/status',
        resource: createStatusResource(ctx),
      }));
      disposers.push(webServer.register({
        kind: 'exact',
        path: '/plugins/opc/report',
        resource: createReportResource(ctx),
      }));
    }
    return () => {
      for (const dispose of disposers) {
        try {
          dispose();
        } catch {
          // The registration was already disposed by the owning context.
        }
      }
    };
  });
}

/** The project directory used by the HTTP routes: `?dir=` or the process cwd. */
function routeDirectory(url) {
  const raw = url.searchParams.get('dir');
  if (raw) {
    const expanded = expandHome(raw);
    return path.isAbsolute(expanded) ? path.normalize(expanded) : path.resolve(process.cwd(), expanded);
  }
  return process.cwd();
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/** GET /plugins/opc/status → the same snapshot as opc_status, as JSON. */
function createStatusResource(ctx) {
  return async function statusResource(request) {
    try {
      const url = new URL(request.url, 'http://localhost');
      const loaded = await corePromise;
      if (!loaded.core) return json({ ok: false, error: missingCoreMessage(loaded.failures) }, 500);

      const root = routeDirectory(url);
      const paths = ledgerPaths(root);
      if (!existsSync(paths.ledger) || !existsSync(paths.config)) {
        return json({
          ok: false,
          error: missingFilesMessage(paths) || '没有找到 .opc/ 账本',
          files: { ledger: existsSync(paths.ledger), config: existsSync(paths.config) },
          root,
        }, 404);
      }
      const ledger = loaded.core.loadLedger(paths.ledger);
      const config = loaded.core.loadConfig(paths.config);
      const snapshot = loaded.core.status({ ledger, config, today: localDate() });
      return json({
        ok: true,
        root,
        updatedAt: new Date().toISOString(),
        today: snapshot.date,
        month: snapshot.month,
        todayCost: snapshot.todayCost,
        todayCalls: snapshot.todayCalls,
        monthCost: snapshot.monthCost,
        monthlyCap: snapshot.monthlyCap,
        balance: snapshot.balance,
        daysLeft: snapshot.daysLeft,
        avgDayCost: snapshot.avgDayCost,
        warnings: snapshot.warnings,
        products: snapshot.products.map(p => ({
          product: p.product,
          label: p.label,
          labelEn: p.labelEn,
          cost: p.cost,
          calls: p.calls,
        })),
      });
    } catch (error) {
      return json({ ok: false, error: `读取 OPC 账本失败：${describeError(error)}` }, 500);
    }
  };
}

/** GET /plugins/opc/report?month=YYYY-MM&lang=zh|en → markdown. */
function createReportResource(ctx) {
  return async function reportResource(request) {
    try {
      const url = new URL(request.url, 'http://localhost');
      const loaded = await corePromise;
      if (!loaded.core) {
        return new Response(missingCoreMessage(loaded.failures), { status: 500, headers: { 'content-type': 'text/plain; charset=utf-8' } });
      }
      const root = routeDirectory(url);
      const paths = ledgerPaths(root);
      const missing = missingFilesMessage(paths);
      if (missing) return new Response(missing, { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });

      const month = url.searchParams.get('month') || undefined;
      const lang = url.searchParams.get('lang') === 'en' ? 'en' : 'zh';
      const ledger = loaded.core.loadLedger(paths.ledger);
      const config = loaded.core.loadConfig(paths.config);
      const markdown = loaded.core.renderReport({ ledger, config, month, lang });
      return new Response(markdown, { status: 200, headers: { 'content-type': 'text/markdown; charset=utf-8', 'cache-control': 'no-store' } });
    } catch (error) {
      return new Response(`生成 OPC 月报失败：${describeError(error)}`, { status: 500, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
  };
}

function createStatusTool(ctx) {
  return {
    name: 'opc_status',
    description:
      '读取本地 OPC 账本（.opc/ledger.json + .opc/config.json），显示今天花了多少、本月累计、余额还能撑几天、' +
      '以及预算告警和今天各产品线的花费。只读、离线。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        dir: {
          type: 'string',
          description:
            '包含 .opc/ 的项目目录；绝对路径，或相对当前会话工作目录的路径。默认使用当前会话工作目录。',
        },
      },
    },
    output: TEXT_OUTPUT,
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      try {
        const input = normalizeArgs(args);
        const loaded = await corePromise;
        if (!loaded.core) return { text: missingCoreMessage(loaded.failures) };

        const root = await resolveProjectDir(input.dir, ctx, exec);
        const paths = ledgerPaths(root);
        const missing = missingFilesMessage(paths);
        if (missing) return { text: missing };

        const ledger = loaded.core.loadLedger(paths.ledger);
        const config = loaded.core.loadConfig(paths.config);
        const snapshot = loaded.core.status({ ledger, config, today: localDate() });
        return { text: loaded.core.formatStatus(snapshot) };
      } catch (error) {
        return { text: `读取 OPC 账本失败：${describeError(error)}` };
      }
    },
  };
}

function createReportTool(ctx) {
  return {
    name: 'opc_report',
    description:
      '读取本地 OPC 账本，生成指定月份的 markdown 月报（默认当前月）。只读、离线。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        month: {
          type: 'string',
          description: '账期，格式 YYYY-MM，例如 2026-12；默认当前月。',
        },
        dir: {
          type: 'string',
          description:
            '包含 .opc/ 的项目目录；绝对路径，或相对当前会话工作目录的路径。默认使用当前会话工作目录。',
        },
      },
    },
    output: TEXT_OUTPUT,
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      try {
        const input = normalizeArgs(args);
        const month = typeof input.month === 'string' ? input.month.trim() : '';
        if (month && !MONTH_PATTERN.test(month)) {
          return { text: `month 参数应为 YYYY-MM（例如 2026-12），收到：${JSON.stringify(input.month)}` };
        }

        const loaded = await corePromise;
        if (!loaded.core) return { text: missingCoreMessage(loaded.failures) };

        const root = await resolveProjectDir(input.dir, ctx, exec);
        const paths = ledgerPaths(root);
        const missing = missingFilesMessage(paths);
        if (missing) return { text: missing };

        const ledger = loaded.core.loadLedger(paths.ledger);
        const config = loaded.core.loadConfig(paths.config);
        const target = month || localMonth();
        const report = loaded.core.aggregate(ledger, target);
        const markdown = loaded.core.renderReport({ ledger, config, month: target });
        const coverage = report.nDays
          ? `覆盖 ${report.firstDate} 至 ${report.lastDate}，共 ${report.nDays} 天`
          : '本月没有记录';
        const footer = `---\n\n数据来源：\`${paths.ledger}\`（只读；${coverage}）。`;
        return { text: `${markdown.trimEnd()}\n\n${footer}\n` };
      } catch (error) {
        return { text: `生成 OPC 月报失败：${describeError(error)}` };
      }
    },
  };
}

function missingCoreMessage(failures) {
  const detail = failures && failures.length ? failures.join('；') : '未知原因';
  return (
    `找不到 opc-octopus 核心库：${detail}\n` +
    '请从 opc-octopus 仓库的 plugin/ 目录安装本插件（本地目录安装会链接整个 checkout），' +
    `或先把 ${PLUGIN_PACKAGE} 安装为依赖。`
  );
}

async function loadCore() {
  const attempts = [];
  attempts.push({
    label: '仓库内 ../src/index.js',
    spec: new URL('../src/index.js', import.meta.url).href,
  });
  // A package's own name resolves to itself, so this fallback only makes sense
  // when the plugin is published under a different package name.
  if (readOwnPackageName() !== PLUGIN_PACKAGE) {
    attempts.push({ label: `已安装的 ${PLUGIN_PACKAGE} 包`, spec: PLUGIN_PACKAGE });
  }

  const failures = [];
  for (const attempt of attempts) {
    try {
      const mod = await import(attempt.spec);
      const missing = CORE_SYMBOLS.filter(key => typeof mod[key] !== 'function');
      if (missing.length === 0) {
        return { core: mod, failures };
      }
      failures.push(`${attempt.label}：缺少 ${missing.join('、')}`);
    } catch (error) {
      failures.push(`${attempt.label}：${describeError(error)}`);
    }
  }
  return { core: null, failures };
}

function readOwnPackageName() {
  try {
    const manifest = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
    return typeof manifest.name === 'string' ? manifest.name : null;
  } catch {
    return null;
  }
}

/** Resolve an explicit or session directory; absolute dirs never touch the session service. */
async function resolveProjectDir(rawDir, ctx, exec) {
  const dir = typeof rawDir === 'string' ? rawDir.trim() : '';
  if (!dir) return sessionDirectory(ctx, exec);
  const expanded = expandHome(dir);
  if (path.isAbsolute(expanded)) return path.normalize(expanded);
  return path.resolve(await sessionDirectory(ctx, exec), expanded);
}

async function sessionDirectory(ctx, exec) {
  try {
    const workingDirectory = typeof ctx.get === 'function' ? ctx.get('workingDirectory') : undefined;
    if (workingDirectory && exec && exec.agent && typeof workingDirectory.ensure === 'function') {
      return await workingDirectory.ensure(exec.agent, exec.signal);
    }
    if (workingDirectory && typeof workingDirectory.defaultDirectory === 'string') {
      return workingDirectory.defaultDirectory;
    }
  } catch {
    // An unavailable project directory must not break the tool.
  }
  return process.cwd();
}

function expandHome(dir) {
  if (dir === '~') return os.homedir();
  if (dir.startsWith('~/') || dir.startsWith('~\\')) return path.join(os.homedir(), dir.slice(2));
  return dir;
}

function ledgerPaths(root) {
  return {
    root,
    ledger: path.join(root, '.opc', 'ledger.json'),
    config: path.join(root, '.opc', 'config.json'),
  };
}

function missingFilesMessage(paths) {
  const notes = [];
  if (!existsSync(paths.ledger)) {
    notes.push(`没有找到 ${LEDGER_REL}（${paths.ledger}）。请先在项目根目录运行 \`opc import\`。`);
  }
  if (!existsSync(paths.config)) {
    notes.push(`没有找到 ${CONFIG_REL}（${paths.config}）。请先运行 \`opc init\`。`);
  }
  return notes.join('\n');
}

function normalizeArgs(raw) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch {
      // Fall through to an empty argument object.
    }
  }
  return {};
}

function localDate(date = new Date()) {
  const pad = value => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function localMonth(date = new Date()) {
  return localDate(date).slice(0, 7);
}

function describeError(error) {
  if (error && typeof error.message === 'string' && error.message) return error.message;
  return String(error);
}
