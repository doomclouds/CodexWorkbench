# 比较两套测试的运行记录

用 Node.js 24 从 `luming-test-challenge` 技能目录运行 `node scripts/compare.mjs matrix.json`。结果写到标准输出，输入是 UTF-8 JSON。下面是完整的演示输入，示例标识与日志位置仅供说明。预期两项对照都通过，候选测试新检出一次误写。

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
