# 检查依赖路径

用项目已有的扫描结果验证一条约定。例如，页面访问存储必须经过公开 API。即使页面已经使用公开 API，只要另有一条经助手模块绕过它的路径，检查就应失败。

## 准备图和规则

先核对扫描范围、模块解析和类型引用分类。将扫描到的全部节点写入 `nodes`，包括没有依赖的节点。只有确认目标范围内的节点和相关边均已覆盖时，才把 `complete` 设为 `true`。遇到未扫描文件或未解析的相关引用时，保留已知边并设为 `false`。

节点标识使用唯一的非空字符串，按原值精确匹配，区分大小写，首尾不能有空白。同名文件可用完整项目相对路径区分。每条边从引用方指向被引用方，两个端点都要在 `nodes` 中声明。用布尔值 `typeOnly` 标记纯类型引用。可选的 `line` 是引用位置，从 1 开始。

将下面的合法示例保存为 `graph.json`。

```json
{
  "complete": true,
  "nodes": ["page", "api", "store", "helper"],
  "edges": [
    { "from": "page", "to": "api", "typeOnly": false, "line": 7 },
    { "from": "api", "to": "store", "typeOnly": false, "line": 13 }
  ]
}
```

将规则保存为 `rule.json`。

```json
{ "from": "page", "to": "store", "includeTypes": false, "via": "api" }
```

- 指定 `via` 时，所有可达路径都须经过这个独立中介。省略 `via` 时，禁止任何直接或间接路径。
- `includeTypes` 为 `false` 时逐边排除纯类型引用。设为 `true` 时也检查纯类型和混合路径。
- 起点和终点相同时，只检查至少含一条边的回路，包括自环。

## 运行对照

在技能目录用 Node.js 24 运行。脚本只读取这两个 JSON 文件。

```sh
node scripts/boundary.mjs graph.json rule.json
```

也可从 [boundary.mjs](../scripts/boundary.mjs) 导入 `checkBoundary(graph, rule)`。函数返回与命令标准输出相同的结果对象。用 `status` 和 `reason` 判断结果，按顺序查看 `path` 中的原始边。

| 退出码 | 判定 | 可观察结果 |
| --- | --- | --- |
| 0 | `pass` | 完整图中禁止的路径不存在（`no-path`），或存在路径且全部经过中介（`via-required`）。后者给出一条最短合法路径。 |
| 1 | `violation` | 找到禁止的路径（`forbidden-path`）或旁路（`bypass`）。即使扫描有缺口，仍给出已知边中按边数最短的违规路径。 |
| 2 | `unknown` | 扫描不完整（`incomplete`）、缺少规则节点（`missing-endpoint`）、要求中介但没有路径可核实（`no-path-to-verify`），或输入无效（`invalid-input`）。输入错误可查 `detail`。 |

先运行原例，确认退出码为 0，路径依次指向第 7、13 行。再把以下两条边追加到 `edges`，保留原有路径。

```json
[
  { "from": "page", "to": "helper", "typeOnly": false, "line": 4 },
  { "from": "helper", "to": "store", "typeOnly": false, "line": 8 }
]
```

再次运行应退出 1，报告 `bypass`，路径依次指向第 4、8 行。把 `complete` 改为 `false` 后仍应报告这条旁路。此时移除新增两条边，应退出 2，报告 `incomplete`。

检查只覆盖输入图表示的依赖。涉及动态注册、反射或运行时选择时，从实际入口验证调用对象和副作用。要确认日常构建能阻断违规，还需用同一对照核实项目的实际构建入口。
