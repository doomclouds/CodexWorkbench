# Luming Skills

**v1.4.0 · 改动前保留现场，交付后逐项审阅截图、录屏和实测结果**

[阅读工程愿景](VISION.md) · [安装插件](#安装) · [查看全部 31 项技能](#技能与来源)

我们希望 AI 成为有独立判断力的工程伙伴。从第一性原理出发，先弄清用户真正需要的结果，敢于推翻自己的第一版方案，用更简单的设计解决问题，再用证据说明实际做到了什么。

## 从取证到复审

用 [交付审阅报告](skills/luming-delivery-report/SKILL.md) 在修复前保留现场、修复后沿相同操作复验。交付时提供一个离线 HTML 文件和同目录的证据，支持按任务查看原图、对比前后画面和跳到录像关键秒数。用户可以单独记录人工意见，复制给 Agent 或导出 Markdown。需要 Node.js 生成和检查，浏览报告无需启动服务。

- 「请用 `$luming-delivery-report` 修复目录排序，保留修复前后的输出，交付验收报告。」
- 「这是上一版的审阅意见。只对要求返工的项目复验，告诉我还缺什么。」

报告中的每个行为都能单独查看截图、录像和读数表。用[审查交付报告](skills/luming-delivery-review/SKILL.md)从原始需求反查证据，区分产品缺陷和报告缺口。

- 「请用 `$luming-delivery-review` 检查这份报告。逐项核对截图、视频和实际读数，说明哪里需要补证或返工。」

跨项目默认取证的约定见[全局规则](skills/luming-sync-global-agents/assets/AGENTS.md)。已有项目沿用自己的验收目录和工具。验证题目见[交付与复审试用题](evals/delivery-report.md)。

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

第一次接手项目，或发现既有规范没能拦住错误时，可以发「请用 `$luming-setup` 初始化当前项目的开发规范。先核对技术栈和已有检查，用一次真实改动说明哪些行为必须保住，怎样判断改对了。」只想先看建议，可以加一句「只给方案」。

它会把接手时必须知道的约定留在项目 `AGENTS.md`，把反复需要的项目特有步骤放进开发指南技能。能自动判断的规则优先交给已有工具和测试。允许修改检查时，可以明确范围，例如「可以调整现有构建检查和测试，验证一个模块失败时总构建也会失败。不要迁移目录或安装工具。」

拿不准该用哪项技能时，手动选中「技能路由」，在同一条消息里附上任务。例如「`$luming-skill-router` 新版报表号称快了一倍，但有人觉得更卡。先帮我判断该查什么，暂时不要改代码。」只想得到推荐时，可以加一句「只告诉我该用哪个技能」。路由只对这次任务生效。原有技能的手动和自动设置保持不变。

手动调用 `$luming-sync-global-agents`，把[随包提供的约定](skills/luming-sync-global-agents/assets/AGENTS.md)更新到本机 Codex 全局 `AGENTS.md`。更新前备份原件，保留本机独有条款。只想看差异时，发送「`$luming-sync-global-agents` 只核对」。更新插件不会自动改写本机约定。

选中「把问题说准」（`$luming-skills:luming-reframe` 或 `$luming-reframe`），发一张截图说「这里稀稀拉拉太难看了」就能开始完整教学。它会教你辨别可能的原因，结合你的材料讲解 **8～12 个专业术语**，逐项给出核实过的实例、出处和追问，再比较 **2～3 个相邻领域**的做法，指出遗漏的条件并重写需求。材料或可靠出处不足时会说明缺口。

即使上一轮正在改界面，只点名并评价截图也不会授权修改。中途说「改吧」，助手会继续修改和验证，最终答复仍会先给出完整教学，再说明改动和验证结果。说「只讲两个概念」就只讲这两个。想跳过教学，可以说「不用讲了，直接改」。

未点名时，普通操作和状态查询保持简洁。复杂讨论通常简讲 **3～5 个关键概念**。如果你只想找一个词，例如「大部分时候很快，偶尔等很久，这叫什么」，答清「长尾延迟」和它能描述的现象就够了。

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

想研究一件事怎样运转时，可以手动调用「系统思维与设计」，只讨论原理也可以。例如「请用 `$luming-systems-thinking` 帮我想透，团队任务需要显示进度百分比吗？我想知道自己什么时候该介入。」它会从一次实际协作出发，核对谁能观察和决定、软件值得承担哪些职责，以及[怎样判断实际效果](skills/luming-systems-thinking/references/outcome-validation.md)。

开发前手动调用一次 `$luming-think-like-an-architect`，用第一性原理区分必须保住的行为和可以拿掉的实现。设计[复杂控件](skills/luming-think-like-an-architect/references/complex-controls.md)时，先看调用体验，再推导内部分工。例如只换一列的画法，页面还需要自己处理布局、点击和刷新吗？沿[使用者的写法](skills/luming-think-like-an-architect/references/control-boundaries.md)核对声明式入口、组合扩展、共享运行时和失败恢复。

设计、编写和审查代码时，「见名知意」可以自动介入。也可以单独问「用 `$luming-naming` 看一下，只读这段调用，能分清消息已发送和设备已确认吗？」架构设计与架构审查共用这套判断。

- 只看设计时可以说「用 `$luming-think-like-an-architect` 设计可折叠表格，先给我看方案」。
- 直接开发时可以说「用 `$luming-think-like-an-architect` 实现可折叠表格，保留选择和编辑状态」。这次调用会持续指导本次任务的实现，遇到推翻原设计的新证据再调整相关部分。

两个审查技能都用第一性原理，分别检验分工和实现。以折叠表格为例。

- 用 `$luming-architecture-review` 追问「每个页面都必须维护可见行号吗？」用同一操作比较两套分工，核实状态归属、调用方责任和相关 Lint 规则。
- 用 `$luming-code-review` 追问「即使共用索引，折叠后仍要遍历全部行吗？」从调用契约倒推最少工作，挑战用一半代码保留全部功能。用相同输入比较行为、代码规模和运行代价。

准备提交时，用 `$luming-pre-commit-review` 对同一份差异先做架构审查，再做代码审查。第一轮按需调用「见名知意」和「Lint 审查」，不额外增加轮次。也可以直接说「把这批提交里没审过的部分补审一下」。即使工作区干净，补审也会查 Git 历史和已有审查结论，说明沿用了哪些结论、补了哪些轮次和改动、还有什么无法核实。已有基线时，另外复查与本轮相关的未解决高风险问题。按风险选择能证明判断的最小检查，有证据缺口再扩大验证。审查只给出意见。只要求提交时不会因此多做两轮审查。

要核实现有规则是否真的拦截违规，可以手动调用 `$luming-lint-review`。它从实际工程入口检查目标诊断、误报、漏检和重复约束。只查一条规则时，先验证该规则及相关入口。

「设计工程护栏」先区分本次回归和长期检查。比如「补一条回归用例，这次跑一次全量测试」会保留用例，后续构建频率不变。需要长期拦截时，先看能否消除违规路径或合并已有检查，再用真实正反例验证。「防止同类错误再犯」从独立发生的错例出发，先查共同原因，需要建立检查时再复用护栏方法。

手动调用 `$luming-vibe-coding-performance` 使用「许愿编程」。先核对用户何时看到正确结果，再查哪些读取、计算和重绘可以省掉。未指定目标时，可用端到端提速 1,000 倍挑战现有方案。已有测速记录时，用 `$luming-benchmark-review` 找出最慢的几次操作，核对长尾延迟、测量波动和性能预算。

只显示几十行却读取全表，查[按需读取和局部更新](skills/luming-vibe-coding-performance/references/incremental-work.md)，区分容器数量、数据访问与索引维护。可见对象很少却偶尔卡顿，查[运行时复用与慢帧定位](skills/luming-vibe-coding-performance/references/runtime-work.md)，对照创建、挂载、事件和绘制成本。

| 技能 | 调用方式 | 来源与调整 |
| --- | --- | --- |
| [初始化项目开发规范](skills/luming-setup/SKILL.md) | 手动 | 参考 [Matt Pocock 的项目设置](https://github.com/mattpocock/skills/blob/main/skills/engineering/setup-matt-pocock-skills/SKILL.md)，从实际开发任务提炼约定，按授权接入检查并验证违规能否阻断交付。 |
| [技能路由](skills/luming-skill-router/SKILL.md) | 手动 | 借鉴 [pstack 的任务选择](https://github.com/backnotprop/pstack/blob/main/skills/poteto-mode/SKILL.md)、[ECC 的职责分工](https://github.com/affaan-m/ECC/blob/main/AGENTS.md)和 [grill-me 的决策追问](https://github.com/mattpocock/skills/blob/main/skills/productivity/grilling/SKILL.md)，按用户附上的任务选择方法。 |
| [技能效果评测](skills/luming-skill-eval/SKILL.md) | 手动 | 用同一任务对照两版指令，检查行为变化及误触发。参考 pstack 的[评测方法](https://github.com/backnotprop/pstack/blob/8dc8b6a4d148e04599f0f09ea5043e7a8f87a343/skills/poteto-mode/playbooks/eval.md)。 |
| [追溯设计决定](skills/luming-why/SKILL.md) | 手动 | 从提交和设计记录追溯当时的约束、后续变化和仍然适用的理由。参考 pstack 的 [Why](https://github.com/backnotprop/pstack/blob/8dc8b6a4d148e04599f0f09ea5043e7a8f87a343/skills/why/SKILL.md)。 |
| [系统思维与设计](skills/luming-systems-thinking/SKILL.md) | 手动 | 本地编写。从具体场景建立系统模型，用反例检验不同理解会怎样影响软件设计。 |
| [把问题说准](skills/luming-reframe/SKILL.md) | 可自动 | 改编自 pstack 的 [reframe](https://github.com/backnotprop/pstack/blob/2a5621683e2bbb274efea8b52dd69f5beef6c25f/skills/reframe/SKILL.md)。点名时完整教学，日常复杂讨论中简短讲解。 |
| [把任务做深](skills/luming-sharpen/SKILL.md) | 手动 | 译自 pstack 的 [sharpen](https://github.com/backnotprop/pstack/blob/2a5621683e2bbb274efea8b52dd69f5beef6c25f/skills/sharpen/SKILL.md)。 |
| [执行或交接任务](skills/luming-run-brief/SKILL.md) | 手动 | 本地编写。执行指定的提示词或当前聊天里已整理好的任务，也可按明确要求从侧对话向主对话同步结论、交接执行。 |
| [用自己的话复述](skills/luming-in-your-own-words/SKILL.md) | 手动 | 译自 pstack 的 [in-your-own-words](https://github.com/backnotprop/pstack/blob/2a5621683e2bbb274efea8b52dd69f5beef6c25f/skills/in-your-own-words/SKILL.md)。多轮委托的示例和复述后的交付边界来自 Luming 的本地实践。 |
| [用大白话重说](skills/luming-simplify-reply/SKILL.md) | 手动 | 译自 pstack 的 [bro](https://github.com/backnotprop/pstack/blob/0bd986baf1396abce4fdfbf9b9fad072c9ef1c5c/skills/bro/SKILL.md)。用日常语言重说上一条助手答复，保留结论和关键条件。 |
| [整理我的协作习惯](skills/luming-capture-preferences/SKILL.md) | 手动 | 改编自 pstack 的 [automate-me](https://github.com/backnotprop/pstack/blob/0bd986baf1396abce4fdfbf9b9fad072c9ef1c5c/skills/automate-me/SKILL.md)。从用户指定的材料提炼长期约定，按适用范围归入已有规则或专项技能。 |
| [同步全局协作约定](skills/luming-sync-global-agents/SKILL.md) | 手动 | 本地编写。核对随附版本与本机全局 `AGENTS.md`，可只看差异或备份后更新。 |
| [讲清代码怎么运行](skills/luming-how/SKILL.md) | 可自动 | 改编自 pstack 的 [how](https://github.com/backnotprop/pstack/blob/0bd986baf1396abce4fdfbf9b9fad072c9ef1c5c/skills/how/SKILL.md)。沿实际入口讲清一次操作调用哪些代码、谁更新数据，并附上源码位置。 |
| [多方案比较](skills/luming-compare-options/SKILL.md) | 手动 | 本地编写。对照同类竞品或跨领域软件的相似功能，用同一任务比较各方案的结果与代价，给出推荐及改选条件。参考 pstack 的[设计空间原则](https://github.com/backnotprop/pstack/blob/9fa04c93a927f6e2adf50803acd227bfb55d77af/skills/principle-exhaust-the-design-space/SKILL.md)与 [Arena](https://github.com/backnotprop/pstack/blob/9fa04c93a927f6e2adf50803acd227bfb55d77af/skills/arena/SKILL.md)，以及 Piebald 收录的 [Claude Code 选项预览提示词](https://github.com/Piebald-AI/claude-code-system-prompts/blob/4d6fb3d5cf75a108799b25c8d33dff1d578afdb7/system-prompts/system-prompt-option-previewer.md)。 |
| [审查交付报告](skills/luming-delivery-review/SKILL.md) | 可自动 | 本地编写。参考 pstack 的[核实实际结果](https://github.com/backnotprop/pstack/blob/8b6f0a1f7f2bb11009816b76701f03ed5ebb56c7/skills/principle-prove-it-works/SKILL.md)和[验证行为](https://github.com/backnotprop/pstack/blob/8b6f0a1f7f2bb11009816b76701f03ed5ebb56c7/skills/principle-test-behavior-not-implementation/SKILL.md)，从原始证据独立判断能否接受。 |
| [交付审阅报告](skills/luming-delivery-report/SKILL.md) | 可自动 | 本地编写。沿用仓库交付报告的前后取证经验，参考 pstack 的[缺陷复现](https://github.com/backnotprop/pstack/blob/9fa04c93a927f6e2adf50803acd227bfb55d77af/automations/benny/skills/reproduce-and-fix-issues/SKILL.md)。附离线 HTML 模板与 Node.js 生成、检查脚本。 |
| [画出方案原型](skills/luming-prototype-preview/SKILL.md) | 可自动 | 本地编写。结合现有界面与风格，用 ImageGen 展示推荐方案的关键操作。 |
| [界面与交互审查](skills/luming-ui-review/SKILL.md) | 可自动 | 本地编写。按真实任务分四轮审查，也可单选一轮。各轮列出参考的 UI UX Pro Max、Google、Impeccable、gstack、Vercel 等资料，使用时无需安装这些工具。 |
| [像架构大师一样思考](skills/luming-think-like-an-architect/SKILL.md) | 手动 | 根据本仓库[原有工程设计技能](https://github.com/doomclouds/CodexWorkbench/blob/25c609f/plugins/luming-skills/skills/luming-architect/SKILL.md)重写。参考 pstack 的 [Architect](https://github.com/backnotprop/pstack/blob/9fa04c93a927f6e2adf50803acd227bfb55d77af/skills/architect/SKILL.md)与[第一性原理](https://github.com/backnotprop/pstack/blob/main/skills/principle-redesign-from-first-principles/SKILL.md)、ECC 的 [Code Architect](https://github.com/affaan-m/ECC/blob/main/agents/code-architect.md)、Matt Pocock 的 [Codebase Design](https://github.com/mattpocock/skills/blob/main/skills/engineering/codebase-design/SKILL.md) 与 [Grilling](https://github.com/mattpocock/skills/blob/main/skills/productivity/grilling/SKILL.md)，以及 Piebald 收录的 [Claude Code 规划提示词](https://github.com/Piebald-AI/claude-code-system-prompts/blob/4d6fb3d5cf75a108799b25c8d33dff1d578afdb7/system-prompts/agent-prompt-plan-mode-enhanced.md)。 |
| [见名知意](skills/luming-naming/SKILL.md) | 可自动 | 从调用处核对名称传达的对象、动作、数据粒度和完成条件，识别会导致误用的命名。 |
| [架构审查](skills/luming-architecture-review/SKILL.md) | 手动 | 本地编写。用第一性原理检验模块分工和调用关系，按需核对命名和工程约束。 |
| [Lint 审查](skills/luming-lint-review/SKILL.md) | 手动 | 本地编写。检查现有规则的必要性、误报、漏检和实际拦截效果，也供架构审查按需调用。 |
| [代码审查与精简](skills/luming-code-review/SKILL.md) | 手动 | 本地编写。参考 [Claude Code 提示词整理中的边界校验](https://github.com/Piebald-AI/claude-code-system-prompts/blob/4d6fb3d5cf75a108799b25c8d33dff1d578afdb7/system-prompts/system-prompt-doing-tasks-no-unnecessary-error-handling.md)、[pstack 的先删后加](https://github.com/backnotprop/pstack/blob/0bd986baf1396abce4fdfbf9b9fad072c9ef1c5c/skills/principle-subtract-before-you-add/SKILL.md)、[Anthropic Code Simplifier](https://claude.com/marketplace/plugins/code-simplifier) 和 [Lauren Tan 的原帖](https://x.com/poteto/status/2126754224843473374)。 |
| [提交前审查](skills/luming-pre-commit-review/SKILL.md) | 可自动 | 本地编写。按版本补齐漏审，分别给出架构审查和代码删减两轮结论。 |
| [变更影响审查](skills/luming-change-impact/SKILL.md) | 手动 | 改编自 pstack 的 [blast-radius](https://github.com/backnotprop/pstack/blob/0bd986baf1396abce4fdfbf9b9fad072c9ef1c5c/skills/blast-radius/SKILL.md)。查清改动在什么情况下会影响其他功能、调用方或旧数据。 |
| [许愿编程](skills/luming-vibe-coding-performance/SKILL.md) | 手动 | Vibe Coding 性能优化。用 `$luming-vibe-coding-performance` 从真实操作排查慢在哪里，按授权逐项提速，分别复测本机操作、服务响应和协作者看到结果的时间。 |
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
