# Luming Skills

**v1.3.0 · 按需协作、工程设计与验证、经验提炼**

[工程愿景与真实案例](VISION.md) · [技能分层与两个闭环](VISION.md#技能怎样分层协作) · [从业务承诺到验收](VISION.md#从业务承诺到验收) · [怎样开始](#怎样开始) · [安装插件](#安装) · [全部 37 项技能](#技能清单)

我们希望 AI 成为有独立判断力的工程伙伴。从第一性原理出发，先弄清用户真正需要的结果，敢于推翻自己的第一版方案，用更简单的设计解决问题，再用证据说明实际做到了什么。

## 怎样开始

| 现在的情况 | 直接这样问 | 到哪里结束 |
| --- | --- | --- |
| 新项目没约定，或老项目要接入 | `$luming-setup 为当前项目设置工程方法，保留现有约定。` | 沿一项真实任务补项目规则、必要的专项技能和本地验收入口，复验后说明改了哪些文件 |
| 先看老项目缺什么 | `$luming-setup 只盘点导出模块，给我看会改哪几行、跑什么命令，先别改。` | 只读差异和可直接评审的改动样稿 |
| 有进展，拿不准下一步 | `$luming-next` | 优先建议和一条可直接发送的请求，或说明为什么可以结束 |
| 已知要交付什么，方法由 Agent 选 | `$luming-route 修复导出并验证，预览先别改。` | 按授权完成任务 |

例如一个项目的导出测试只看进程退出码。设置时可以在项目 `AGENTS.md` 指向已有测试，把「用读取端打开导出物」补到项目验证步骤里，再用缺少分片的临时副本确认错误会被拦住。如果原来的测试已经验证了这些结果，就复用它。详见[设置前后示例](skills/luming-setup/references/adoption.md)。项目设置不负责安装插件或修改全局配置。

在输入框选择 [`$luming-route` 按需协作](skills/luming-route/SKILL.md)，接着用自己的话描述需要什么。这个入口只在手动调用时使用。知道具体技能时，可以直接点名。

> $luming-route 导出会改变列表原来的顺序。请修复导出并验证。预览也有类似问题，先给建议，别改。

Agent 会从导出入口复现，核对修复后的文件内容与列表顺序。对预览只说明原因和建议。任务若改成「只告诉我该用哪个技能」，会在推荐和一条可直接发送的提示词处停止。选择这个入口不会自动把消息发送给别的对话。

### 一项需求怎样走到验证

| 你现在要做的判断 | 从哪里开始 | 何时继续 |
| --- | --- | --- |
| 认知与思考 | 描述现象，辨别概念，分清事实与假设 | 找到能区分解释的观察，再决定要不要改 |
| 工程设计与实现 | 比较直接实现和另一种实质不同的做法 | 明确调用、状态归属与授权后实施 |
| 验证与审查 | 从用户入口核对结果，用反例挑战关键判断 | 证据相反就回到假设、判据或实现，重新核对 |
| 经验沉淀 | 记录已验证的条件、风险与不适用的近邻 | 能预测其他场景时，提出复用建议 |
| 技能治理 | 比较现行做法和候选做法 | 用任务结果、误触发和额外成本决定是否保留 |

这些是查找方法的入口。简单工作可以直接完成，复杂工作也只加载下一个判断需要的内容。全局协作约定管决定和授权，项目规范管本项目的契约，共享参考保留可迁移的方法。详见[工程愿景](VISION.md)与[需求和技能对照](skills/luming-route/references/choose.md)。

## 1.0.0 标志着什么

1.0.0 将最初的 24 项技能连成一套初步成型的工程方法。人决定目标、约束和可接受的代价。AI 负责查清事实、提出不同做法、在授权范围内实施，并检验自己的判断。

例如，面对「折叠 5,000 行太慢了」，先问能否省掉重建整份列表的工作。设计时确定谁维护可见行的位置，编码时验证隐藏期间的修改能否保留，审查时再尝试推翻选定的方案。交付时，既要说明用户实际少等了多久，也要如实列出仍然慢的场景。

简单任务可以只用一项技能。需要多个技能协作时，让它们沿用同一份需求和证据，各自回答不同的问题。

## 后续版本约定

| 版本 | 演进方向 |
| --- | --- |
| `1.0.x` | 修复技能执行偏差，澄清说明和触发条件。1.0.2 还加入了界面与交互审查。 |
| `1.x.0`（从 `1.1.0` 起） | 在保留已有用法的前提下，新增工程能力或改进技能协作。 |
| `2.0.0` | 工程方法或协作方式发生重大变化时，说明变化原因和原有用法的迁移方式。 |

## 安装

在 Codex 中从 CodexWorkbench 商城安装「Luming Skills」。也可以使用 Codex CLI。

```sh
codex plugin marketplace add doomclouds/CodexWorkbench --ref main
codex plugin add luming-skills@codex-workbench
```

已添加商城时，可以运行 `codex plugin marketplace upgrade codex-workbench` 刷新目录。技能随包提供，无需构建。

## 技能与来源

在 Codex 输入框输入 `$` 可以选取技能。标为「可自动」的技能也可以由 Codex 根据任务选用。

手动调用 `$luming-sync-global-agents`，把[随包提供的约定](skills/luming-sync-global-agents/assets/AGENTS.md)更新到本机 Codex 全局 `AGENTS.md`。更新前备份原件，保留本机独有条款。只想看差异时，发送「`$luming-sync-global-agents` 只核对」。更新插件不会自动改写本机约定。

选中「把问题说准」（`$luming-skills:luming-reframe` 或 `$luming-reframe`），发一张截图说「这里稀稀拉拉太难看了」就能开始完整教学。它会教你辨别可能的原因，结合你的材料讲解 **8～12 个专业术语**，逐项给出核实过的实例、出处和追问，再比较 **2～3 个相邻领域**的做法，指出遗漏的条件并重写需求。材料或可靠出处不足时会说明缺口。

即使上一轮正在改界面，只点名并评价截图也不会授权修改。中途说「改吧」，助手会继续修改和验证，最终答复仍会先给出完整教学，再说明改动和验证结果。说「只讲两个概念」就只讲这两个。想跳过教学，可以说「不用讲了，直接改」。

未点名时，普通操作和状态查询保持简洁。讨论架构、技术选型、复杂需求或故障原因时，助手可以主动讲解 **3～5 个关键概念**，告诉你怎样辨别相似现象、下一步怎么问。要求简答时按你的要求回答。

在同一聊天刚确认一个方案后，发送 `$luming-run-brief` 即可按最新决定执行。可以先用 `$luming-sharpen` 整理任务，也可以直接讨论确认方案。目标或方案仍有歧义时，会请你按主题指认或选择。也可以直接指定另一份提示词，例如「用 `$luming-run-brief` 执行上面的只读审查」。已经交接的任务不会因再次输入技能名而自动开工或重新派发。

如果在侧对话确认了方案，还可以说「用 `$luming-run-brief` 把刚确认的任务发给主窗口执行」，将最终任务、授权和验收条件交给其对应的主对话。仅需传达决定时，说「用 `$luming-run-brief` 只把结论同步给主窗口」，这条消息不新增执行授权。侧对话会回报实际交接状态。执行任务的交接完成后，由主对话实施和交付。

有几个可行做法、需要决定选哪个时，用 `$luming-compare-options`。

用 `$luming-ui-review` 审查产品流程、界面、原型或截图。默认四轮独立判断，也可以按编号或名称单选。先说明谁从哪里开始、怎样算完成，再按任务选择专业概念和证据。重要发现由主审独立复核，区分已证实的缺陷、待验证的风险和设计建议。每项都有复查条件。

第一轮核对用户目标、对象与决策。第二轮沿一次操作追踪状态、焦点和恢复路径。第三轮分析视觉语言、排印与构图，比较精修和重排的代价。第四轮验证真实条件下能否完成任务并确认结果。只有截图时会说明哪些结论仍需实操。

[术语简介](skills/luming-ui-review/references/terminology.md)提供中英文术语、判断边界和追问示例。比如「关掉弹窗后下一键落在哪里」关注焦点恢复（Focus Restoration），「连续按 Tab 能否按合理顺序到达控件」关注焦点顺序（Focus Order）。两者需要不同的操作记录。

- 「`$luming-ui-review` 只看保存弹窗」限定审查对象，仍做四轮。
- 「`$luming-ui-review` 只审第三轮，看看这张截图为什么显得挤」只做视觉设计审查。
- 「`$luming-ui-review` 只看审美，为什么这两页像通用模板？」会指出值得保留的产品特征，比较局部精修与重新构图的效果和代价，说明什么证据会改变推荐。
- 「`$luming-ui-review` 我想删掉这个标签，能更干净吗？」会先核对目标，再找最依赖标签的状态，比较删减前后还能否分清对象和下一步操作。
- 「`$luming-ui-review` 只看交互设计，检查保存失败后怎样继续」只做第二轮。

### 从现实问题推导第一版

> $luming-systems-thinking 剧场的入场说明和现场布置都验收了，为什么还有人走错门？要改协作软件吗？

从[剧场换门](skills/luming-systems-thinking/examples/team-collaboration.md)看「按约交付」怎样与「实际入场」分开检验。也可以从[预约白跑](skills/luming-systems-thinking/examples/from-purpose-to-design.md)、[食谱改稿](skills/luming-systems-thinking/examples/document-references.md)、[课堂与台架的暂停](skills/luming-systems-thinking/examples/bms-hil.md)或[五个反例](skills/luming-systems-thinking/examples/counterexamples.md)开始。

[系统思维的六层导航](skills/luming-systems-thinking/SKILL.md#六层导航)支持按问题选读。要从零构思，先看[从现实要求推导软件规格](skills/luming-systems-thinking/references/requirements-derivation.md)。要决定人、设备和软件怎样分工，看[功能分配](skills/luming-systems-thinking/references/function-allocation.md)。已经做出第一版，想知道真实使用者有没有受益，看[效果验证](skills/luming-systems-thinking/references/outcome-validation.md)。软件职责明确后再进入架构设计。

已有一次实践，想把它带到下个项目时，可以问「`$luming-distill` 这次优化哪些值得复用？给我可直接采用的文字、正反评测题和建议落点，先别写入。」只想研究因果关系和[跨领域迁移条件](skills/luming-systems-thinking/references/transfer.md)时，用 `$luming-systems-thinking`。需要判断设计取舍时，按[真实变化选择设计模式](skills/luming-think-like-an-architect/references/pattern-selection.md)。核对重要主张时，可以从[跨场景反例](skills/luming-test-challenge/references/falsification.md)选择最小对照。

开发前手动调用一次 `$luming-think-like-an-architect`，用第一性原理区分必须保住的行为和可以拿掉的实现。先对比沿用现有边界与从零设计的方案，再用调用示例和反例检验职责与接口。

设计复用控件时，可以问「请用 `$luming-control-architecture` 设计排班时间轴。普通页面可以直接编辑，另一个页面需要审批。怎样只替换节假日的显示，并保证一次操作只提交一次？」参见[三个可运行的调用](skills/luming-control-architecture/examples/usage.mjs)和[试用题](evals/control-architecture.md)。

设计、编写和审查代码时，「见名知意」可以自动介入。也可以单独问「用 `$luming-naming` 看一下，只读这段调用，能分清消息已发送和设备已确认吗？」架构设计与架构审查共用这套判断。

- 只看设计时可以说「用 `$luming-think-like-an-architect` 设计可折叠表格，先给我看方案」。
- 直接开发时可以说「用 `$luming-think-like-an-architect` 实现可折叠表格，保留选择和编辑状态」。这次调用会持续指导本次任务的实现，遇到推翻原设计的新证据再调整相关部分。

两个审查技能都用第一性原理，分别检验分工和实现。以折叠表格为例。

- 用 `$luming-architecture-review` 追问「每个页面都必须维护可见行号吗？」用同一操作比较两套分工，核实状态归属、调用方责任和相关 Lint 规则。
- 用 `$luming-code-review` 追问「即使共用索引，折叠后仍要遍历全部行吗？」从调用契约倒推最少工作，挑战用一半代码保留全部功能。用相同输入比较行为、代码规模和运行代价。

准备提交时，用 `$luming-pre-commit-review` 对同一份差异先做架构审查，再做代码审查。第一轮按需调用「见名知意」和「Lint 审查」，不额外增加轮次。也可以直接说「把这批提交里没审过的部分补审一下」。即使工作区干净，补审也会查 Git 历史和已有审查结论，说明沿用了哪些结论、补了哪些轮次和改动、还有什么无法核实。已有基线时，另外复查与本轮相关的未解决高风险问题。按风险选择能证明判断的最小检查，有证据缺口再扩大验证。审查只给出意见。只要求提交时不会因此多做两轮审查。

要核实现有规则是否真的拦截违规，可以手动调用 `$luming-lint-review`。它从实际工程入口检查目标诊断、误报、漏检和重复约束。只查一条规则时，先验证该规则及相关入口。

「设计工程护栏」先区分本次回归和长期检查。比如「补一条回归用例，这次跑一次全量测试」会保留用例，后续构建频率不变。需要长期拦截时，先看能否消除违规路径或合并已有检查，再用真实正反例验证。「防止同类错误再犯」从独立发生的错例出发，先查共同原因，需要建立检查时再复用护栏方法。

手动调用 `$luming-vibe-coding-performance` 使用「许愿编程」。先验证计时终点，再从可见结果倒推最少工作。大数据场景可用[按需读取和局部更新](skills/luming-vibe-coding-performance/references/incremental-work.md)比较总量、当前需求和变化量，复测完整操作及回退。未指定目标时，用端到端提速 1,000 倍挑战现有方案。

<a id="三种工程验证工具"></a>

### 工程验证工具

随包脚本使用 Node.js 24，不依赖第三方包。命令行读取本地 JSON，不执行材料里的命令。项目负责按授权运行测试或构建，提供真实的输入、日志和身份。选择自动寻找反例时，由项目测试代码传入隔离的探针。只要求分析时沿用已有证据。

| 想确认的事 | 示例请求 | 如何使用结果 |
| --- | --- | --- |
| 迟到的回执会不会改变结果 | 「用 `$luming-verify-interleavings` 列出断点、数据与应答的可能顺序，对照两次重放，找出第一处差异。」 | [事件顺序验证](skills/luming-verify-interleavings/SKILL.md)生成计划并比较项目记录。实际重放由项目夹具完成。 |
| 删一组测试会失去哪项保护 | 「用 `$luming-test-challenge` 对照两套测试，确认候选能抓到哪个旧错，合法重构会不会被拦住。」 | [测试故障对照](skills/luming-test-challenge/SKILL.md)比较已运行的正常、故障和合法样例。只讨论测试设计时用[测试质量审查](skills/luming-test-review/SKILL.md)。 |
| 目标规则是否真的阻断构建 | 「用 `$luming-rule-check` 核对业务文件和获准目录的构建结果，区分警告、错误和未命中。」 | [规则生效检查](skills/luming-rule-check/SKILL.md)分析 MSBuild 记录。配置生效和审批权限分别判断。 |
| 有没有绕过公开入口的路径 | 「用 `$luming-guardrails` 检查依赖图，找出间接越界及扫描缺口。」 | [依赖边界检查](skills/luming-guardrails/references/boundary.md)返回路径证据，日常构建能否拦住仍需实测。 |
| 怎样找到测试没覆盖的条件组合 | 「通常测试没问题，偶尔结果顺序会错。请用本地夹具找一组能稳定重现的输入。」 | [组合与缩减](skills/luming-test-challenge/references/counterexamples.md)生成计划，项目探针确认故障并重放。 |
| 需求连续变化后哪种设计更易维护 | 「用 `$luming-think-like-an-architect` 逐轮核对两种设计。」 | [架构演化对照](skills/luming-think-like-an-architect/references/evolution.md)先查旧行为回归与漏测，再分开统计调用方和实现改动。 |

从仓库根目录运行 `node --test "plugins/luming-skills/evals/*.test.mjs"`，可检查六个工具的输入、结果及失败分支。技能能否在当前宿主被选中还需另外核对。

### 技能清单

| 技能 | 调用方式 | 来源与调整 |
| --- | --- | --- |
| [设置项目工程方法](skills/luming-setup/SKILL.md) | 手动 | 保留项目约定，沿真实任务补规则、专项技能与验收入口。参考 pstack 的[项目验证](https://github.com/backnotprop/pstack/blob/8b6f0a1f7f2bb11009816b76701f03ed5ebb56c7/skills/create-verification-skill/SKILL.md)与 ECC 的[配置盘点](https://github.com/affaan-m/ECC/blob/2cf567c031dc11b42375b90924b6bbeed6bed43e/skills/configure-ecc/SKILL.md)。 |
| [下一步做什么](skills/luming-next/SKILL.md) | 手动 | 只分析现状，推荐一个优先动作、澄清关键问题或建议结束。 |
| [提炼工程经验](skills/luming-distill/SKILL.md) | 手动 | 把一次实践变成可复用的判断、适用边界和正反例。默认在当前答复中交付。 |
| [按需协作](skills/luming-route/SKILL.md) | 手动 | 在当前对话分清授权、选择方法并验证结果。借鉴 pstack 的 [poteto-mode](https://github.com/backnotprop/pstack/blob/8b6f0a1f7f2bb11009816b76701f03ed5ebb56c7/skills/poteto-mode/SKILL.md) 按任务选择工作流程的思路。 |
| [技能效果评测](skills/luming-skill-eval/SKILL.md) | 手动 | 用同一任务对照两版指令，检查行为变化及误触发。参考 pstack 的[评测方法](https://github.com/backnotprop/pstack/blob/8dc8b6a4d148e04599f0f09ea5043e7a8f87a343/skills/poteto-mode/playbooks/eval.md)。 |
| [追溯设计决定](skills/luming-why/SKILL.md) | 手动 | 从提交和设计记录追溯当时的约束、后续变化和仍然适用的理由。参考 pstack 的 [Why](https://github.com/backnotprop/pstack/blob/8dc8b6a4d148e04599f0f09ea5043e7a8f87a343/skills/why/SKILL.md)。 |
| [系统思维 · 从现实推导软件职责](skills/luming-systems-thinking/SKILL.md) | 手动 | 从目的、机制与现实限制推导软件能改变什么，检验哪些能力可以省去。 |
| [把问题说准](skills/luming-reframe/SKILL.md) | 可自动 | 改编自 pstack 的 [reframe](https://github.com/backnotprop/pstack/blob/2a5621683e2bbb274efea8b52dd69f5beef6c25f/skills/reframe/SKILL.md)。点名时完整教学，日常复杂讨论中简短讲解。 |
| [把任务做深](skills/luming-sharpen/SKILL.md) | 手动 | 译自 pstack 的 [sharpen](https://github.com/backnotprop/pstack/blob/2a5621683e2bbb274efea8b52dd69f5beef6c25f/skills/sharpen/SKILL.md)。 |
| [执行或交接任务](skills/luming-run-brief/SKILL.md) | 手动 | 本地编写。执行指定的提示词或当前聊天里已整理好的任务，也可按明确要求从侧对话向主对话同步结论、交接执行。 |
| [用自己的话复述](skills/luming-in-your-own-words/SKILL.md) | 手动 | 译自 pstack 的 [in-your-own-words](https://github.com/backnotprop/pstack/blob/2a5621683e2bbb274efea8b52dd69f5beef6c25f/skills/in-your-own-words/SKILL.md)。多轮委托的示例和复述后的交付边界来自 Luming 的本地实践。 |
| [用大白话重说](skills/luming-simplify-reply/SKILL.md) | 手动 | 译自 pstack 的 [bro](https://github.com/backnotprop/pstack/blob/0bd986baf1396abce4fdfbf9b9fad072c9ef1c5c/skills/bro/SKILL.md)。用日常语言重说上一条助手答复，保留结论和关键条件。 |
| [整理我的协作习惯](skills/luming-capture-preferences/SKILL.md) | 手动 | 改编自 pstack 的 [automate-me](https://github.com/backnotprop/pstack/blob/0bd986baf1396abce4fdfbf9b9fad072c9ef1c5c/skills/automate-me/SKILL.md)。从用户指定的材料提炼长期约定，按适用范围归入已有规则或专项技能。 |
| [同步全局协作约定](skills/luming-sync-global-agents/SKILL.md) | 手动 | 本地编写。核对随附版本与本机全局 `AGENTS.md`，可只看差异或备份后更新。 |
| [讲清代码怎么运行](skills/luming-how/SKILL.md) | 可自动 | 改编自 pstack 的 [how](https://github.com/backnotprop/pstack/blob/0bd986baf1396abce4fdfbf9b9fad072c9ef1c5c/skills/how/SKILL.md)。沿实际入口讲清一次操作调用哪些代码、谁更新数据，并附上源码位置。 |
| [多方案比较](skills/luming-compare-options/SKILL.md) | 手动 | 本地编写。对照同类竞品或跨领域软件的相似功能，用同一任务比较各方案的结果与代价，给出推荐及改选条件。参考 pstack 的[设计空间原则](https://github.com/backnotprop/pstack/blob/9fa04c93a927f6e2adf50803acd227bfb55d77af/skills/principle-exhaust-the-design-space/SKILL.md)与 [Arena](https://github.com/backnotprop/pstack/blob/9fa04c93a927f6e2adf50803acd227bfb55d77af/skills/arena/SKILL.md)，以及 Piebald 收录的 [Claude Code 选项预览提示词](https://github.com/Piebald-AI/claude-code-system-prompts/blob/4d6fb3d5cf75a108799b25c8d33dff1d578afdb7/system-prompts/system-prompt-option-previewer.md)。 |
| [用证据交付任务](skills/luming-delivery-report/SKILL.md) | 可自动 | 本地编写。沿用仓库交付报告的前后取证经验，参考 pstack 的[缺陷复现](https://github.com/backnotprop/pstack/blob/9fa04c93a927f6e2adf50803acd227bfb55d77af/automations/benny/skills/reproduce-and-fix-issues/SKILL.md)。附单项与多项共用的离线 HTML 模板。 |
| [画出方案原型](skills/luming-prototype-preview/SKILL.md) | 可自动 | 本地编写。结合现有界面与风格，用 ImageGen 展示推荐方案的关键操作。 |
| [界面与交互审查](skills/luming-ui-review/SKILL.md) | 可自动 | 本地编写。按真实任务分四轮审查，也可单选一轮。各轮列出参考的 UI UX Pro Max、Google、Impeccable、gstack、Vercel 等资料，使用时无需安装这些工具。 |
| [复杂控件架构设计](skills/luming-control-architecture/SKILL.md) | 可自动 | 本地编写。用普通调用、局部定制和业务接管验证接口、写入权与生命周期。 |
| [像架构大师一样思考](skills/luming-think-like-an-architect/SKILL.md) | 手动 | 根据本仓库[原有工程设计技能](https://github.com/doomclouds/CodexWorkbench/blob/25c609f/plugins/luming-skills/skills/luming-architect/SKILL.md)重写。参考 pstack 的 [Architect](https://github.com/backnotprop/pstack/blob/9fa04c93a927f6e2adf50803acd227bfb55d77af/skills/architect/SKILL.md)与[第一性原理](https://github.com/backnotprop/pstack/blob/main/skills/principle-redesign-from-first-principles/SKILL.md)、ECC 的 [Code Architect](https://github.com/affaan-m/ECC/blob/main/agents/code-architect.md)、Matt Pocock 的 [Codebase Design](https://github.com/mattpocock/skills/blob/main/skills/engineering/codebase-design/SKILL.md) 与 [Grilling](https://github.com/mattpocock/skills/blob/main/skills/productivity/grilling/SKILL.md)，以及 Piebald 收录的 [Claude Code 规划提示词](https://github.com/Piebald-AI/claude-code-system-prompts/blob/4d6fb3d5cf75a108799b25c8d33dff1d578afdb7/system-prompts/agent-prompt-plan-mode-enhanced.md)。 |
| [见名知意](skills/luming-naming/SKILL.md) | 可自动 | 从调用处核对名称传达的对象、动作、数据粒度和完成条件，识别会导致误用的命名。 |
| [架构审查](skills/luming-architecture-review/SKILL.md) | 手动 | 本地编写。用第一性原理检验模块分工和调用关系，按需核对命名和工程约束。 |
| [Lint 审查](skills/luming-lint-review/SKILL.md) | 手动 | 本地编写。检查现有规则的必要性、误报、漏检和实际拦截效果，也供架构审查按需调用。 |
| [代码审查与精简](skills/luming-code-review/SKILL.md) | 手动 | 本地编写。参考 [Claude Code 提示词整理中的边界校验](https://github.com/Piebald-AI/claude-code-system-prompts/blob/4d6fb3d5cf75a108799b25c8d33dff1d578afdb7/system-prompts/system-prompt-doing-tasks-no-unnecessary-error-handling.md)、[pstack 的先删后加](https://github.com/backnotprop/pstack/blob/0bd986baf1396abce4fdfbf9b9fad072c9ef1c5c/skills/principle-subtract-before-you-add/SKILL.md)、[Anthropic Code Simplifier](https://claude.com/marketplace/plugins/code-simplifier) 和 [Lauren Tan 的原帖](https://x.com/poteto/status/2126754224843473374)。 |
| [提交前审查](skills/luming-pre-commit-review/SKILL.md) | 可自动 | 本地编写。按版本补齐漏审，分别给出架构审查和代码删减两轮结论。 |
| [变更影响审查](skills/luming-change-impact/SKILL.md) | 手动 | 改编自 pstack 的 [blast-radius](https://github.com/backnotprop/pstack/blob/0bd986baf1396abce4fdfbf9b9fad072c9ef1c5c/skills/blast-radius/SKILL.md)。查清改动在什么情况下会影响其他功能、调用方或旧数据。 |
| [许愿编程](skills/luming-vibe-coding-performance/SKILL.md) | 手动 | Vibe Coding 性能优化。用 `$luming-vibe-coding-performance` 从真实操作排查慢在哪里，按授权逐项提速，分别复测本机操作、服务响应和协作者看到结果的时间。 |
| [事件顺序验证](skills/luming-verify-interleavings/SKILL.md) | 手动 | 本地编写。复用工程夹具，对照实际事件与回执。参考 pstack [Statechart](https://github.com/cursor/plugins/tree/main/pstack/skills/statechart) 对反例与检查范围的处理。 |
| [查找反例与测试故障对照](skills/luming-test-challenge/SKILL.md) | 可自动 | 核对[合法变体与相邻错误](skills/luming-test-challenge/references/variants.md)，或在总预算内[分别复验多种失败](skills/luming-test-challenge/references/counterexamples.md#同时寻找不同的失败)。也可核对测试留删引起的检出差异。 |
| [规则生效检查](skills/luming-rule-check/SKILL.md) | 手动 | 本地编写。对照实际编译项、MSBuild 诊断和阻断结果。 |
| [测试质量审查](skills/luming-test-review/SKILL.md) | 手动 | 工程质量。设计测试、核对漏检与误报，判断用例是否值得长期维护。参考 [Matt Pocock 的 TDD](https://github.com/mattpocock/skills/tree/main/skills/engineering/tdd)、[pstack 的行为测试原则](https://github.com/backnotprop/pstack/tree/main/skills/principle-test-behavior-not-implementation)、[ECC 的测试协作](https://github.com/affaan-m/ECC/tree/main/skills/test-collaboration)、[OpenClaw 清理实例](https://github.com/openclaw/openclaw/pull/191917)、[Testing Library](https://testing-library.com/docs/guiding-principles/) 与 [Playwright](https://playwright.dev/docs/test-retries)。 |
| [性能基准核验](skills/luming-benchmark-review/SKILL.md) | 手动 | 改编自 pstack 的 [benchmark-checklist](https://github.com/backnotprop/pstack/blob/0bd986baf1396abce4fdfbf9b9fad072c9ef1c5c/skills/benchmark-checklist/SKILL.md)。核实测到了什么、结果对不对，以及测速数据能否支持提速或回退的结论。 |
| [设计工程护栏](skills/luming-guardrails/SKILL.md) | 可自动 | 本地编写。用第一性原理检查能否消除出错路径，区分本次验收和长期规则，定向验证拦截效果。参考 pstack 的 [correct](https://github.com/backnotprop/pstack/blob/0bd986baf1396abce4fdfbf9b9fad072c9ef1c5c/skills/correct/SKILL.md)、[将经验落实到结构](https://github.com/backnotprop/pstack/blob/0bd986baf1396abce4fdfbf9b9fad072c9ef1c5c/skills/principle-encode-lessons-in-structure/SKILL.md)和[测试行为](https://github.com/backnotprop/pstack/blob/0bd986baf1396abce4fdfbf9b9fad072c9ef1c5c/skills/principle-test-behavior-not-implementation/SKILL.md)。 |
| [防止同类错误再犯](skills/luming-prevent-repeat-errors/SKILL.md) | 手动 | 改编自 pstack 的 [correct](https://github.com/backnotprop/pstack/blob/0bd986baf1396abce4fdfbf9b9fad072c9ef1c5c/skills/correct/SKILL.md)。找到同类错误反复发生的原因，核对改法能拦住旧错，也允许正常用法。 |
| [卡帕西编程准则](skills/luming-karpathy-guidelines/SKILL.md) | 可自动 | 译自 multica-ai 的 [karpathy-guidelines](https://github.com/multica-ai/andrej-karpathy-skills/blob/2c606141936f1eeef17fa3043a72095b4765b9c2/skills/karpathy-guidelines/SKILL.md)。上游根据 [Andrej Karpathy 的观察](https://x.com/karpathy/status/2015883857489522876)整理成四条编程准则。 |
| [Luming · 回复与写作](skills/luming-writing-style/SKILL.md) | 可自动 | 本地编写，用于撰写、润色和审阅中文文稿、技术说明、报告与 Codex 技能，也可按要求调整回复措辞。写作参考见[作者与作品来源](skills/luming-writing-style/references/author-sources.md)。 |

## 上游许可

**pstack** 的九项译作和改编沿用上游 [MIT 许可](https://github.com/backnotprop/pstack/blob/2a5621683e2bbb274efea8b52dd69f5beef6c25f/LICENSE)。原版权声明和许可全文收录如下。

<details>
<summary>pstack 版权声明与 MIT 许可原文</summary>

```text
MIT License

Copyright (c) 2026 Lauren Tan

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

</details>

**andrej-karpathy-skills** 在上述提交的 [README 许可章节](https://github.com/multica-ai/andrej-karpathy-skills/blob/2c606141936f1eeef17fa3043a72095b4765b9c2/README.md#license)和[原技能文件头](https://github.com/multica-ai/andrej-karpathy-skills/blob/2c606141936f1eeef17fa3043a72095b4765b9c2/skills/karpathy-guidelines/SKILL.md#L4)中标注 MIT。许可标准文本见 [Open Source Initiative 的 MIT License](https://opensource.org/license/mit)。
