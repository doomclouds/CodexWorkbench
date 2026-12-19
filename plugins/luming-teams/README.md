# 鹿鸣团队 · Luming Teams

当前已接入 DeepSeek Harness（DSH）的 ACP 会话、全局配置和成员管理服务。先读[协作规范与验收用例](SPEC.md)，再看[配置字段](src/contracts/configuration.ts)。插件清单、MCP 服务、原生职位选择、管理页和卡片尚未交付。

## 配置与成员

在同一数据目录下使用 [createTeamConfiguration](src/bootstrap/configuration.ts) 和 [createTeamSessions](src/bootstrap/sessions.ts)。默认目录为 `~/.codexworkbench/luming-teams/`。第一次打开数据库时在事务内升级 `bindings.sqlite`，添加 providers、members 两张表，内置一个 DSH 提供方。既有 session_bindings 的 ID 保持不变。

| 操作 | 配置入口 |
| --- | --- |
| 查看提供方与引用成员 | `provider.get()`、`provider.usage()` |
| 保存设置 | `provider.update(revision, changes)`。传 settings 时提供完整的入口和两个超时字段。只指定受信任的 DSH 脚本，脚本会继承启动环境。 |
| 检查连接 | `await provider.testConnection()` 只握手，检查恢复和关闭能力 |
| 查模型、查特定模型的推理选项 | `await provider.discoverOptions()`、`await provider.discoverOptions(modelId)` |
| 管理成员 | `members.create(input)`、`members.copy(id, name)`、`members.update(id, revision, changes)`、`members.remove(id, revision)` |
| 读取成员和候选 | `members.list()`、`members.get(id)`、`members.candidates()`。停用成员仍在管理列表中。 |
| 查询成员的项目会话 | `members.bindings(id)` 只查本地绑定，不打开 DSH |
| 接续旧绑定 | `members.unregistered()` 查缺少成员配置的绑定，核对每个项目和提供方后调用 `members.adopt(id, input)` 补全同一 ID。禁止用普通创建操作指定 ID。 |

成员可用头像标识见 [avatars](src/contracts/configuration.ts)。保存新名称、职责或模型后，下一次出队的任务读取新设置。遇到版本冲突先重新读取并核对差异，禁止直接覆盖。已有绑定时可停用或复制成员，不能删除或切换提供方。

候选列表和未登记绑定各自读取一个数据库快照。其他实例在查询中途保存的修改会在下次查询中体现。编辑成员时，版本检查、合并修改和保存都在同一事务内完成，返回值是这次保存后的记录。

当前 DSH 的 Web 模型目录可脱离会话读取。Teams 走 ACP，握手没有模型目录，显式刷新时通过 `--patch` 将默认 JSONL 会话存储重定向到临时目录，创建诊断会话、读取模型选项后关闭并清理目录。该路径不发送提示，不写入成员绑定。自定义 DSH 持久化后端的隔离效果尚未验证。打开配置或浏览成员不触发诊断。

以下代码展示从已登记成员读取绑定的方式，不会执行任务。

```ts
import { createTeamConfiguration } from './src/bootstrap/configuration.ts';

const { provider, members } = createTeamConfiguration();
const settings = provider.get();
const positions = members.candidates();
const projects = positions.map(({ id }) => members.bindings(id));
```

## 会话入口

[createTeamSessions](src/bootstrap/sessions.ts) 组装本地存储与只读 DSH 适配器。调用方传入已授权的真实项目根目录和已登记成员 ID，宿主授权检查留到 MCP 接入。自定义数据目录通过 `createTeamSessions({ directory })` 传入，与 `createTeamConfiguration(directory)` 一致。

成员 ID 必须是格式正确的 Unicode 字符串，不能全为空白或包含 NUL。Windows 上的项目根目录和自定义 `entryPath` 必须包含盘符和根分隔符，或使用完整的 UNC 共享路径。仅以单个斜杠或反斜杠开头的路径会被拒绝。

- `inspect({ project, memberId })` 打开或创建长期会话，返回绑定与可选配置。首次调用会写入绑定并在 DSH 创建会话。
- `prompt({ project, memberId }, text)` 从配置快照读取模型和推理强度，附上职位和职责后发送一次请求，可能产生模型费用。返回绑定、配置、回复文本和停止原因。推理强度为 null 时沿用会话当前值，空字符串保留提供方定义的语义。
- 两个入口均在返回前关闭 ACP 会话和子进程。下一次重新连接并恢复保存的标识。详见[会话管理](src/core/sessions/manager.ts)、[ACP 客户端](src/providers/acp/client.ts)与[SQLite 存储](src/storage/sessions/store.ts)。

本机验证环境使用 Node.js 24.24.0、DSH 0.3.0-rc.4 和 [ACP TypeScript SDK](https://github.com/agentclientprotocol/typescript-sdk) 2.15.0。此版 DSH 要求 Node.js `^24.22.3 || >=26.13.1`。DSH 由用户独立安装与配置。

### 迁移自定义 DSH 入口

连接检查、模型发现和成员会话统一读取提供方的 `settings.entryPath`。设为 `null` 时，Windows 从当前 Node 旁的全局 npm 包启动，其他平台调用 PATH 上的 `dsh`。旧调用 `createTeamSessions({ directory, dshEntry })` 会在启动前报错。请先核对现有配置，在需要变更入口时保存受信任的脚本绝对路径，再从会话参数中移除 `dshEntry`。

```ts
const { provider } = createTeamConfiguration(directory);
const current = provider.get();
provider.update(current.revision, { settings: { ...current.settings, entryPath } });
await provider.testConnection();
const sessions = createTeamSessions({ directory });
```

保存配置时无需安装 DSH。主动检查连接或发现模型时，如果指定的脚本不存在或指向目录，诊断会报告入口文件问题。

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

`pnpm --filter @codexworkbench/luming-teams test:dsh` 另行调用本机 DSH，在隔离目录验证握手、模型发现、成员注册、创建、关闭和恢复，不发送推理请求。[真实测试脚本](tests/live/dsh.mjs) 的 `--shared-two-prompts` 模式需要单独授权，使用共享目录，发送两次合成请求并留下 DSH 会话。测试清理临时项目和临时 Teams 绑定。

| 检查 | 规则来源 |
| --- | --- |
| 命名、控制流、条件与类型复杂度、错误传播、源码注释和留白 | [共享 ESLint 规则](../../tooling/studio-lint/script-rules.mjs) |
| 未使用变量、显式 any、遗漏或误用 Promise、弃用 API、分支穷尽性 | [共享 Oxlint 规则](../../tooling/studio-lint/oxlint.json) |
| 格式 | [仓库 Oxfmt 配置](../../tooling/.oxfmtrc.json) |
| React Hooks、宿主全局对象、间接加载、模块依赖和 I/O 归属 | [本包 ESLint 配置](eslint.config.mjs)和[依赖规则](lint/dependencies.mjs) |
| 成员与项目、任务与提供方会话的身份区分 | [编译期断言](tests/contracts/identity.types.ts) |

修改边界时，在[规则测试](tests/contracts/boundaries.test.mjs)里加入一个允许的调用和一个应拒绝的调用。用实际的文件路径和导入方式验证，检查命中的规则名。涉及构建入口时，用临时违规源码确认 `build` 会失败，移除后再跑一次。
