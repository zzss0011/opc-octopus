# Demo ledger

`demo/.opc/` is a byte-for-byte copy of the repository's synthetic example data:

| File | Copied from |
|---|---|
| `demo/.opc/ledger.json` | `examples/sample-ledger.json` |
| `demo/.opc/config.json` | `examples/sample-config.json` |

The data is synthetic and anonymised. It covers 2026-12-09 through 2026-12-12 and is only meant to
demonstrate the two plugin tools; it is not real billing data.

Point a tool at this directory to try it without a real ledger:

```text
opc_report { "month": "2026-12", "dir": "<repository>/plugin/demo" }
opc_status { "dir": "<repository>/plugin/demo" }
```

`opc_report` for `2026-12` is stable. `opc_status` uses the real system date as "today", so on any
day outside 2026-12-09..2026-12-12 it reports ¥0.00 spent today (the month and balance lines still
come from the sample).

Do not edit these files by hand. To refresh the demo, copy the two files from `examples/` again;
the copies are kept inside `plugin/` so an installed linked checkout can reach them.

---

# 示例账本

`demo/.opc/` 是仓库合成示例数据的逐字节副本：

| 文件 | 来自 |
|---|---|
| `demo/.opc/ledger.json` | `examples/sample-ledger.json` |
| `demo/.opc/config.json` | `examples/sample-config.json` |

数据为合成、脱敏数据，覆盖 2026-12-09 至 2026-12-12，只用于演示两个插件工具，不是真实账单。

把工具指向这个目录即可在没有真实账本时试用：

```text
opc_report { "month": "2026-12", "dir": "<仓库>/plugin/demo" }
opc_status { "dir": "<仓库>/plugin/demo" }
```

`opc_report` 的 `2026-12` 结果是稳定的。`opc_status` 把真实系统日期当作"今天"，所以在
2026-12-09..2026-12-12 之外运行会显示今天 ¥0.00（本月与余额仍来自示例数据）。

不要手改这些文件。需要刷新时，从 `examples/` 重新复制这两个文件；副本放在 `plugin/` 内，是为了
让本地链接安装的 checkout 也能直接访问。
