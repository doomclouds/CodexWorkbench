# 鹿鸣团队 · Luming Teams

当前已接入 DeepSeek Harness（DSH）的 ACP 会话，供开发与集成验证。先读[协作规范与验收用例](SPEC.md)，再看[身份与会话绑定](src/contracts/identity.ts)。插件清单、MCP 服务、职位选择、管理页和卡片尚未交付。

## 会话入口

[createTeamSessions](src/bootstrap/sessions.ts) 组装本地存储与只读 DSH 适配器。调用方传入已授权的真实项目根目录和稳定的成员 ID。这里尚未实现成员注册和宿主授权检查。

成员 ID 必须是格式正确的 Unicode 字符串，不能全为空白或包含 NUL。Windows 上的项目根目录和自定义 `dshEntry` 必须包含盘符和根分隔符，或使用完整的 UNC 共享路径。仅以单个斜杠或反斜杠开头的路径会被拒绝。

- `inspect({ project, memberId })` 打开或创建长期会话，返回绑定与可选配置。首次调用会写入绑定并在 DSH 创建会话。
- `prompt({ project, memberId }, text, { model, reasoningEffort })` 发送一次请求，返回绑定、配置、回复文本和停止原因，可能产生模型费用。省略配置时保留提供方当前值。
- 两个入口均在返回前关闭 ACP 会话和子进程。下一次重新连接并恢复保存的标识。详见[会话管理](src/core/sessions/manager.ts)、[ACP 客户端](src/providers/acp/client.ts)与[SQLite 存储](src/storage/sessions/store.ts)。

本机验证环境使用 Node.js 24.24.0、DSH 0.3.0-rc.4 和 [ACP TypeScript SDK](https://github.com/agentclientprotocol/typescript-sdk) 2.15.0。此版 DSH 要求 Node.js `^24.22.3 || >=26.13.1`。Windows 默认从当前 Node 旁的全局 npm 包启动，其他平台调用 PATH 上的 `dsh`。也可以向入口传入 `dshEntry` 指定受信任的 DSH JavaScript 启动文件绝对路径。DSH 由用户独立安装与配置。

## 开发检查

在仓库根目录使用 Node.js 24 和仓库锁定的 pnpm，按根锁文件准备依赖后运行以下命令。

```sh
pnpm --filter @codexworkbench/luming-teams lint
pnpm --filter @codexworkbench/luming-teams typecheck
pnpm --filter @codexworkbench/luming-teams test
pnpm --filter @codexworkbench/luming-teams test:lint
pnpm --filter @codexworkbench/luming-teams test:unit
pnpm --filter @codexworkbench/luming-teams test:integration
pnpm --filter @codexworkbench/luming-teams build
```

`build` 依次执行 Lint、类型检查和默认测试，任一步出错即停止。默认测试使用临时数据与本地协议对端。当前阶段不生成商城运行资源。根目录的 `pnpm check` 和 `pnpm test` 也覆盖此包。

`pnpm --filter @codexworkbench/luming-teams test:dsh` 另行调用本机 DSH，在临时目录验证创建、关闭和恢复，不发送模型请求。[真实测试脚本](tests/live/dsh.mjs) 的 `--shared-two-prompts` 模式需要单独授权，使用共享目录，发送两次合成请求并留下 DSH 会话。测试清理临时项目和临时 Teams 绑定。

| 检查 | 规则来源 |
| --- | --- |
| 命名、控制流、条件与类型复杂度、错误传播、源码注释和留白 | [共享 ESLint 规则](../../tooling/studio-lint/script-rules.mjs) |
| 未使用变量、显式 any、遗漏或误用 Promise、弃用 API、分支穷尽性 | [共享 Oxlint 规则](../../tooling/studio-lint/oxlint.json) |
| 格式 | [仓库 Oxfmt 配置](../../tooling/.oxfmtrc.json) |
| React Hooks、宿主全局对象、间接加载、模块依赖和 I/O 归属 | [本包 ESLint 配置](eslint.config.mjs)和[依赖规则](lint/dependencies.mjs) |
| 成员与项目、任务与提供方会话的身份区分 | [编译期断言](tests/contracts/identity.types.ts) |

修改边界时，在[规则测试](tests/contracts/boundaries.test.mjs)里加入一个允许的调用和一个应拒绝的调用。用实际的文件路径和导入方式验证，检查命中的规则名。涉及构建入口时，用临时违规源码确认 `build` 会失败，移除后再跑一次。
