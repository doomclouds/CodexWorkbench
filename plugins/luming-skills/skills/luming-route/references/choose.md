# 从交付结果选入口

这份索引供「按需协作」与「下一步做什么」共用。先看用户想得到哪种结果。这里只帮助选择，是否执行取决于用户的请求和当前入口。

## 先弄清要解决什么

- 还不知道下一步该解决什么 → [下一步做什么](../../luming-next/SKILL.md)，只建议或说明可以结束。已经知道要交付什么，只想选一个技能 → 直接推荐，不再转回路由。已经在「下一步做什么」中时，跳过它自己。
- 给新仓库建立工程约定、检查老项目或补齐项目验证入口 → [设置项目工程方法](../../luming-setup/SKILL.md)。只盘点不写入。仅安装插件、改个人全局规则或修复一次产品缺陷时不做项目接入。

- 现有功能怎样运行 → [沿入口讲解](../../luming-how/SKILL.md)。当初为何这样决定 → [追溯历史依据](../../luming-why/SKILL.md)。有代码未必知道当年的理由。
- 描述现象却说不清概念 → [把问题说准](../../luming-reframe/SKILL.md)。想从现实活动的目的与运转原理推导软件该做什么、研究整体行为或判断模型能否迁移 → [系统思维](../../luming-systems-thinking/SKILL.md)。软件职责已定，要分模块和接口再进入架构设计。
- 核对双方理解 → [复述](../../luming-in-your-own-words/SKILL.md)。交付更好的任务提示词 → [把任务做深](../../luming-sharpen/SKILL.md)。执行已确认方案或用户明确要求交接 → [执行或交接](../../luming-run-brief/SKILL.md)。复述、写提示词、执行和发送各有不同终点。

## 设计、实现或排查

- 多个可行方向之间取舍 → [比较方案](../../luming-compare-options/SKILL.md)。确定新模块、接口与状态归属 → [架构设计](../../luming-think-like-an-architect/SKILL.md)。多个调用方要扩展有复杂生命周期的控件 → [复杂控件架构](../../luming-control-architecture/SKILL.md)。
- 先看视觉方案 → [原型预览](../../luming-prototype-preview/SKILL.md)。检查现有界面、交互或可用性 → [界面审查](../../luming-ui-review/SKILL.md)。普通文案或样式小改直接做。
- 卡顿、读写量过大，需要诊断或优化 → [性能优化](../../luming-vibe-coding-performance/SKILL.md)。只问证据能否支持「更快」 → [基准核验](../../luming-benchmark-review/SKILL.md)。
- 已定位的常规修复从最小复现入手，改后走原入口并核对相邻行为。需要约束实现复杂度 → [简单实现](../../luming-karpathy-guidelines/SKILL.md)。只问表达是否清楚 → [命名](../../luming-naming/SKILL.md)。

## 验证与审查

- 已有分工是否合理 → [架构审查](../../luming-architecture-review/SKILL.md)。具体实现有无错误或冗余 → [代码审查](../../luming-code-review/SKILL.md)。哪些调用方受到影响 → [变更影响](../../luming-change-impact/SKILL.md)。明确要求提交前审查或补审 → [提交前审查](../../luming-pre-commit-review/SKILL.md)。单纯提交不自动补审。
- 判断测试是否值得保留、在哪一层补 → [测试质量](../../luming-test-review/SKILL.md)。要找漏检输入或比较已有故障记录 → [反例与故障对照](../../luming-test-challenge/SKILL.md)。输入相同但事件先后改变结果 → [事件顺序验证](../../luming-verify-interleavings/SKILL.md)。计划和推演都不能替代实际重放。
- 已有静态检查覆盖哪些文件 → [Lint 审查](../../luming-lint-review/SKILL.md)。从实际构建记录判断是否阻断 → [规则核验](../../luming-rule-check/SKILL.md)。为新约束选择保护措施 → [设计护栏](../../luming-guardrails/SKILL.md)。同类错误反复出现 → [追查复发原因](../../luming-prevent-repeat-errors/SKILL.md)。

## 交付、经验与维护

- 要一份可复核的验收报告 → [证据交付](../../luming-delivery-report/SKILL.md)。润色技术文稿 → [回复与写作](../../luming-writing-style/SKILL.md)。只想听简单解释 → [简明复述](../../luming-simplify-reply/SKILL.md)。
- 沉淀个人协作习惯 → [整理偏好](../../luming-capture-preferences/SKILL.md)。把一次实践整理成可复用方法与正反评测题 → [提炼工程经验](../../luming-distill/SKILL.md)。修改协作约定与跨对话发送都需要用户明确要求。
- 检验新旧指令能否改变行为 → [技能评测](../../luming-skill-eval/SKILL.md)。用户要求核对或同步本机全局规则 → [同步协作约定](../../luming-sync-global-agents/SKILL.md)。仅评估差异时不写入。
