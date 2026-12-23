# 鹿鸣团队 · Luming Teams

鹿鸣团队在 Codex 对话里管理全局成员和本机 ACP 提供方。通过职位引用委派任务后，内联卡片显示进度，主代理按[协作 Skill](skills/luming-team/SKILL.md) 独立验收。

## 0.1.12 在 macOS 上使用 DeepSeek Harness 桌面版

安装官方桌面版后，在「提供方 → DeepSeek Harness → 高级配置」将「启动文件」留空，保存后点「刷新认证状态」。无需另装 npm 版。已有的官方 npm 安装仍可使用。

- 「启动入口未获授权」表示 Teams 未能验证安装，尚未读取钥匙串。检查下方的 [DSH 入口](#dsh-入口)，修正后刷新认证状态。
- 「未配置」表示入口已通过验证，当前安装还没有可用的系统凭据。点「设置 API Key」，在本机密码框中输入密钥。
- 「已配置」表示系统中已有对应凭据。点「重新检测」检查连接，再刷新模型列表。

## 0.1.11 模型列表与冷启动

刷新模型后，已返回的 DSH 渠道只统计本次提供的模型。旧模型没有成员使用时自动移出列表，仍被引用时标为「模型已不可用」。在「成员」为它选择可用模型后保存即可。现有成员、推理强度和历史任务不会因刷新而改写。

受管 DSH 启动握手的超时下限为 60 秒。设置的控制超时更长时沿用该值。创建和恢复会话、选择模型等后续控制请求仍按原配置执行，任务超时独立生效。没有调整通用 ACP 或独立启动脚本的握手超时。

## 0.1.10 用系统凭据启动 DeepSeek Harness

在「鹿鸣团队 → 提供方 → DeepSeek Harness → 认证」选择「设置 API Key」。只在本机弹出的密码框中输入。Windows 使用凭据管理器，macOS 使用钥匙串。面板显示配置状态，更新和删除都需要本机操作。保存后检查「可用模型」，选择 DeepSeek API 下的模型。已配置只表示凭据存在，实际可用性要通过模型读取和任务验证。

已有 `DEEPSEEK_API_KEY` 时，可在受信任的插件安装目录执行 `node runtime/import-credential.mjs --from-env`。它读取当前进程的变量，写入并核对系统凭据，保留原变量。已存的值不同时会拒绝覆盖。不要把密钥放在命令行、对话、职责、启动参数或项目文件里。保留环境变量意味着其他继承它的本机程序仍可能读到原值。

系统凭据供同一系统用户下、同一安装的 DSH 提供方共用。Teams 核对自动定位的安装、实际启动路径、包信息和启动文件，入口或版本改变后可能需要重新配置。升级前可以在旧入口删除凭据，旧条目也可在系统中按 `CodexWorkbench/luming-teams/deepseek-api-key/` 查找。删除不撤销已发出的请求，也不会在服务端吊销 Key。

受管启动只使用 DeepSeek 官方 API，保留原会话目录，每次使用临时配置目录。不会套用原 DSH 的自定义补丁、代理地址或项目中的密钥设置。独立 ACP 和其他自定义脚本拿不到这份系统凭据，需自行完成认证。请信任本机 Node、DSH 及依赖的来源，系统凭据无法防御已控制同一用户会话的程序。

## 0.1.9 DeepSeek 使用 API Key

0.1.9 由 DSH 自行获取 API Key。升级到 0.1.10 后，请按上面的步骤设置系统凭据。

Teams 已停用 DeepSeek 账号登录和模型调用。已用该渠道的旧成员需重新选择模型后保存，不能直接委派。刷新不会自动切换计费渠道。历史任务及原会话绑定保留，DSH 独立使用时的登录状态和其他 ACP 提供方不受影响。

## 0.1.8 恢复与 Studio II 同时启用时的任务等待

精简主 MCP 服务重复发送的说明，保留全部 15 个模型工具和 5 个界面工具。单人或多人任务都可以通过 `team_wait` 等待新消息和交付。成员通信服务的协作指导、工具参数和权限规则保持不变。构建时会检查与 Studio II 合用的[工具预算](../../README.md#studio-ii-与-teams-的联合工具预算)。

## 0.1.7 成员汇报与双向通信

成员在工作中可以汇报关键发现、向主代理提问，并接收主代理的追加要求、补充信息和答复。主代理继续在同一轮对话中等待和协调。需要超出原授权的决定时，主代理在原对话询问用户，收到明确答复后才向成员发送相应消息。所有后续工作仍受原任务权限和验收条件约束。

内联卡片显示成员最近一次汇报和需要回应的问题，展开「任务详情」可看近期汇报、问答及投递状态。「待投递」表示消息已保存，「待确认」表示服务已向成员端工具提供消息、尚未收到明确回执，「成员已确认」表示成员已显式回执。成员确认消息不代表已完成工作。多人卡片保持原委派顺序，成员各自展示状态。在管理页从「任务」进入单项详情，可在「任务进展」查看汇报、问答及执行活动，按类型筛选记录，按需显示工具活动。

通信使用本机临时 MCP 服务，仅在任务执行所用的 ACP 提供方声明支持 HTTP MCP 时挂载。支持的成员可调用三个专属工具 `report_progress`、`ask_leader` 和 `check_messages`。其他提供方继续使用原来的任务执行、状态更新和验收流程，成员主动问答不可用。收到 ACP 计划更新时也会记录有变化的计划摘要。追加消息需等成员调用通信工具时才可送达。交付时若有消息未确认或问题未回复，先在「任务进展」核对，再决定是否验收。

升级到本版时，第 4 版 Teams 数据库在打开时原地迁移到第 5 版，新增任务消息表，保留原有成员、提供方、会话绑定、任务、交付、验收和事件记录。无需重新创建成员。升级后 0.1.6 无法打开新版数据库。更早的数据库结构仍不支持迁移。

## 0.1.6 修复 Windows 自动定位和首次刷新模型

Windows 上留空启动入口时，Teams 会查找通过 npm 全局安装的 DeepSeek Harness，包括自定义安装目录。找不到入口时，可在「提供方」的高级配置中填写可信的 `@deepseek-ai/dsh/lib/bin.js` 绝对路径。

Teams 启动 DSH 时会等待凭据服务就绪。模型列表以提供方实际返回的结果为准。

## 0.1.5 卡片重连和展开

在原项目和原对话重开卡片时，插件会核对任务状态。复用旧任务时，新卡片仍按本次委派的顺序展示，历史任务归属不变。若交付未能保存，执行结束后再次读取进度会提示核对现场。

展开卡片不再因宿主调整高度而短暂挤窄。窗口持续限高时可使用滚动条、滚轮和键盘，恢复足够高度后自动收起滚动条。

## 0.1.4 任务同步和配置核对

任务目录按条件筛选时，已打开的批次仍会更新。面板失去连接时会提示同步失败，并保留上次读取的内容。切换到窄窗后可以继续查看已打开的任务。

跨面板刷新模型时，较早的响应不会覆盖新目录。同一渠道的同名模型在冲突核对中会显示标识。重新启用可写提供方前可以核对受影响的成员。成员写入工作区仍需单次任务明确授权。

## 0.1.3 任务中心、模型目录和工作区权限

管理面板从「任务」打开，按项目和批次集中查看成员任务。提供方自动维护连接状态和模型目录，DeepSeek Harness 支持按成员和任务授权工作区写入。

本版使用全新的数据目录，不读取或迁移旧版配置、会话绑定和任务记录。升级后需要重新创建成员。

成员页把模型名和 DSH 渠道分开显示。重开面板先显示上次的模型名称和推理选项，模型列表按渠道分组。旧成员如果尚未刷新，优先显示本项目中相同配置实际运行过的模型名称。需要复制原始标识时，展开「高级详情」并选择模型 ID。名称仅供显示，执行仍使用完整标识。

在输入框引用多位成员，说明各自的工作和共同目标。独立任务共用一张卡片，按引用顺序展示。点成员行或聚焦后按 Enter，可查看模型、推理强度、最近六条执行事件和验收摘要。需要看更多记录时，从「任务」打开当前项目的批次目录，搜索任务、批次或成员。点击成员任务行或「详情」，右上角可切换同批任务。详情按 Markdown 排版，链接和图片只显示文字。打开的面板会自动跟进其他对话和 Agent 的改动，编辑中的草稿保留原版本供保存时核对。

执行中 60 秒没有新活动会显示最近活动时间。180 秒没有更新仅提醒，成员可能仍在计算。提供方的「任务超时」限制一次提示的总时长，默认 900 秒，活动不会延长上限。控制请求默认 15 秒。收到中断提示时先核对已发生的操作，再决定是否重试。

### 权限与会话

默认只读。需要让成员修改项目时，先在「提供方」将 DSH 的「权限上限」改为「工作区可读写」并保存，再把指定成员的「默认权限」改为「工作区可读写」。两处设置跨项目共享。其他成员不会随之提权。复制成员时从只读开始。

单次任务仍需明确写入授权。只读任务填写 `scope.access=read-only`。只有明确要求写文件且成员有权限时才填写 `scope.access=workspace-write`。该模式允许 DSH 在当前项目和临时工作目录中写入，`scope.paths` 表达委派范围，不提供文件级沙箱。文件写权限不等同于网络或其他工具的授权。

权限变化不会改写已派发的任务。需要立即停止时另行取消并检查已发生的修改。排队中的写任务若失去写权限会在发送前失败。实际执行权限变化时创建新会话，不把旧权限或对话上下文带入，原任务仍可从「任务」查看。提供方降权后，原成员偏好保留，实际权限受上限约束。重新提高上限前请核对成员偏好。

### 自动检测和部分模型缺失

打开提供方时，模型目录超过 24 小时就重新读取。目录仍新、服务状态超过 30 分钟时，只做 ACP 握手。成功读取模型也能确认服务可用。日常不必依次点击两个按钮。「重新检测」只做握手，「刷新模型」会启动临时会话，通用 ACP 可能留下诊断历史。自动维护只使用已保存且启用的配置，不发送推理请求。

「最近可用」说明最近有成功的检测或任务，不保证下一次模型请求一定成功。DSH 若缺少整个渠道，仍保留该渠道的历史模型并标「待确认」。未能区分渠道的模型和通用 ACP 沿用部分刷新规则。刷新失败会保留上次成功读取的目录。首次读取就缺少某个渠道时，无法仅凭 ACP 返回值判断是否缺失。

## 0.1.1 管理面板图标

- MCP 服务和对话中的管理面板现在都向宿主提供鹿鸣团队图标。图标随插件打包，无需从网络加载。

## 0.1.0 早期版本

- 从当前对话管理成员和提供方。成员定义跨项目共享，每位成员在每个项目使用独立的长期会话。
- 在原生输入框选择职位。主代理负责派发、等待和验收，可按项目查询历史、取消任务或安排返工。
- 支持预置的 DeepSeek Harness（DSH）和用户配置的本机 ACP 适配器。首次使用没有默认成员。

## 安装

准备支持 Thread 面板和职位引用的 Codex 桌面端，并确保 Codex 可以运行 `node`。建议使用 Node.js 24 的最新补丁版本。使用 DSH 时还需单独安装和配置 DSH，在提供方内完成认证。其他适配器需支持只读执行、会话恢复、关闭和模型选择。

从 CodexWorkbench 商城安装「鹿鸣团队 · Luming Teams」，或在该版本进入远端 `main` 后运行以下命令。

```sh
codex plugin marketplace add doomclouds/CodexWorkbench --ref main
codex plugin add luming-teams@codex-workbench
```

已添加商城时可将第一条命令换成 `codex plugin marketplace upgrade codex-workbench`。插件自带运行包，无需安装开发依赖或构建前端。管理页只在对话中提供，使用时先打开本地项目。

**委派前请确认分享范围。** 任务说明和所选项目材料可能由提供方发往外部模型服务并产生费用。默认只读，DSH 可按下文启用工作区写入。Teams 拒绝额外的 ACP 权限申请。本机程序本身能访问哪些文件，取决于程序配置与系统权限。请只选择可信的适配器。通用 ACP 需由适配器自身限制为只读。

## 在 Codex 中使用

1. 在对话的内容标签栏打开「＋ → 鹿鸣团队」。在「提供方」选择 DSH 或添加本机只读 ACP 适配器。启用并保存后，面板自动读取该提供方的模型和服务状态。在「成员」点「＋」，填写职位、提供方、模型和职责并保存。主题跟随 Codex。
2. 在输入框里输入 `@team`，选中鹿鸣团队后按 Tab。按职位或简介搜索并选择成员。示例请求为「检查窄窗下的工具栏，指出源码位置与验证依据」。此操作路径在原型上验证过，当前包的原生菜单仍需实机复核。
3. 由主代理委派、等待、回应成员问题和核对结果。卡片只读进度，展开可查看近期汇报、问答、执行活动和验收摘要。出现「等主代理回复」时，由主代理处理；出现「等你确认」时，应在原对话答复。卡片显示「待验收」时，成员已经交付，主代理尚未确认结果。
4. 在原项目的原对话中重新打开卡片，会自动核对任务进度。看到「状态暂不可用」时，从「任务」查看原批次，无需再次委派。
5. 若连接中断，回到原项目请主代理按 taskId 查询任务。如果首次响应丢失，仍需执行时用原 requestId 和完全相同的内容再次调用原来的单人或多人委派工具。已创建的任务会返回原 taskId，成员或提供方随后停用也不影响找回。跨连接恢复验收时需要重新读取交付。

管理页中的编辑直接保存到本机，不经过模型。成员和提供方在不同项目间共享。在成员页头选择「更换头像」或「编辑职位与简介」。下方可修改职责指令，在「执行配置」核对模型 ID、查看对应提供方和上次连接检测结果。「任务」页只读取宿主授权的当前项目，不展示其他项目的任务或绑定。实际派发可能产生费用。

换模型或复制成员后，如果刷新结果里没有原模型，请先选一个可用模型。如果原推理强度不在新模型的可用选项里，请重新选择，或明确选择「沿用会话配置」。读取失败时可刷新重试。只改已有成员的职责不需要重新读取模型。任务历史的导航显示当前成员和项目名称，详情保留执行时的成员、模型名和原始模型 ID。

保存失败时，底栏提示原因。重名时可直接定位到名称字段。切换前点击「继续编辑」可回到刚才修改的位置。遇到并发修改，先核对两份配置，按 End 可查看末项。核对期间若收到新版，焦点会回到差异列表开头，请重新核对。选择「保留我的修改」时，只要改动过提供方、模型或推理强度其中一项，就保留草稿中的整组选择，其他未改字段采用最新值。选择「采用最新配置」会放弃整份本地草稿。

### 工具与范围

| 入口 | 业务服务与限制 |
| --- | --- |
| `team_manage`、`team_admin` | 仅供 Thread 管理面板使用。以空参数打开，后续操作核对管理凭据和宿主对话。 |
| `team_catalog` | 主代理只读查询成员、提供方、版本和引用计数。 |
| `team_member_create`、`team_member_update`、`team_member_delete` | 按用户要求增删改成员。更新和删除核对 ID 及版本。 |
| `team_provider_create`、`team_provider_update`、`team_provider_delete` | 增删改提供方。主代理新增提供方、更换启动入口或参数，以及删除任何成员或提供方都需宿主表单确认。 |
| `team_mentions`、`resources/read` | 通过 [Composer Mentions](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#composer-at-mentions) 查找已启用的成员，按 `luming-teams://members/{id}` 读取当前职位。只读，不调用模型。 |
| `team_start`、`team_start_group` | 启动幂等任务并展示内联卡片。 |
| `team_wait` | 在原任务上按单项或批次等待状态与新增消息，等待时间最长 15 秒。增量读取从 `afterSequence: 0` 开始，按各项返回的 `nextSequence` 继续，`hasMore` 表示还有待取消息。 |
| `team_send_message` | 原委派对话的主代理在任务运行且通信可用时发送指令、信息、问题或答复。`decision` 记录主代理已向用户提出的待决定事项，不向成员投递。 |
| `team_get`、`team_list` | 在当前项目内读取详情或分页摘要。`team_get` 按 `afterSequence`、`limit` 分页读取消息及其当前状态。列表及消息页默认 20 项，最多 99 项，`hasMore` 表示还有下一页。 |
| `team_review` | 用读取 submitted 结果时获得的凭据与交付版本，提交逐项复核和证据。凭据绑定连接、对话和项目，30 分钟后失效。 |
| `team_cancel` | 请求取消，等待实际结果。 |
| `team_progress`、`team_group_progress` | 只供原始卡片使用。与验收凭据分开，不能取交付正文或提交决定。 |

本机 Windows Codex App Server 在声明 [Codex 实验性 sandbox-state 能力](https://github.com/openai/codex/blob/rust-v0.179.0-alpha.5.1/codex-rs/codex-mcp/src/sandbox_metadata.rs) 后，按调用提供本地项目 URI 和 threadId。插件仅用它们定位项目和对话。缺少这两个字段或目录身份变化时，任务操作会失败。不会采用插件安装路径或工具参数中任意指定的根目录。该能力可能随宿主版本变化，仅在受信任的本地宿主中使用。项目定位不能替代宿主授权或操作系统沙箱。

## 从委派到验收

主代理适配层使用 [createTeamTasks](src/bootstrap/tasks.ts)。每个实例绑定已授权的项目根目录。来源标识和验收模型仅在宿主已可靠提供时传入。服务不会自行调用第二个主模型，也不替主代理做事实核验。以下为调用顺序，在真实配置下启动任务可能产生模型费用。

```ts
const tasks = createTeamTasks({ directory, project, origin });
const { id } = tasks.start({
  requestId, memberId,
  title: '检查窄窗布局',
  objective: '确认工具栏在窄窗下仍可用',
  instructions: '只读检查，列出可复查的源码位置。',
  scope: { access: 'read-only', paths: ['src'] },
  acceptanceCriteria: [{ id: 'toolbar', description: '提供溢出处理的依据' }],
});
const current = await tasks.wait(id, 15000);
```

1. 同一项目内重发同一委派要复用 requestId。重复调用返回原任务，内容变化须换新 ID。成员排队、配置更新与会话恢复规则沿用下文。路径为项目相对路径，范围说明不能替代操作系统权限。
2. `wait` 返回 queued 或 running 时可以继续等待，超时不会重发或取消。卡片可读 `progress(id)`，按 revision 忽略旧消息。`events(id, afterSequence)` 只读指定序号之后的事件，每页最多 100 条。列表用 `list({ memberId, status, limit, offset })` 查询，默认 50 条，最多 100 条。
3. 只有 submitted 可验收。用 `get(id)` 核对当时的要求、配置快照和 delivery.content，独立复验后调用 `review(id, { expectedRevision, decision, checks, evidence, summary, feedback })`。expectedRevision 取这次交付的 revision。每项 check 包含 criterionId、result、reason。全部 passed 方可 accept；reject 需要未达标项和反馈。evidence 是含 kind 和 description 的非空数组。
4. `cancel(id)` 对排队任务直接取消，已派发的任务等待 ACP 回执。进程中断后先核实现场；重新调用 start 时使用新 requestId，并通过 previousTaskId 和 relation 关联 retry 或 rework。原任务记录保留。
5. 启动服务会核对该项目未结束任务的执行锁，已打开的服务在等待其他进程的任务时也会确认执行者是否仍然存在。可手动调用 `recover()` 核对本项目。`await tasks.drain()` 等待当前实例已安排的执行释放资源，不等待主代理验收。

如果项目目录在服务运行期间被替换或重定向，任务会在派发前停止。请核对项目授权后重新创建服务。新目录即使路径相同，也不会继承原项目的任务或 DSH 会话。指向同一真实目录的别名共享任务和会话。在同一连接和对话中，原卡片及验收凭据也可以跨别名使用。

**数据目录。** 本版使用第 5 版数据库，首次运行建立空库和预置 DSH。已有第 4 版 `bindings.sqlite` 经结构校验后在一个事务内迁移，原有记录和数据库外的模型目录、卡片记录继续使用。其他旧版结构或来自已废弃数据目录的记录仍不支持导入。

任务取消或 ACP 连接中断时，可通过 `get(id).partialOutput` 查看已收到的部分回复。只有 `submitted` 状态下的正式交付可以验收。

任务服务使用五张表，包括 tasks、task_deliveries、task_reviews、task_events 和 task_messages。正文、职责快照、汇报、问答、截断输出和验收意见留在本机，不自动清理。不要把密钥或无关内容放入任务与消息。当前 ACP 交付以文本为准，不从文本猜测结构化附件或证据。执行锁使用 `locks/tasks/<任务 ID>.sqlite`，连接关闭时释放，文件保留。跨进程取消通过数据库请求协调。

包含复用任务的卡片另在 `task-cards.sqlite` 保存项目、对话和有序任务标识，单人卡片还记录成员标识。不复制交付内容或保存验收凭据。升级前的普通卡片可按原批次恢复。旧版未记录的混合组合无法凭空重建，可在「任务」查看各项原记录。

## 配置与成员

在同一数据目录下使用 [createTeamConfiguration](src/bootstrap/configuration.ts) 和 [createTeamSessions](src/bootstrap/sessions.ts)。默认目录为 `~/.codexworkbench/luming-teams/data/`。首次打开空库时通过 [schema.ts](src/storage/schema.ts) 在 `bindings.sqlite` 一次建好八张表，并初始化一个 DSH 提供方。第 4 版数据库只需增加消息表，未匹配的结构会被拒绝打开。

| 操作 | 配置入口 |
| --- | --- |
| 查看提供方和引用 | `provider.list()`、`provider.get(id)`、`provider.usage(id)`、`provider.references(id)` |
| 添加与删除 | `provider.create(input)`、`provider.remove(id, revision)`。无成员、会话和任务引用才可删除。 |
| 保存设置 | `provider.update(id, revision, changes)`。传 settings 时提供完整的入口、参数和两个超时字段。 |
| 检查连接 | `await provider.testConnection(id)` 只握手，检查恢复和关闭能力 |
| 查模型和推理选项 | `await provider.discoverOptions(id)`、`await provider.discoverOptions(id, modelId)` |
| 管理成员 | `members.create(input)`、`members.copy(id, name)`、`members.move(id, revision, direction)`、`members.update(id, revision, changes)`、`members.remove(id, revision)` |
| 读取成员和候选 | `members.list()`、`members.get(id)`、`members.candidates()`。停用成员仍在管理列表中。 |
| 查询成员的项目会话 | `members.bindings(id)` 只查本地绑定，不启动提供方 |

成员可用头像标识见 [avatars](src/contracts/configuration.ts)。保存新名称、职责或模型后，下一次出队的任务读取新设置。遇到版本冲突先重新读取并核对差异，禁止直接覆盖。已有绑定或历史任务时可停用或复制成员，不能删除或切换提供方。

候选列表读取一个一致的数据库快照。其他实例在查询中途保存的修改会在下次查询中体现。编辑成员时，版本检查、合并修改和保存都在同一事务内完成，返回值是这次保存后的记录。

当前 DSH 的 Web 模型目录可脱离会话读取。Teams 走 ACP，握手没有模型目录，读取模型时通过 `--patch` 将默认 JSONL 会话存储重定向到临时目录，创建诊断会话、读取模型选项后关闭并清理目录。该路径不发送提示，不写入成员绑定。自定义 DSH 持久化后端的隔离效果尚未验证。普通目录读取不启动提供方。新建成员、切换提供方或查看已启用提供方时，面板会按需发起单独的后台检查。

以下代码展示从已登记成员读取绑定的方式，不会执行任务。

```ts
import { createTeamConfiguration } from './src/bootstrap/configuration.ts';

const { members } = createTeamConfiguration();
const positions = members.candidates();
const projects = positions.map(({ id }) => members.bindings(id));
```

## 会话入口

[createTeamSessions](src/bootstrap/sessions.ts) 按成员配置组装本地存储与 ACP 适配器。调用方传入已授权的真实项目根目录和已登记成员 ID，MCP 入口核对宿主上下文。自定义数据目录通过 `createTeamSessions({ directory })` 传入，与 `createTeamConfiguration(directory)` 一致。

成员 ID 必须是格式正确的 Unicode 字符串，不能全为空白或包含 NUL。Windows 上的项目根目录和自定义 `entryPath` 必须包含盘符和根分隔符，或使用完整的 UNC 共享路径。仅以单个斜杠或反斜杠开头的路径会被拒绝。

- `inspect({ project, memberId })` 打开或创建长期会话，返回绑定与可选配置。首次调用会写入绑定并在提供方创建会话。
- `prompt({ project, memberId }, text)` 从配置快照读取模型和推理强度，附上职位和职责后发送一次请求，可能产生模型费用。返回绑定、配置、回复文本和停止原因。推理强度为 null 时沿用会话当前值，空字符串保留提供方定义的语义。
- 两个入口均在返回前关闭 ACP 会话和子进程。下一次重新连接并恢复保存的标识。详见[会话管理](src/core/sessions/manager.ts)、[ACP 客户端](src/providers/acp/client.ts)与[SQLite 存储](src/storage/sessions/store.ts)。

本机验证环境使用 Node.js 24.24.0、DSH 0.3.0-rc.4 和 [ACP TypeScript SDK](https://github.com/agentclientprotocol/typescript-sdk) 2.15.0。此版 DSH 要求 Node.js `^24.22.3 || >=26.13.1`。DSH 由用户独立安装与配置。

### 本机 ACP 适配器

`kind: "acp"` 适用于独立的本机适配器，例如用户已安装的 Codex ACP 适配器。填写可执行程序的绝对路径，每行一个启动参数。程序须自行保证只读，支持会话恢复、关闭及模型选择。Teams 拒绝 ACP 额外授权，无法隔离不可信的本机进程。不要在启动参数中填写凭据。模型发现可能在适配器里留下诊断历史。产生绑定或任务后，通用适配器的入口和参数锁定。要使用另一个环境，请新增提供方并创建独立成员。

### DSH 入口

连接检查、模型发现和成员会话统一读取提供方的 `settings.entryPath`。留空（`null`）时，Teams 自动查找安装并核对入口。

- Windows 依次检查当前 Node 所带 npm 的全局安装目录、`%APPDATA%\npm` 和当前 Node 所在目录。
- macOS 先检查 `PATH` 中的首个 `dsh`，支持官方 npm 入口和指向官方桌面版 `Contents/Resources/runtime/cli/bin/dsh` 的符号链接。只有找不到 `dsh` 时才检查 `/Applications/DeepSeek Harness.app`。Teams 会核验桌面版签名。遇到未知脚本时会停止，不会跳过它改用另一份安装。

手动填写自定义 JavaScript 脚本的绝对路径时，脚本须自行完成认证。操作已有提供方时，首个参数必须是从目录核实的 ID。省略 ID 不会自动选择预置项。

```ts
const { provider } = createTeamConfiguration(directory);
const current = provider.get(providerId);
provider.update(current.id, current.revision, { settings: { ...current.settings, entryPath } });
await provider.testConnection(current.id);
const sessions = createTeamSessions({ directory });
```

保存配置时无需安装 DSH。主动检查连接或发现模型时，如果指定的脚本不存在或指向目录，诊断会报告入口文件问题。

请在适配器中单独配置凭据。管理页面和主代理工具会拒绝常见的明文凭据参数、认证请求头及带口令的地址，也不会在错误消息中复述凭据。任意自定义参数的含义无法靠文本检查完全识别，不能把密钥粘贴到启动设置中。

## 运行组件与许可

服务端通过 Agent Client Protocol SDK 和 Model Context Protocol SDK 连接本机适配器与宿主。管理面板和内联卡片使用 MCP Apps、React 与 Lucide。构建时将随包组件的版权和许可原文保留在 [runtime/server.mjs](runtime/server.mjs) 末尾的注释中。更新依赖时，请核对服务端和两个页面实际打包的组件，同步维护[构建脚本](build.mjs)中的清单。

## 开发检查

在仓库根目录使用 Node.js 24 和仓库锁定的 pnpm，按根锁文件准备依赖后运行以下命令。

```sh
pnpm --filter @codexworkbench/luming-teams lint
pnpm --filter @codexworkbench/luming-teams typecheck
pnpm --filter @codexworkbench/luming-teams test
pnpm --filter @codexworkbench/luming-teams test:lint
pnpm --filter @codexworkbench/luming-teams test:unit
pnpm --filter @codexworkbench/luming-teams test:integration
pnpm --filter @codexworkbench/luming-teams test:tasks
pnpm --filter @codexworkbench/luming-teams test:mcp
pnpm --filter @codexworkbench/luming-teams build
pnpm --filter @codexworkbench/luming-teams test:e2e
```

`build` 执行 Lint、前后端类型检查和默认测试，构建管理页和卡片两个单文件页面并打包到 `runtime/server.mjs`。随后按[商城目录](../../.agents/plugins/marketplace.json)核对插件条目，将 `plugin.json`、`mcp.json`、`assets/`、`skills/` 和 `runtime/` 复制到临时目录，检查图标并独立启动 stdio 服务。默认测试不调用付费模型。根目录的 `pnpm check` 和 `pnpm test` 也覆盖此包。

更新版本时同步修改 [插件清单](plugin.json)、[工作区包](package.json)和[服务与两张页面共用的版本号](src/contracts/version.ts)。执行 `pnpm build` 后用 `node tooling/check-marketplace-runtime.mjs` 核对已提交的运行包。检查暂存候选时使用 `--index`。

修改 [DESIGN.md](DESIGN.md) 的主题值后执行 `pnpm --filter @codexworkbench/luming-teams design:sync`。Lint 执行 `check:design` 检查规范及生成物。

先完成构建，再用 Playwright Chromium 运行 `pnpm test:teams-release`。`test:card` 可单独验证卡片。报告、截图和 JSON 结果按运行目录保存在 `artifacts/luming-teams/v<插件版本>/e2e/`，可用 `LUMING_E2E_RUN` 指定目录名。

在 Windows 安装了桌面版 Codex 的环境中，可用 PowerShell 执行下列隔离宿主测试。脚本在独立用户目录按仓库的商城条目安装插件，从安装缓存回读版本、图标、Skill 和运行包，再核对 Thread 入口、管理凭据、配置读写、职位、任务、卡片资源和项目隔离。使用 App Server 直接调用工具，不启动真实模型轮次，不会修改当前安装。

```powershell
pnpm --filter @codexworkbench/luming-teams test:desktop (Get-Command codex.exe).Source
```

`pnpm --filter @codexworkbench/luming-teams test:dsh` 另行调用本机 DSH，在隔离目录验证握手、模型发现、成员注册、创建、关闭和恢复。随后用不可用模型检查[派发前失败与去重](tests/live/task-lifecycle.mjs)，不发送推理请求。[真实测试脚本](tests/live/dsh.mjs) 的 `--shared-two-prompts` 模式需要单独授权，使用共享目录，发送两次合成请求并留下 DSH 会话。测试清理临时项目和临时 Teams 绑定。

系统凭据测试需显式设置 `LUMING_TEAMS_TEST_SYSTEM_CREDENTIALS=1` 再运行 `tests/integration/storage/system-credentials.test.mjs`。测试使用随机独立条目，结束后删除。插件目录内的 `node tests/live/secure-launch.mjs runtime/dsh-launch.mjs <DSH的lib/bin.js绝对路径>` 使用合成 Key 和拦截的模型目录请求，核对官方地址、项目配置隔离、子进程及恢复会话。

真实模型测试可能产生费用，需要单独授权。构建后在仓库根目录运行 `node plugins/luming-teams/e2e/desktop/app-server.mjs <codex.exe绝对路径> --live-vault`，隔离宿主不继承 Key，使用同一系统凭据启动两个只读合成任务，核对提问、随机回复、计算及验收。单项通信测试 `node plugins/luming-teams/tests/live/dsh-communication.mjs --shared-one-task` 也使用系统凭据，在共享 DSH 会话目录留下合成记录。

| 检查 | 规则来源 |
| --- | --- |
| 命名、控制流、条件与类型复杂度、错误传播、源码注释和留白 | [共享 ESLint 规则](../../tooling/studio-lint/script-rules.mjs) |
| 未使用变量、显式 any、遗漏或误用 Promise、弃用 API、分支穷尽性 | [共享 Oxlint 规则](../../tooling/studio-lint/oxlint.json) |
| 格式 | [仓库 Oxfmt 配置](../../tooling/.oxfmtrc.json) |
| React Hooks、宿主全局对象、间接加载、模块依赖和 I/O 归属 | [本包 ESLint 配置](eslint.config.mjs)和[依赖规则](lint/dependencies.mjs) |
| 成员与项目、任务与提供方会话的身份区分 | [编译期断言](tests/contracts/identity.types.ts) |

修改边界时，在[规则测试](tests/contracts/boundaries.test.mjs)里加入一个允许的调用和一个应拒绝的调用。用实际的文件路径和导入方式验证，检查命中的规则名。涉及构建入口时，用临时违规源码确认 `build` 会失败，移除后再跑一次。
