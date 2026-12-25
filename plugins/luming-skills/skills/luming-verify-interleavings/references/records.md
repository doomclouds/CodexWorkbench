# 运行记录格式与样例

下面是演示输入。产品与测试摘要用重复数字占位，不是实跑凭证。

## 生成计划

例如，收到数据后才能公开下一阶段，但开始应答可能早到或迟到。将同样的事件名映射到夹具中实际可控制的调用。一个顺序可通过 before 固定，去掉约束即可探索其他排列。

~~~json
{
  "scenario": "start",
  "groups": [{"events":["notice","reply"],"before":[["notice","reply"]]}],
  "observe": [{"event":"reply","field":"phase"}],
  "limit": 128
}
~~~

事件名在组内唯一，不能含大于号。重复请求可用 send1 与 send2 表示。每组 1 至 24 个事件，按输入顺序深度优先排列并去重。每组至少包含一个声明了观察点的事件。上限默认 4096 条，按可承受成本调小。出现环或无效输入退出 2。达到上限且仍有其他路径时会返回部分计划、complete 为 false，退出 2。请保存原始输出为 plan.json，不要手动删改其中的路径。

## 项目输出的单次运行记录

~~~json
{
  "scenario": "start",
  "runId": "baseline-one",
  "subject": "build-1",
  "fixture": "start-fixture-v1",
  "artifact": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "loaded": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "testArtifact": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  "testLoaded": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  "cases": [{
    "id":"notice>reply",
    "processed":["notice","reply"],
    "observations":[{"at":2,"field":"phase","value":"Paused"}],
    "stop":"complete"
  }]
}
~~~

- runId 标识一次独立运行。subject 标明源码和版本，fixture 固定输入、测试来源及观察方法。两边 fixture 相同，runId 不同。artifact 和 testArtifact 为本次构建的产品及测试文件 SHA256，loaded 和 testLoaded 为实际加载文件的摘要。工具只核对记录之间的一致性，不能证明采集器诚实，也不能识别把同一份旧产物填到两栏。用干净构建或可追溯的构建记录把源码与产物对应，再核对命中的完整测试名与参数。
- cases 的 id 使用计划里的原值。processed 逐项写已经完成的事件。stop 为 complete 时必须执行完毕；合法提前终止用 terminal；阻塞用 blocked。后两者必须写 reason。提前终止仍需核对原因是否符合业务。每条计划都要有去向。
- observations 按发生顺序排列。at 从 1 开始，同一步的 field 不可重复。多个通知按顺序存入一个数组。value 是 JSON 值，比较时不做隐式转换。只记录可比字段，不放未对齐的运行标识或时间戳。对 processed 中的每个事件，必须记录 observe 为它声明的字段。额外字段只在双方都有时比较，单侧缺失列入 gaps。

例如「请求 → 应答 → 刷新」在应答被拒时合法结束。若必查应答状态和刷新结果，双方都记录了拒绝且都没有刷新，刷新留在 remaining。只要执行了刷新却没有结果，就缺一项证据。若唯一必查事件是刷新，两边都没走到这一步，就没有检验到目标。要验证拒绝分支，应声明并实测应答状态。两边都写 terminal 也不能代替业务核对。

## 读结果

coverage 标明各路径的实际前缀与未执行后缀。differences 列出可比观察的差异，first 是该路径上最早的不同步骤，prefix 是建议复查的前缀，不代表单独复验过。gaps 记录缺口。即使出现缺口，也要保留其他已核实的差异。

退出 0 仅表示已声明的可比观察相同且没有工具发现的缺口。退出 1 表示存在差异且无缺口。退出 2 表示有缺口、身份不符或输入错误。查看实际输出和错误信息。比较器不判断业务是否应接受某一个版本，也不会加载或执行输入中的命令。
