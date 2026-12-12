# OPC 八爪鱼

> 一个人，八条触手。每条触手要单独活着，也都能单独断掉。
>
> **Octopus** — the AI ledger for one-person companies.

[中文](#中文) | [English](#english)

---

<a id="中文"></a>

## 中文

### 这是给谁用的

你一个人（或者两三个人），同时在维护 3–8 个 AI 产品：一个给自己用的工具、一个客户的定制系统、一个刚上线的小应用、一个还没想好要不要继续的试验。

每个月付给 AI 的钱不多——几十到几百块——但你**说不清**三件事：

1. 这几条产品线里，**哪条值得继续投**？
2. 余额还能撑几天？哪个 provider 抽风会让哪条线直接停摆？
3. 这个月的钱，**该给谁**？

企业用平台治理（预算、审批、账单中心）回答这些问题。你没有平台治理，也不需要——**你需要的是能看懂的一本账。**

### 它解决的不是"看见花了多少钱"

账已经能看见了。缺的是账后面的三个判断：

| 你要的 | 现在的普遍状态 | 八爪鱼的做法 |
|---|---|---|
| 哪条线在赚 | 按时间排列的条形图 | 按**产品线**记账，一行一条线 |
| 还能撑几天 | 月底才发现余额 | 每天一个数：**余额 ÷ 日均** |
| 该砍谁 | 列出所有会话 | 一封月报，**只回答该砍谁** |

### 30 秒上手

不需要数据库、不需要服务、不需要 API key。数据是本地的一个 JSON 文件。

```bash
git clone https://github.com/zzss0011/opc-octopus && cd opc-octopus

node bin/opc.js init                          # 生成 .opc/config.json（额度、产品线）
node bin/opc.js import --from <账单.json>      # 从本地账本导入一次（可对 DSH 账本）
node bin/opc.js report                        # 出月报（markdown）
node bin/opc.js status                        # 每天看一眼的那一行
```

Windows 上没有 Node 也能先看效果——它借用 DeepSeek Harness 自带的运行时，跑脱敏样例：

```bat
scripts\demo.cmd
```

macOS / Linux：

```bash
bash scripts/demo.sh
```

### 它长什么样

不是仪表盘，不是数据库——是**30 秒能读完、读完知道下一步干什么的一页纸**：

> **先说结论**
> - 4 天，8 条产品线，16 个会话，3,545 次调用，花了 **¥32.82**
> - **98.1% 是一次性投入**：一套已有系统的接管（¥23.96）+ 一个客户端 App（¥3.53）+ 自有 App 迭代（¥2.79）
> - 真正日常运转只有 **¥0.63**
> - 两个未来：只保持日常 → **约 ¥4.72/月**；每月都来一次接管 → **约 ¥246.17/月**

完整样例（中英双语、脱敏数据）：[`examples/2026-12-letter.md`](examples/2026-12-letter.md) · [`examples/2026-12-letter.en.md`](examples/2026-12-letter.en.md)

数字全部由代码从账本反算——`opc report` 跑一遍就能验证，没有手工填的格子。

### 数据形状（也是隐私边界）

```json
{
  "version": 1,
  "currency": "CNY",
  "balance": { "amount": 200, "date": "2026-12-12" },
  "days": {
    "2026-12-09": {
      "calls": 901, "input": 2013340, "output": 802110, "cacheRead": 115200000,
      "cost": 14.4447,
      "sessions": [
        { "id": "s13", "product": "sys", "cost": 9.0123, "calls": 512 }
      ]
    }
  }
}
```

只记「哪天、哪个产品线、花了多少」。**不存 API key，不存 prompt，不存模型回复**——所以即使这个文件被看到，也看不到你在做什么。

### 三条硬约束

1. **不读文档就能用。** 装上，跑一次，出一封信。没有必填配置文件。
2. **默认安全。** 没有网络请求、没有遥测、没有账号。数据只在你自己的机器上。
3. **随时可删。** 所有数据在一个目录，删掉就没了，没有卸载向导、没有残留。

### 现在有什么，没有什么

**有：**

- 可运行的 v0.2：账本读写、聚合、双语月报、状态屏、对账、CSV 导入、CLI、37 个测试
- 脱敏样例：`examples/sample-ledger.json` + `examples/sample-config.json` + 两封加密样月报
- DeepSeek Harness 插件：输入框下方常驻账单条（点开看产品线排行）+ `opc_status` / `opc_report` 两个工具（`plugin/`）
- 方法论与语义约定：[`docs/01-why-accounting.md`](docs/01-why-accounting.md)、[`docs/02-semconv.md`](docs/02-semconv.md)

**没有（别被这个 README 骗了）：**

- 没有独立的 Web 界面（只有输入框下方那一行账单，以及命令行）、没有多用户、没有企业权限体系。
- 不会拦你的请求、不做网关、不做限流——它是**账本**，不是引擎。你的请求该走哪走哪。
- 没有收入/毛利的自动采集（第一期靠手工填一行）。
- 没有云同步：数据只在本机。

**为什么先定"账本怎么算"，再写代码：** 这个项目的成败不在代码，在**「一笔调用怎么被记成一行账」**。定义错了，代码写得再漂亮也是错的。所以语义约定和实现是一起发布的，任何一个字段的改动都要同时改这三样：定义、测试、样例月报。

### 和别的工具的区别

LiteLLM / Kong / Higress 这类是**引擎**：它们替你转发请求，顺手记账。八爪鱼是**表**：你继续用任何模型、任何框架，它只回答"这些钱该记在哪"。

两者不冲突——引擎可以把自己的账本喂给八爪鱼出人看的月报。

### 路线图

| 版本 | 内容 | 状态 |
|---|---|---|
| v0.1 | 内核 + CLI + 测试 + 脱敏样例 + 双语月报 + DSH 插件 | 已发布 |
| v0.2 | 对账（台账 vs 供应商账单）、CSV 导入、决策规则、输入框下方账单条 | 当前 |
| v0.3 | 收入侧：一行 CSV 接月度收入，自动算毛利与「成本增速 / 收入增速」 | 计划 |
| v0.4 | 团队版：一人一 key、周报、上限 | 待验证 |
| v1.0 | 语义约定 v1 + 一致性测试套件 | 待验证 |

详见 [`ROADMAP.md`](ROADMAP.md)。

### 参与方式

这个项目最需要的是**真实账本**，不是代码。

1. **带你的账本来**：开一个 issue，贴上你一个月的 AI 花费结构（脱敏即可）。它会直接改变下一版的字段设计。
2. **指出定义错在哪**：`docs/02-semconv.md` 里每个字段都写了"为什么存在"，随便挑一条反驳。
3. **贡献适配**：你用的账单格式不在支持列表里？把它的用量字段写进 issue。
4. **写代码**：`src/` 是纯函数式的核心，接口和语义约定一起冻结。

详见 [`CONTRIBUTING.md`](CONTRIBUTING.md)。

### 关于名字

八爪鱼：一个脑袋，八条触手。一个人管多条产品线，每条要独立存活、独立止损，断了不伤主体。这个隐喻就是全部设计。

---

<a id="english"></a>

## English

### Who it's for

A one-person company (or a team of two or three) running 3–8 AI products at once: a tool for yourself, a client's custom system, a small app that just launched, an experiment you haven't decided on yet.

You spend tens to a few hundred dollars a month on AI, and you can't answer three questions:

1. Which product line deserves more investment?
2. How many days of runway do I have left? Which provider outage kills which line?
3. Where should next month's money go?

Enterprises answer this with platform governance — budgets, approvals, billing centres. You don't have that and don't need it. **You need a ledger you can actually read.**

### It is not about "seeing what you spent"

You can already see that. What's missing is the judgment behind the number:

| What you need | What tools give you today | What Octopus does |
|---|---|---|
| Which line earns | Bar charts sorted by time | Books **by product line**, one row each |
| How long the runway is | You notice the balance at month-end | One number a day: **balance ÷ daily average** |
| What to cut | A list of every session | One monthly letter, **that answers what to cut** |

### 30-second start

No database, no service, no API key. Your data is one JSON file on your machine.

```bash
git clone https://github.com/zzss0011/opc-octopus && cd opc-octopus

node bin/opc.js init                          # creates .opc/config.json (budget, product lines)
node bin/opc.js import --from <ledger.json>    # import once from a local ledger (DSH format supported)
node bin/opc.js report                         # the monthly letter (markdown)
node bin/opc.js status                         # the one line you read every day
```

No Node installed? On Windows the demo borrows the runtime that ships with DeepSeek Harness and runs the anonymised sample:

```bat
scripts\demo.cmd
```

macOS / Linux:

```bash
bash scripts/demo.sh
```

### What it looks like

Not a dashboard, not a database — **one page you can read in 30 seconds and act on**:

> **Bottom line**
> - 4 days, 8 product lines, 16 sessions, 3,545 calls, **¥32.82**
> - **98.1% was one-off**: taking over an existing system (¥23.96) + a client app (¥3.53) + your own app iteration (¥2.79)
> - Running the business day to day cost **¥0.63**
> - Two futures: keep only the routine → **~¥4.72/month**; take over a system every month → **~¥246.17/month**

Full sample (bilingual, anonymised): [`examples/2026-12-letter.md`](examples/2026-12-letter.md) · [`examples/2026-12-letter.en.md`](examples/2026-12-letter.en.md)

Every number is recomputed from the ledger by `opc report`. There are no hand-typed cells.

### Data shape (and privacy boundary)

```json
{
  "version": 1,
  "currency": "CNY",
  "balance": { "amount": 200, "date": "2026-12-12" },
  "days": {
    "2026-12-09": {
      "calls": 901, "input": 2013340, "output": 802110, "cacheRead": 115200000,
      "cost": 14.4447,
      "sessions": [{ "id": "s13", "product": "sys", "cost": 9.0123, "calls": 512 }]
    }
  }
}
```

It records *which day, which product line, how much*. **No API keys, no prompts, no model replies** — someone could read this file and still not know what you're building.

### Three hard constraints

1. **Usable without reading the docs.** Install, run once, get a letter. No mandatory config.
2. **Safe by default.** No network calls, no telemetry, no account. Data stays on your machine.
3. **Deletable at any time.** Everything lives in one directory. Delete it and it's gone — no uninstaller, no leftovers.

### What exists, what doesn't

**Exists:**

- Runnable v0.2: ledger read/write, aggregation, bilingual monthly letter, status screen, reconciliation, CSV import, CLI, 37 tests
- Anonymised sample data: `examples/sample-ledger.json`, `examples/sample-config.json`, two generated letters
- A DeepSeek Harness plugin with an always-visible bill chip under the composer (expandable) plus `opc_status` / `opc_report` tools (`plugin/`)
- Methodology and semantics: [`docs/01-why-accounting.md`](docs/01-why-accounting.md), [`docs/02-semconv.md`](docs/02-semconv.md)

**Doesn't exist (don't be fooled by this README):**

- No standalone web UI (just the composer-bottom chip and the CLI), no multi-user, no enterprise permission model.
- It does not proxy, route or rate-limit your requests. This is a **ledger**, not a gateway.
- No automatic revenue/margin collection yet (v0.3 will take one CSV row).
- No cloud sync: data is local only.

**Why the semantics come with the code:** the hard part is not parsing JSON, it's **deciding what one API call becomes in a ledger**. Get that wrong and beautiful code is still wrong. So the definition ships together with the implementation: any field change touches all three — definition, test, sample letter.

### How it differs

LiteLLM / Kong / Higress are **engines**: they forward your requests and keep books on the side. Octopus is the **books**: keep using whatever model and framework you like; it only answers "which product line does this money belong to".

They compose — an engine's own ledger can feed Octopus to produce a human-readable monthly letter.

### Roadmap

| Version | Content | Status |
|---|---|---|
| v0.1 | Core + CLI + tests + anonymised samples + bilingual letter + DSH plugin | released |
| v0.2 | Reconciliation (ledger vs provider invoice), CSV import, decision rules, composer-bottom bill chip | current |
| v0.3 | Revenue side: one CSV row per month → gross margin and cost-growth / revenue-growth ratio | planned |
| v0.4 | Team edition: per-person keys, weekly reports, caps | to be validated |
| v1.0 | Semconv v1 + conformance test kit | to be validated |

See [`ROADMAP.md`](ROADMAP.md).

### Contributing

The scarcest thing here is **real ledgers**, not code.

1. **Bring your ledger**: open an issue with one month of your AI spend structure (anonymised). It changes the next version's fields directly.
2. **Challenge a definition**: every field in `docs/02-semconv.md` explains why it exists. Pick one and argue with it.
3. **Contribute an adapter**: your billing format isn't supported? Describe its usage fields in an issue.
4. **Write code**: `src/` is a set of pure functions; interfaces freeze together with the semantics.

See [`CONTRIBUTING.md`](CONTRIBUTING.md).

### The name

Octopus: one head, eight arms. One person running several product lines — each must survive on its own, stop-loss on its own, and break without killing the body. That metaphor is the whole design.

## License

[Apache-2.0](LICENSE) — includes an express patent grant, so it can enter corporate processes later.
