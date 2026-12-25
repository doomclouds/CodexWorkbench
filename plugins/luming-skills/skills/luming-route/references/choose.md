# 从交付结果选入口

每行是一组容易混淆的请求。先选与当前问题吻合的一项。表中的链接相对本文件，用户无需手工调用下一项。

## 先弄清要解决什么

- 现有功能怎样运行 → [沿入口讲解](../../luming-how/SKILL.md)。当初为何这样决定 → [追溯历史依据](../../luming-why/SKILL.md)。有代码未必知道当年的理由。
- 描述现象却说不清概念 → [把问题说准](../../luming-reframe/SKILL.md)。要建立解释、推导职责或判断一个模型能否迁移 → [系统思维](../../luming-systems-thinking/SKILL.md)。区分一个假设、已证实的原因和反例。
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
