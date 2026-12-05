# 审查方法对照

这些资料回答了审查中不同的疑问。例如，怀疑某层封装多余时，可以查看它让调用方少承担了什么；怀疑测试漏报时，可以检查什么样的错误会让断言失败。

| 参考 | 在审查中怎样使用 |
| --- | --- |
| [Google Engineering Practices 的代码审查指南](https://google.github.io/eng-practices/review/reviewer/looking-for.html)和[评审标准](https://google.github.io/eng-practices/review/reviewer/standard.html) | 分别检查功能、复杂度和测试。能举出错误结果或维护成本时提出修改；个人偏好可以建议，不阻断交付。 |
| [Martin Fowler 对 YAGNI 的解释](https://martinfowler.com/bliki/Yagni.html) | 区分当前维护工作和为未来功能提前付出的成本。审查新增扩展点时，查今天谁用得上它；有助于当前修改的重构本身就有收益。 |
| [Claude Code 提示词整理中的已删除行为检查](https://github.com/Piebald-AI/claude-code-system-prompts/blob/4d6fb3d5cf75a108799b25c8d33dff1d578afdb7/system-prompts/skill-code-review-angle-b-removed-behavior-auditor.md)、[跨文件调用追踪](https://github.com/Piebald-AI/claude-code-system-prompts/blob/4d6fb3d5cf75a108799b25c8d33dff1d578afdb7/system-prompts/skill-code-review-angle-c-cross-file-tracer.md)和[避免多余错误处理](https://github.com/Piebald-AI/claude-code-system-prompts/blob/4d6fb3d5cf75a108799b25c8d33dff1d578afdb7/system-prompts/system-prompt-doing-tasks-no-unnecessary-error-handling.md) | 读差异的两侧。先记下旧实现守住的条件，再追到新入口和调用方，验证条件仍然成立。该仓库是第三方整理。 |
| pstack 的[先删后加](https://github.com/backnotprop/pstack/blob/0bd986baf1396abce4fdfbf9b9fad072c9ef1c5c/skills/principle-subtract-before-you-add/SKILL.md)、[降低阅读负担](https://github.com/backnotprop/pstack/blob/0bd986baf1396abce4fdfbf9b9fad072c9ef1c5c/skills/principle-minimize-reader-load/SKILL.md)、[幂等操作](https://github.com/backnotprop/pstack/blob/0bd986baf1396abce4fdfbf9b9fad072c9ef1c5c/skills/principle-make-operations-idempotent/SKILL.md)和[行为测试](https://github.com/backnotprop/pstack/blob/0bd986baf1396abce4fdfbf9b9fad072c9ef1c5c/skills/principle-test-behavior-not-implementation/SKILL.md) | 比较删前删后要追踪的层数和可变状态；沿实际重试路径检查最终副作用；用保持行为和破坏行为的两种修改检验测试的区分力。 |
| [Anthropic Code Simplifier 的代理说明](https://github.com/anthropics/claude-plugins-official/blob/main/plugins/code-simplifier/agents/code-simplifier.md) | 对照简化前后的行为和可读性。把分支压成一行却让执行顺序更难看懂时，保留展开的写法。 |
| [Lauren Tan 的原帖](https://x.com/poteto/status/2126754224843473374)（[正文镜像](https://www.nitter.cf/poteto/status/2126754224843473374)） | 把大胆的目标变成可反驳的问题：删掉整层会破坏哪条保证？性能收益能否实测？从一次历史缺陷提炼出的性质，能否被另一个合法输入推翻？删行比例、提速倍数和属性测试数量都不作验收指标。 |

## 旧入口能否随调用方一起迁移

pstack 建议在重构内部接口时，同批迁移调用方并删除旧入口。这项建议适用于能协调发布、也没有外部使用者依赖旧接口的项目。已保存的文件和其他程序读取的协议字段都可能绕过源码里的直接调用。[迁移调用方再删除旧接口](https://github.com/backnotprop/pstack/blob/0bd986baf1396abce4fdfbf9b9fad072c9ef1c5c/skills/principle-migrate-callers-then-delete-legacy-apis/SKILL.md#L11-L14) · [检查符号搜索看不到的依赖](https://github.com/backnotprop/pstack/blob/0bd986baf1396abce4fdfbf9b9fad072c9ef1c5c/skills/blast-radius/SKILL.md#L33-L36)

Claude Code 提示词整理把「确认不再使用」作为删除旧导出的前提。同一仓库收录的 2.1.337 版命令帮助仍把 `--pool-secret-file` 列为已弃用的别名。审查该版本时，帮助文本就是旧参数仍在支持范围内的依据。[兼容层提示词](https://github.com/Piebald-AI/claude-code-system-prompts/blob/4d6fb3d5cf75a108799b25c8d33dff1d578afdb7/system-prompts/system-prompt-doing-tasks-no-compatibility-hacks.md#L6) · [该版本的命令帮助](https://github.com/Piebald-AI/claude-code-system-prompts/blob/4d6fb3d5cf75a108799b25c8d33dff1d578afdb7/system-prompts/data-self-hosted-runner-orchestrator-command-help.md#L23-L26)
