# 变更记录

本文件只记「用户能感觉到的东西」：命令、输出、文件格式、插件行为。
内部重构不单独占一行。

## 0.2.3 — 2026-12-12

- **`opc init` 直接导入真账**：自动读本机 DSH 账本（`~/.dsh/storages/cost-meter/ledger.json`），
  装完第一眼看到的就是自己的数字，不再是空账本或样例。用别的账本：`opc init --from <ledger.json>`；
  只想要空账本：`opc init --no-import`。
- **不再替用户编预算**：新配置的 `budget.monthlyCap` / `dailyWarn` 默认为空，账单条显示「本月 ¥34.64」
  而不带一个凭空捏的 `/¥200`；要用上限自己设 `opc budget set 500`。月报里没设上限写「未设置」。
- README 首屏改成「真账三步」：`init → status → report`；脱敏样例挪到末尾，并注明「不碰你的真实数据」。

## 0.2.2 — 2026-12-12

- **修掉账单条「HTTP 404」**：两条路由改为等 `webServer` 服务就绪后再注册（此前插件加载早于服务启动，
  路由从未注册，浏览器只能拿到服务器兜底 404）。
- 路由默认目录改为「最近一个真的带 `.opc/ledger.json` 的会话目录」，其次是 DSH 默认工作目录；
  桌面端的宿主 cwd 是 profile 目录，以前会误报「账本未接入」。
- 两条路由声明 `auth: 'anonymous'`：只绑 loopback、只读、只返回下面这些数字，因为桌面窗口里的
  fetch 不保证带页面 cookie。

## 0.2.1 — 2026-12-12

- 适配 DeepSeek Harness **0.3.0-rc.1**：插件包声明 `engines.dsh: ^0.3.0-rc.1`，明确支持范围。
- 插件与内核代码无需改动（只依赖 `node:` 内置模块与 DSH 稳定的工具 / 路由 / 插槽接口）。
- 账单条落点 `conversation.composer.dock` 已在 0.3.0-rc.1 的插槽目录中复核。
- 修插件安装方式：以 `link:` 安装时插件直接指向 checkout，`../src/index.js` 可用；被**复制**安装时改为
  按包名导入 `opc-octopus`（`plugin/package.json` 增加 `dependencies.opc-octopus = file:..`）。
  两种方式都解析不到时，工具仍会注册并给出可操作的错误提示，而不是让整个 bundle 加载失败。
- 账单条与两条 HTTP 路由的默认目录改为 DSH 默认工作目录（此前取宿主进程 cwd，常导致「账本未接入」）。

## 0.2.0 — 2026-12-12

这次的重点是「看得见」，其次才是新功能。

### 插件：输入框下方常驻账单条

- 安装后在输入框正下方出现一行：`● 本月 ¥34.64/¥200 · 今天 ¥7.42 · 3.4 天 ▸`。
- 点击展开：月度预算进度条、今天/余额/还能撑几天、告警、产品线花费排行（带占比条）。
- 数据来自插件注册的同源只读接口 `GET /plugins/opc/status`，60 秒自动刷新，不收集任何遥测。
- 没接入账本时显示可操作的提示（`先运行 opc init && opc import`），而不是空白。
- 没装浏览器端时插件仍可只用两个工具：`opc_status`、`opc_report`。

### 命令行

- 新增 `opc reconcile --invoice <账单.csv>`：账本 vs 供应商账单，逐日、逐产品线找差异；对不上时退出码为 1，可直接接 CI。
- 新增 `opc import --csv <账单.csv>`：任何能导出 CSV 的计费系统都能进来（中英文表头都认）。
- `opc report --verbose`：附录里打印「会话代号 → 真实会话 ID」对照；默认只出现 `S01`、`S02`。

### 月报改版

- 新增第 4 节「下个月该不该再接管一次？」：接管 / 日常 / 余额三条硬判据，每条给判定和依据。
- 低于 ¥1 的金额显示为 `< ¥1`，且不再做「约 xx/月」的外推（三天数据外推一个月是谎言）。
- 会话默认脱敏成代号；报表里不再出现完整 UUID。
- 新增加载期提示：数据不足 7 天时明确写出「比例只作方向参考」。

### 内核

- 新增 `src/csv.js`、`src/import-csv.js`、`src/reconcile.js`，均可单独 import。
- `renderReport()` 签名不变，新增可选 `verbose`；新增导出 `values()`、`decisions()`、`fmtMoney()`。
- 37 个测试通过（新增 14 个：对账 8、CSV 导入 6）。

## 0.1.0 — 2026-12-12

- 第一版：账本内核、`opc` 命令行（init/import/report/status/budget/attrib）、中英双语月报、
  DSH 插件（`opc_status`、`opc_report` 两个只读工具）、样例账本与样例信。
