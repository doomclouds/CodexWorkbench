---
name: playwright-e2e-report
description: "在 CodexWorkbench 运行或交付浏览器端到端测试时使用。沿用本仓库的 Playwright HTML 报告，保留真实截图、测试步骤、运行结果与失败追踪。"
---

# Playwright E2E 报告

使用项目现有的 Playwright HTML reporter 生成可筛选用例、查看步骤、截图和失败详情的报告。将同一次运行的 HTML、JSON、证据和日志留在 `artifacts/<插件>/<版本>/e2e/` 下。

## 执行测试

- 用当前仓库的 E2E 入口选择业务组和用例。记录被测版本、实际运行的 Playwright project 和必要的宽窄窗口、角色或宿主覆盖。
- 跑用户实际操作的浏览器流程，用项目共享夹具准备合成数据。Studio II 用例遵守 `check:e2e` 边界，并使用其 [截图与观察辅助函数](../../../plugins/luming-studio-ii/e2e/support/studio.mjs)。
- 截取能说明关键步骤和可见结果的真实画面，用业务含义命名附件。保留失败 trace 和失败截图。不同版本、初测和复测的证据应能追溯到各自的运行。

## 生成和核对报告

使用 `list`、`json`、`html` reporter。按同一次运行保留以下文件。

| 路径 | 内容 |
| --- | --- |
| `playwright/index.html` | 可打开的报告入口 |
| `playwright/data/` | HTML 报告所需的截图和 trace 附件，随整个 `playwright/` 目录保留 |
| `results.json` | 核对 project、用例结果和附件记录 |
| `evidence/`、`run.log` | 原始用例证据和执行日志 |

记录命令退出码和新生成的 `results.json`。按实际用例汇报通过、失败、跳过和重试后的波动，区分选跑与全量。正式验收和初代对照按各自的 project 统计。

打开报告确认列表、测试详情、代表性截图及已有失败附件可读。需要本机 HTTP 预览时用对应包的 `playwright show-report <playwright 目录>`。交付时给出 `playwright/index.html` 的绝对路径链接和简短结论，说明影响结论的未验范围。运行数据与报告遵循项目的 `artifacts/` 忽略规则。

## Studio II 示例

[现有 Playwright 配置](../../../plugins/luming-studio-ii/e2e/playwright.config.mjs)已设置三种 reporter。默认只运行 `ii`。需要初代对照时，按 [Studio II E2E 说明](../../../plugins/luming-studio-ii/README.md#studio-ii-e2e)显式设置归档包和 project。

以下 PowerShell 示例从仓库根目录运行工作台组，并为本次运行建立独立目录。在单独的 PowerShell 进程中执行。

```powershell
$version = (Get-Content -Raw plugins/luming-studio-ii/plugin.json | ConvertFrom-Json).version
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
$run = Join-Path $PWD.Path "artifacts/luming-studio-ii/v$version/e2e/workbench/run-$stamp"
$null = New-Item -ItemType Directory -Path $run
$env:PLAYWRIGHT_JSON_OUTPUT_FILE = Join-Path $run 'results.json'
$env:PLAYWRIGHT_HTML_OUTPUT_DIR = Join-Path $run 'playwright'
pnpm --filter @codexworkbench/luming-studio-ii test:e2e workbench --output (Join-Path $run 'evidence') *> (Join-Path $run 'run.log')
$runExit = $LASTEXITCODE
Get-Content -LiteralPath (Join-Path $run 'run.log') -Tail 20
exit $runExit
```
