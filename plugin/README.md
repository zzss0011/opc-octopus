# opc-octopus — a DeepSeek Harness plugin for the local OPC ledger

A Host-only DSH bundle that exposes the local OPC spend ledger as two **read-only** tools:
`opc_status` and `opc_report`. It answers "what did I spend today, how much is left this
month, and how long will the balance last?" without leaving the conversation.

## What it adds

| Tool | Arguments | Returns |
|---|---|---|
| `opc_status` | `dir?` | Plain text: today's cost and calls, this month's total and cap, balance and runway, `⚠` warnings, today's cost by product line. |
| `opc_report` | `month?`, `dir?` | The monthly markdown report (same content as `opc report`) plus a one-line data-source footer. |

Both tools only read files. They never write, never start a process, and never use the network.

## The bill chip (v0.2)

The plugin also ships a browser half (`client.js`) that puts one line **under the composer**:

```
● 本月 ¥34.64/¥200.00 · 今天 ¥7.42 · 3.4 天 ▸
```

Click it to expand: monthly budget progress, today's spend, balance and runway, warnings, and the
product-line ranking with bars. It refreshes every 60 seconds and reads the same two files.

The browser half loads data from a same-origin read-only route registered by the Host half:

- `GET /plugins/opc/status` → JSON snapshot (same numbers as `opc_status`)
- `GET /plugins/opc/report?month=YYYY-MM&lang=zh|en` → the markdown letter

Both routes accept `?dir=<project>`; without it they use the Host process working directory.
If `.opc/` is missing the chip renders an actionable hint instead of an empty box.

## Requirements

- DeepSeek Harness desktop with plugin support.
- Node.js 18+ (DSH ships its own runtime; nothing to install).
- The `opc-octopus` core library, resolved one of two ways:
  - **Linked checkout** (the supported local mode): the plugin directory is linked to the
    repository, so `../src/index.js` resolves. Install with a `link:` target, not a copy.
  - **Published package**: `dsh plugin add opc-octopus-dsh` installs `opc-octopus` as a
    dependency and the loader imports it by package name.
  If neither resolves, the two tools stay registered and answer with a clear "core library not
  found" message instead of failing the bundle.
- A project whose ledger was already created: run `opc init` and `opc import` there first.

## Install

### Plugin Manager (linked checkout — recommended for this repository)

1. Open **Settings → Plugins** (or the Plugins panel).
2. Choose **Add plugin → local directory** and point it at `<path-to-opc-octopus>/plugin`.
3. Make sure the install is a **link**, not a copy. With the plugin-manager API that is
   `install_bundle` with target `link:<path-to-opc-octopus>/plugin`; a plain path target is copied
   into the profile and cannot see `../src/`.
4. Confirm the bundle **OPC ledger** appears in the list and the two tools are available.
5. If you replaced an already installed copy, restart DSH — the previous JavaScript stays in the
   process module cache until then.

There is no build step, no dependency install, and no install script. A new bundle can activate
through HMR; replacing an already installed package requires a restart to load the new JavaScript.

### CLI (a published bundle)

```bash
dsh plugin --profile desktop add opc-octopus-dsh
```

This form requires the plugin to be published to a registry. For a checkout of this repository use
the local-directory install above.

### How DSH recognizes the plugin

- `package.json` declares `"dsh": { "bundle": { "patch": "./cordis.patch.yml" } }`.
- `cordis.patch.yml` inserts one Loader entry:
  `{ id: opc-octopus, name: opc-octopus-dsh, config: {} }` — the `name` matches the package name.
- Installation registers the bundle in the profile's `bundles`/`dependencies`; the Loader reads the
  patch, imports `index.js`, and calls the Host-plugin export form `apply(ctx)`.
- `index.js` declares `inject = ['tools']` and registers both tools through `ctx.tools.register(...)`
  inside `ctx.effect(...)`; unloading the plugin disposes exactly those registrations.
- Plugin Manager reads `meta.title` / `meta.description` from the exported `./locale/*.json` and the
  icon from `./icon` **without activating** the bundle. This bundle declares no `meta.detail`, so its
  details page shows this README.

Do not edit the profile by hand to enable the plugin; use Plugin Manager or the CLI.

## Using the tools

`dir` is the project directory that contains `.opc/`. It may be absolute or relative to the current
session working directory. Omit it to use the session working directory.

```text
# Today's snapshot for the current project
opc_status

# Snapshot for another checkout
opc_status { "dir": "D:/work/my-project" }

# This month's report
opc_report

# A specific month
opc_report { "month": "2026-12", "dir": "D:/work/my-project" }
```

`month` must be `YYYY-MM`; an invalid value returns a clear message instead of a report.

If the files are missing, the tool still returns a result and names what to do:

```text
没有找到 .opc/ledger.json（.../project/.opc/ledger.json）。请先在项目根目录运行 `opc import`。
```

## Where the data comes from

- `.opc/ledger.json` — the local ledger written by `opc import`.
- `.opc/config.json` — budget, product lines, and attribution written by `opc init`.

Both files stay on this machine. The plugin opens them read-only and sends nothing anywhere.
**This plugin does not use the network and does not collect data.**

## Demo

`demo/.opc/` contains a copy of the repository's `examples/sample-ledger.json` and
`examples/sample-config.json` (synthetic, anonymised data for 2026-12-09 through 2026-12-12).
Use it to try the tools without a real ledger:

```text
opc_report { "month": "2026-12", "dir": "<repository>/plugin/demo" }
```

`opc_status` on the demo is only interesting on one of those four dates: "today" is the real system
date, so on any other day the demo reports ¥0.00 spent today.

## Package layout

```text
plugin/
├── package.json        manifest: dsh.bundle.patch, exports, files
├── cordis.patch.yml    inserts the opc-octopus Loader entry
├── index.js            Host plugin: apply(), two read-only tools
├── locale/en.json      display metadata (English)
├── locale/zh.json      display metadata (Chinese)
├── icon.svg            original 36×36 icon
├── demo/.opc/          copy of the example ledger and config
└── README.md           this file (the details-page fallback)
```

## Limitations

- The tools are read-only: they cannot import, edit, or repair a ledger.
- Both tools render the report in Chinese; the core library also ships an English renderer
  (`renderReport({ lang: 'en' })`), which the tools do not expose yet.
- The relative `../src/index.js` import is what makes a single linked local install work. Publishing
  this package on its own requires the core library to be installed separately: the plugin package is
  named `opc-octopus-dsh`, so it is never the core library itself and the fallback import of
  `opc-octopus` always refers to the real core package.
- Rendered icons and the details page were not checked in a running DSH profile from this build;
  install and inspect them with Plugin Manager.

## License

Apache-2.0.

---

# opc-octopus — 本地 OPC 账本的 DeepSeek Harness 插件

一个 Host-only 的 DSH 插件包，把本地 OPC 账本变成两个**只读**工具：`opc_status` 和
`opc_report`。不用离开对话，就能知道今天花了多少、本月还剩多少、余额还能撑几天。

## 它提供什么

| 工具 | 参数 | 返回 |
|---|---|---|
| `opc_status` | `dir?` | 纯文本：今天的花费与调用次数、本月累计与上限、余额与可用天数、`⚠` 告警、今天各产品线的花费。 |
| `opc_report` | `month?`、`dir?` | markdown 月报（与 `opc report` 同源），末尾附一行数据来源。 |

两个工具都只读文件：不写文件、不启动进程、不联网。

## 输入框下方的账单条（v0.2）

插件还带一个浏览器端（`client.js`），在**输入框正下方**常驻一行：

```
● 本月 ¥34.64/¥200.00 · 今天 ¥7.42 · 3.4 天 ▸
```

点开看：月度预算进度、今天花费、余额与可用天数、告警、产品线花费排行（带占比条）。每 60 秒刷新，读的还是那两个文件。

浏览器端的数据来自 Host 端注册的同源只读路由：

- `GET /plugins/opc/status` → JSON 快照（与 `opc_status` 同一份数字）
- `GET /plugins/opc/report?month=YYYY-MM&lang=zh|en` → markdown 月报

两个路由都接受 `?dir=<项目目录>`；不传时用 Host 进程的工作目录。`.opc/` 不存在时，账单条显示可操作的提示，而不是空白。

## 前置条件

- 支持插件的 DeepSeek Harness 桌面端。
- Node.js 18+（DSH 自带运行时，无需另装）。
- 核心库必须位于本包的 `../src/index.js`，也就是说请从仓库里直接安装 `plugin/`，不要把它复制到
  别处。本地目录安装会链接整个 checkout，相对 import 才能解析；一旦把目录搬走，工具仍会注册，
  但调用时会明确提示"找不到核心库"。
- 项目里已经有账本：先运行 `opc init` 和 `opc import`。

## 安装

### 插件管理器（本仓库推荐）

1. 打开 **设置 → 插件**（或插件面板）。
2. 选择 **添加插件 → 本地目录**。
3. 选中 `<opc-octopus 仓库>/plugin`。
4. 确认列表中出现 **OPC 账本**，两个工具即可使用。

没有构建步骤、没有依赖安装、没有安装脚本。新插件包可能通过 HMR 直接生效；替换已安装的包需要
重启 DSH 才能加载新的 JavaScript。

### 命令行（已发布的插件包）

```bash
dsh plugin --profile desktop add opc-octopus-dsh
```

这条命令要求插件已发布到 registry。本仓库的 checkout 请用上面的本地目录安装。

### DSH 如何识别这个插件

- `package.json` 声明 `"dsh": { "bundle": { "patch": "./cordis.patch.yml" } }`。
- `cordis.patch.yml` 插入一条 Loader 条目：`{ id: opc-octopus, name: opc-octopus-dsh, config: {} }`，
  其中 `name` 与包名一致。
- 安装会把 bundle 写进 profile 的 `bundles` / `dependencies`；Loader 读取 patch、import
  `index.js`，并调用 Host 插件导出形式 `apply(ctx)`。
- `index.js` 声明 `inject = ['tools']`，并在 `ctx.effect(...)` 内通过 `ctx.tools.register(...)`
  注册两个工具；卸载插件时只回收这两个注册。
- 插件管理器在**不激活**插件的情况下，从导出的 `./locale/*.json` 读取 `meta.title` /
  `meta.description`，从 `./icon` 读取图标。本插件没有声明 `meta.detail`，详情页回退显示本
  README。

不要手改 profile 来启用插件；请用插件管理器或命令行。

## 用法

`dir` 是包含 `.opc/` 的项目目录，可以是绝对路径，也可以相对当前会话工作目录。省略时使用会话
工作目录。

```text
# 当前项目今天的快照
opc_status

# 另一个 checkout
opc_status { "dir": "D:/work/my-project" }

# 本月月报
opc_report

# 指定月份
opc_report { "month": "2026-12", "dir": "D:/work/my-project" }
```

`month` 必须是 `YYYY-MM`；格式不对会直接返回清晰的提示，而不是强行生成月报。

文件缺失时工具仍会返回结果，并说明下一步：

```text
没有找到 .opc/ledger.json（.../project/.opc/ledger.json）。请先在项目根目录运行 `opc import`。
```

## 数据从哪里来

- `.opc/ledger.json` —— `opc import` 写出的本地账本。
- `.opc/config.json` —— `opc init` 写出的预算、产品线与归属配置。

两个文件都留在本机。插件只以只读方式打开它们，不向外发送任何内容。
**本插件不联网、不收集数据。**

## 示例数据

`demo/.opc/` 是仓库 `examples/sample-ledger.json` 与 `examples/sample-config.json` 的副本
（2026-12-09 至 2026-12-12 的合成、脱敏数据）。没有真实账本时可以直接试用：

```text
opc_report { "month": "2026-12", "dir": "<仓库>/plugin/demo" }
```

`opc_status` 只在那四天里有意义："今天"取真实系统日期，其他日期跑 demo 会显示今天 ¥0.00。

## 包结构

```text
plugin/
├── package.json        清单：dsh.bundle.patch、exports、files
├── cordis.patch.yml    插入 opc-octopus Loader 条目
├── index.js            Host 插件：apply()、两个只读工具
├── locale/en.json      显示元数据（英文）
├── locale/zh.json      显示元数据（中文）
├── icon.svg            自绘 36×36 图标
├── demo/.opc/          示例账本与配置的副本
└── README.md           本文件（详情页回退内容）
```

## 限制

- 工具是只读的：不能导入、修改或修复账本。
- 两个工具目前只出中文月报；核心库已有英文渲染（`renderReport({ lang: 'en' })`），插件尚未暴露该参数。
- 相对导入 `../src/index.js` 是"单包 + 本地链接安装"能工作的原因。若要单独发布本包，需要另外
  安装核心库：本包名是 `opc-octopus-dsh`，永远不是核心库本身，所以回退 import 的 `opc-octopus`
  一定指向真正的核心包。
- 本次构建没有在运行中的 DSH profile 里检查图标与详情页的实际渲染；请在插件管理器中安装后自行
  确认。

## 许可证

Apache-2.0。
