---
name: luming-test-challenge
description: 测试通过却怀疑漏检、问题只在特定输入下出现，或要在有限次数内检查条件组合时，用本地夹具搜索并缩减反例。也可对照两套测试的保护得失。核对单个已知样例或只讨论测试设计时跳过。
---

# 查找反例与测试故障对照

遇到「已经解耦」「可安全重试」「全面提速」等重要主张，先找一个能让两种解释产生不同预期的输入或观察时点。按需参考[跨场景反例](references/falsification.md)。只有契约和入口都支持这个反例，才据此改变工程结论。

先看手上缺什么。只需决定测什么，用[测试质量审查](../luming-test-review/SKILL.md)。有明确的复现输入，直接跑它和相邻对照。已有两套测试在同一批实现上的记录，直接[比较记录](references/comparison.md)。只读审查沿用已有证据，技能被选中不代表获准改代码、注入故障或访问服务。

## 还不知道哪组输入会失败

有多个相互影响的条件、独立判据和可重复的本地入口时，在挑选长期回归用例前，先用随附的 [反例生成器](scripts/counterexamples.mjs) 查一条容易漏掉的性质。例如，两条记录在前几个排序字段上都相同，改变最后一个字段及到达顺序，最终顺序还对吗？

1. 固定判据和一对已知好坏样例。可以用契约算出预期，也可以对照已核实的旧实现。现有测试已经能穷举或缩减同一输入域时复用它。
2. 有总次数上限，直接用 `findWithinBudget({ factors }, probe, maxCalls)`，它为复验留一次调用。只找一处失败，用 `findCounterexample`。要统计所有差异，用 `planCases` 的 `cases` 逐项送进项目入口。只有命令行时可[生成输入计划](references/counterexamples.md)，计划本身不能证明实际行为。
3. 让探针每次重建独立状态。两个搜索函数都已重放最终输入，核对 `trials` 中的 `replay` 和失败原因即可。自己执行计划时为复验留出额度。记录输入、预期、实际、执行范围及未测部分。只将有区分力的样例和相邻对照留在长期测试中，搜索脚本与日志单独保存，产品和回归测试无需依赖技能目录。

### 接入现有夹具

用 Node.js 24 在项目的临时 `.mjs` 中导入模块。下面假设脚本与 `skills` 目录同级，实际按脚本位置调整路径。`readPage` 每次从独立数据开始，`expectedIds` 按契约给出预期。把这两个函数换成项目夹具。

~~~js
import { isDeepStrictEqual } from 'node:util';
import { findCounterexample } from './skills/luming-test-challenge/scripts/counterexamples.mjs';

const factors = { size: [1, 2], page: [1, 2], reversed: [false, true] };
const result = await findCounterexample({ factors }, async input => {
  const actual = await readPage(input);
  return isDeepStrictEqual(actual, expectedIds(input)) ? null : 'wrong-ids';
});
console.log(JSON.stringify(result));
~~~

不同失败原因用不同标识。夹具异常让它抛出，不能算检出。`found` 表示缩减后的输入复现了目标故障。`unstable` 要查重放差异，`incomplete` 仍有未测输入，`no-failure` 仅限给定域。按需查看[合法组合、预算和局部最小的含义](references/counterexamples.md)。

**先在原版上失败怎么办？** 保留首次失败和依据。若用户要求保持现有行为，尚未确认的额外期望放在独立探针中，别让它掩盖原契约下的对照。若证据确认原版确有缺陷，保留失败测试并暂停对应检出率比较。不能删除断言换取全绿。

## 比较两套测试时核对证据

1. 从确认的契约选一份正确实现、一份合法改写和至少一种真实或定向构造的错误。先固定每种错误应触发的断言，核对对照确实具有相同的对外语义。
2. 用相同环境和输入分别运行两套测试。按实际运行的实现和测试身份核对源码、产物、选择范围及命中项。仅有源码摘要时，不能证明运行了哪份程序集。对照失败、零命中、异常或超时都要保留。
3. 从完整日志逐条核对断言、失败原因和证据位置。只有目标断言因预期行为失败才算检出。若输入材料不支持该结论，填入实际观察或留空。历史转录注明来源和限制。

比较两套测试时，用 [compare.mjs 的输入示例和判定规则](references/comparison.md) 核对漏检、丢失保护与误拦。
