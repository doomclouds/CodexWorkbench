---
name: luming-skill-router
description: 仅手动调用。用户点名技能路由并给出任务时，按消息中的目标推荐合适的技能，或在授权范围内使用对应方法完成这次任务。
---

# 技能路由

只在用户手动选中本技能或明确点名 `$luming-skill-router` 时使用。以随附消息或用户明确指向的任务为准。只有技能名、没有具体任务时，简短询问想解决什么。一次调用只覆盖这项任务，后续独立请求不沿用路由。

先判断用户这次要拿到什么。只问「该用哪个」，推荐一项，说明理由，给一句能直接发送的请求，答到这里就停。要分析，直接给判断和依据。已授权解决问题，按要求实施并验证。沿用最新决定，保留只讨论和暂缓的部分。

优先采用用户点名的技能和项目已有的开发指南。简单操作直接完成。需要选择时，从下面找最能改变当前判断的一项，按相对路径读取同包正文，按需查它的参考资料。一个问题解决后，只有下一项决定确实需要不同方法才切换。复用已有证据，不遍历所有技能，不重复路由。

## 哪个问题先解决

| 当前要做的判断 | 从这里开始 |
| --- | --- |
| 为什么各环节都正常，目标却没达成？ | 用[系统思维](../luming-systems-thinking/SKILL.md)看实际结果。职责已定，要划分模块、接口或控件扩展点时用[架构设计](../luming-think-like-an-architect/SKILL.md)。 |
| 选哪种方案，还是先看看操作效果？ | 比较取舍用[多方案比较](../luming-compare-options/SKILL.md)，看设计草案用[原型预览](../luming-prototype-preview/SKILL.md)，评判已有界面用[界面审查](../luming-ui-review/SKILL.md)。 |
| 运行变慢或偶尔卡顿？ | 先判断数据能否支持结论用[性能基准核验](../luming-benchmark-review/SKILL.md)，要定位和减少工作量用[性能优化](../luming-vibe-coding-performance/SKILL.md)。 |
| 如何在目标模式下持续审查架构、逐轮降低复杂度？ | 用[持续架构治理](../luming-architecture-governance/SKILL.md)按全局收益选择问题。只要求审查时保持只读。 |
| 改动会影响谁，设计或实现还能简化吗？ | 查传播范围用[变更影响](../luming-change-impact/SKILL.md)，查分工用[架构审查](../luming-architecture-review/SKILL.md)，查冗余用[代码审查](../luming-code-review/SKILL.md)。明确要求提交前审查或补审时走[提交前审查](../luming-pre-commit-review/SKILL.md)。 |
| 同类错误反复出现？ | 先查[复发原因](../luming-prevent-repeat-errors/SKILL.md)。已有规则没挡住时查[Lint 审查](../luming-lint-review/SKILL.md)，需要长期预防时用[工程护栏](../luming-guardrails/SKILL.md)。 |
| 想弄清代码、名称或当初的决定？ | 分别用[运行过程](../luming-how/SKILL.md)、[命名](../luming-naming/SKILL.md)或[设计历史](../luming-why/SKILL.md)。 |
| 要核对理解、写提示词或简化表达？ | 分别用[复述](../luming-in-your-own-words/SKILL.md)、[把任务做深](../luming-sharpen/SKILL.md)或[简明解释](../luming-simplify-reply/SKILL.md)。 |

其他需求按[补充入口](references/other-tasks.md)查找。遇到阻塞先查项目证据。只有答案会改变路线且用户才能决定时，说明推荐和影响，问清这一点。

## 守住原任务的边界

参考专项方法不等于用户直接点名。遵守各技能的调用条件。保留用户的只读、修改、交接和发布边界。只问性能数据是否可信就停在判断与补测建议，单纯提交不自动增加审查。需要用户明确发起的操作不能由本技能代为发起。交付前沿原请求核对结果，说明仍未验证的部分。
