---
name: luming-test-challenge
description: 检验测试是否真的能发现错误。按约定组合输入、缩减可复现反例，或对比两套测试在正常实现、故障与合法改写上的保护差异。
---

# 测试故障对照

已有两套测试和同一批实现时，直接比较保护差异。还没有能暴露错误的输入时，先选一条可独立核对的性质，按[生成输入并缩减反例](references/counterexamples.md)让项目夹具寻找判别样例。只需判断应该测什么时，用[测试质量审查](../luming-test-review/SKILL.md)。命令行只读数据，驱动项目、注入故障和重复执行须在授权范围内进行。

如果需要几个条件同时成立，先列出让每个条件独自改变结果的取值。已有可重复的本地夹具时，优先用 `scripts/counterexamples.mjs` 的 `planCases` 遍历或 `findCounterexample` 搜索。用同一输入分别运行正常、合法改写和故障版本。把最小的已确认反例留在项目测试里，探索工具无需成为产品依赖。

**先在原版上失败怎么办？** 保留首次失败和依据。若用户要求保持现有行为，尚未确认的额外期望放在独立探针中，别让它掩盖原契约下的对照。若证据确认原版确有缺陷，保留失败测试并暂停对应检出率比较。不能删除断言换取全绿。

## 核对证据

1. 从确认的契约选一份正确实现、一份合法改写和至少一种真实或定向构造的错误。先固定每种错误应触发的断言，核对对照确实具有相同的对外语义。
2. 用相同环境和输入分别运行两套测试。按实际运行的实现和测试身份核对源码、产物、选择范围及命中项。仅有源码摘要时，不能证明运行了哪份程序集。对照失败、零命中、异常或超时都要保留。
3. 从完整日志逐条核对断言、失败原因和证据位置。只有目标断言因预期行为失败才算检出。若输入材料不支持该结论，填入实际观察或留空。历史转录注明来源和限制。

## 比较记录

用 Node.js 24 从本技能目录运行 `node scripts/compare.mjs matrix.json`。结果写到标准输出，输入是 UTF-8 JSON。下面是完整的演示输入，示例标识与日志位置仅供说明。预期两项对照都通过，候选测试新检出一次误写。

~~~json
{
  "source": "隔离测试，发布后读回",
  "suites": {
    "baseline": {"id":"old-tests","executed":1},
    "candidate": {"id":"new-tests","executed":2}
  },
  "cases": [{
    "id":"normal",
    "kind":"correct",
    "targets":["readback"],
    "baseline":{"subject":"normal","suite":"old-tests","complete":true,"executed":1,"skipped":0,"exit":0,"evidence":"base-normal.log","failures":[]},
    "candidate":{"subject":"normal","suite":"new-tests","complete":true,"executed":2,"skipped":0,"exit":0,"evidence":"new-normal.log","failures":[]}
  },{
    "id":"refactor",
    "kind":"legal",
    "targets":["readback"],
    "baseline":{"subject":"refactor","suite":"old-tests","complete":true,"executed":1,"skipped":0,"exit":0,"evidence":"base-refactor.log","failures":[]},
    "candidate":{"subject":"refactor","suite":"new-tests","complete":true,"executed":2,"skipped":0,"exit":0,"evidence":"new-refactor.log","failures":[]}
  },{
    "id":"wrong-write",
    "kind":"fault",
    "targets":["readback"],
    "baseline":{"subject":"wrong-write","suite":"old-tests","complete":true,"executed":1,"skipped":0,"exit":0,"evidence":"old.log","failures":[]},
    "candidate":{"subject":"wrong-write","suite":"new-tests","complete":true,"executed":2,"skipped":0,"exit":1,"evidence":"new.log","failures":[{"kind":"assertion","assertion":"readback","evidence":"new.log:12"}]}
  }]
}
~~~

`suites` 使用不同的标识固定两套测试及各自预定命中数。`executed` 统计用例，`failures` 逐条列出失败的断言，同一用例可以有多个失败。每个实现有唯一标识、类别和本轮适用的断言标识。运行记录填实际身份、命中数、跳过数、退出码与全部失败。仅在完整执行且已核实身份、命中和日志时填 `complete: true`。工具核对记录间的一致性，日志位置由主审复查。工具不调用记录里的命令。

## 交付判断

逐项列出新增保护（added）、丢失保护（lost）、保留（retained）、仍漏检（uncovered）和合法误拦（false-positive）。对照未通过时暂停故障比较，指出哪一套需要复查。无法判定（unknown）时列出原因。明确丢失保护或误拦时退出 1，即使另有未判定项。输入错误或仅有证据缺口而没有已确认的退化时退出 2。退出 0 表示比较已完成，仍需查看漏检项。

只对所选故障和对照下结论。若准备删除检查，核对剩余断言能否保护同一输入、时点及副作用。没有接替证据时保留。
