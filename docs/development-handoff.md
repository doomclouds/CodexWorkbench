# 跨机移交与新机复验

## 当前起点

2026-11-29 交接记录。夜测使用已发布的 Studio II `1.0.3`，源码提交为 `6fe696ca8105aeb4856f1f3d0d1dc92409675f76`。`1.0.4` 的修复提交为 `ae51292fe7cdffc89694788b6ff24d31f1d5d538`，包含夜测 11 项问题的修复、回归和预构建运行包。接手时核对仓库版本和宿主实际载入的插件版本。

修复候选通过 Windows Chromium 全量 246 项。升级到 `1.0.4` 后，11 个运行文件的 SHA-256 与全量验收候选一致，另跑 15 项浏览器定向复验、仓库检查、独立 MCP 启动和模拟宿主的归档图片复验。

macOS、两台物理设备的局域网共享和实际 Codex 桌面安装仍待复验。`artifact_context preview` 可直接返回受支持的静态 HTML 和分区 PNG。需要完整浏览器排版或脚本的图解，按保存版次在白板端取图。

## 新机复验

检出包含 `1.0.4` 修复和本页的交接分支，核对两笔提交及工作区状态。用 Codex 打开仓库根，阅读 [AGENTS.md](../AGENTS.md) 和 [项目开发技能](../.agents/skills/workbench-plugin-development/SKILL.md)。[交付报告](../.agents/skills/delivery-report/SKILL.md) 与 [Playwright E2E 报告](../.agents/skills/playwright-e2e-report/SKILL.md) 可从仓库内直接使用。个人 Codex 配置和可选的 CodeGraph 索引按新机路径设置。

环境采用 Node.js 24 和 `package.json` 锁定的 pnpm 11.28.5。首次检查前先生成 Studio II 契约，E2E 夹具会直接读取生成文件。通用约定见 [贡献与开发流程](../CONTRIBUTING.md)。

```sh
git status --short --branch
git log -2 --oneline
pnpm install --frozen-lockfile
pnpm --filter @codexworkbench/luming-studio-ii-contracts generate
pnpm check
pnpm test
pnpm --filter @codexworkbench/luming-studio-ii build:runtime
git diff --exit-code -- plugins/luming-studio-ii/runtime
git status --short -- plugins/luming-studio-ii/runtime
```

构建包含从独立运行目录启动 MCP 和 Web 的检查。两条 Git 命令共同检查运行目录的改动和新增文件。看到差异时，先核对 Node、pnpm、源码提交和构建平台，再确认要交付的包。

浏览器先复验工作台跨窗口更新、瞬断补读和并发改名。通过报告技能设置本次日志、JSON、HTML 与附件目录。

```sh
pnpm --filter @codexworkbench/luming-studio-ii exec playwright install chromium --only-shell
pnpm --filter @codexworkbench/luming-studio-ii test:e2e workbench --project ii --workers 1 --grep 'WB-LIVE-01|WB-BROWSE-10|WB-MANAGE-05'
```

需要继续 V1 对照时，带上曾用于验收的冻结 `0.3.2` 包，将 `LUMING_STUDIO_E2E_INITIAL_ROOT` 指向新机上的包根目录。性能对照在同一台新机重测两版。入口和测试范围见 [Studio II E2E](../plugins/luming-studio-ii/README.md#studio-ii-e2e)。

验收实际 Codex 宿主时，从包含交接提交的商城安装 `1.0.4`，在新机完成登录和授权。使用合成白板检查打开与重开、归档图片和 Context。双机局域网用独立访客验证邀请、权限和协作。

## 交接文件

源码、回归测试、预构建运行包和项目技能随 Git 交付。交接时提供可访问的分支或经 `git bundle verify` 校验的 Git bundle，包含修复与移交两笔提交。接手者用 `git log -2 --oneline` 核对。需要续跑 `1.0.3` 冻版复现时，单独保留 `codex/studio-ii-qa-20261128` 工作树里的测试差异与新增夹具。需要接续旧的文档或排版工作时，分别保留 `e326a05`、`01ea38e` 对应的 detached 工作树提交。

`artifacts/` 由 Git 忽略。验收总览 HTML 可离线打开，原始证据通过相对路径链接。复制以下目录时保留仓库相对路径。

| 本地路径 | 带走的资料 |
| --- | --- |
| `artifacts/luming-studio-ii/CURRENT.md` | 交接时的最新状态与历史入口 |
| `artifacts/luming-studio-ii/v1.0.3/qa/overnight-20261128/` | 冻版夜测报告、失败用例证据和合成夹具。继续性能对照时一并保留 `performance/` |
| `artifacts/luming-studio-ii/v1.0.3/validation/report-fixes-20261129-100804-281/` | 11 项问题的前后对照、全量回归、耐久恢复、导出样板和运行包指纹 |
| `artifacts/luming-studio-ii/v1.0.4/validation/commit-20261129-114604-025/` | `1.0.4` 的构建与检查日志、定向浏览器结果、MCP 和模拟宿主探针、运行文件清单 |

每份 Playwright 报告带齐 `playwright/index.html`、`playwright/data/` 及同次 `results.json`、`run.log`、`evidence/`。验收原始截图与失败 Trace 随对应报告保留。独立探针生成的临时 Web 构建和本机索引可在需要时重建。

后续验收沿用 `artifacts/<插件>/<版本>/<用途>/<运行目录>/`。记录源码 SHA、被测包版本或指纹、命令、环境、通过与失败、未验范围和后续事项。用相对路径引用证据，保留旧版报告，并在 `CURRENT.md` 顶部更新最新续接入口。详见 [工程与交付约定](../.agents/skills/workbench-plugin-development/references/engineering.md#artifacts-目录规范与沟通落盘)。

需要带走实际白板时，使用 Studio II 的完整 `.studio.zip` 备份。导入后使用新白板 ID 和新邀请。服务进程记录、原机凭据、用户数据缓存与 Git 凭据留在原机。[Studio II 白板备份与导入](../plugins/luming-studio-ii/README.md)
