# Studio II Rust MCP 团队规则

## 编译门禁

Rust 语言本身能表达的限制由编译器检查。格式用 rustfmt，类型相关的代码检查用 Clippy，注释、复杂度、模块与协议边界用项目检查器。普通 Cargo 构建通过构建脚本执行这些检查，检查失败时以命令失败为准。运行时契约通过工具调用夹具验证。[Cargo 构建脚本](https://doc.rust-lang.org/cargo/reference/build-scripts.html) · [Clippy 用法](https://doc.rust-lang.org/clippy/usage.html)

强制规则覆盖 Studio II Rust MCP 工程内的团队手写 Rust 源码，包括测试、示例、构建脚本和检查器。共享的 Protobuf 模式以仓库现有 `.proto` 为准。构建脚本用 protox 和 Prost 在 `OUT_DIR` 生成消息，只有协议模块可以包含该生成文件。编译约束与当前入口范围绑定，现有产品功能的完整测试仍走其正式发布路径。

格式、注释和源码级边界规则从源码树发现待检查文件，未加入模块图的 `.rs` 也纳入扫描。架构规则按文件角色判断可用能力。rustc 和 Clippy 的命名和类型规则检查当前 target 与 `cfg` 编译到的代码。正式 MCP crate 和独立检查器都以 `--all-targets` 运行 Clippy。把孤立源码纳入 `mod` 或 Cargo target 后，编译器才能对它做类型检查。Windows 专属 `cfg` 依赖 Windows 检查任务。

| 强制规则 | 机制与范围 | 通过样例 | 失败样例 |
| --- | --- | --- | --- |
| 统一格式 | rustfmt 检查手写源码。 | 使用 rustfmt 的换行、空格和缩进。 | 在已格式化的函数中加入多余空格，使函数语法仍有效。 |
| 标识符与使用规则 | Rust 编译器检查当前模块图的命名、未使用绑定、弃用调用和不可达代码，选定告警按错误处理。 | 类型 `BoardSummary`、函数 `list_boards`、常量 `MAX_PAGE_SIZE`。 | 函数使用 `listBoards`。 |
| 拒绝注释 | `rust/no-source-comments` 识别 Rust 注释 token 和文档属性。 | `"https://example.test"`，及包含 `/* value */` 的原始字符串。 | 测试加入 `// TODO`，或写入 `///`、`//!`、块注释、`#[doc = "text"]`。 |
| 强制规则不得在源码关闭 | `rust/no-lint-exceptions` 拒绝在手写代码中通过属性降低规则级别。 | 在实施层修正诊断。 | `#[allow(clippy::unwrap_used)]`、`#[expect(unused_must_use)]`，或在 `cfg_attr` 中声明此类属性。 |
| Rust 源码来源 | `rust/source-boundary` 约束替换模块路径及通过宏引入源码。 | 使用 Rust 默认的模块路径，协议模块包含由构建脚本生成的消息。 | 用 `#[path = "../untracked.rs"]` 更换模块来源，或以宏引入手写 Rust 源码。 |
| 单个条件最多两个逻辑运算符 | 在控制流条件及 match guard 上统计 `&&` 和 `\|\|`。 | `if ready && allowed && opened { … }`。 | 同一条件再加 `&& active`。 |
| 控制流嵌套最多三层 | 项目检查器检查函数中的分支和循环嵌套。 | 一个循环内一个条件，条件中一个 `match`。 | 在最里面再嵌一个循环。 |
| 嵌套闭包上限 | 生产代码三层，测试五层。 | 生产代码嵌套三个闭包，测试嵌套五个闭包。 | 相同作用域再嵌一个闭包。 |
| 改良圈复杂度上限 20 | 函数从 1 起计。平坦的 `match` 只算一次分支，各 guard、逻辑运算和 `?` 单独计数。 | 一个 `match` 带若干个无 guard 的分支，或合计 20 的函数。 | 合计 21，例如再添一个分支条件或 `?`。 |
| 组合类型深度上限 3 | 项目检查器检查泛型、引用、元组等语法上的组合深度。 | `Option<Vec<Box<Board>>>`。 | `Option<Vec<Box<Option<Board>>>>`。 |
| 错误和异步结果必须处理 | rustc 的 `unused_must_use` 和选定的 Clippy 规则覆盖未处理的 `Result` 或 future。受保护的目录读取失败按服务契约返回。 | `service.list()?` 传播读取失败，合法缺省字段从 `Option` 取默认值。 | 扔掉请求结果或等待对象，或把受保护目录查询的失败返回成成功空列表。 |
| 请求路径避免 panic 和占位 | Clippy 与项目检查覆盖 `unwrap`、`expect`、`panic!`、`todo!`、`unimplemented!`。测试断言按其测试范围处理。 | 传播错误或匹配预期错误分支。 | handler 对尚未实现的请求执行 `todo!()`。 |
| Rust 安全边界 | 编译器检查 `unsafe`，项目规则阻止用属性降低级别。 | 使用现有安全接口。 | 在自有 Rust 源码引入 `unsafe` 块。 |
| 模块依赖和能力归属 | 入口使用服务公开接口。项目检查器和可见性限制文件、网络、进程、服务记录、数据库与协议流输出。stdout 由 stdio 协议传输层持有。 | handler 调用服务端口，传输层负责写回复。 | handler 打开 SQLite、读取 `service.json` 或写 stdout，也包括别名、完整路径和转导。 |
| Protobuf 来源 | `rust/protobuf-source` 保留已有 `.proto` 作为消息定义来源。 | 使用构建生成的消息类型。 | 手写本应由发布模式生成的消息。 |
| MCP 工具注册完整性 | `rust/mcp-registry` 在产品 Cargo 构建时核对 `MCP_HANDLERS` 与 `contracts/mcp.json` 的发布工具名称及函数绑定。 | 每个发布名称各注册一次，并绑定应用模块中已有的公开处理函数。多个名称可以共享函数。 | 清单有工具缺少绑定、出现重复或未发布名称，或绑定没有对应的应用函数。 |

### 复杂度样例

`if`、循环和 `match` 构成控制流层级，guard 的条件表达式单独检查可读性。闭包使用自己的嵌套计数。平坦的 `match` 可穷举协议枚举，给分支加 guard 会增加圈复杂度。错误传播的 `?` 按潜在提前返回计一次。组合类型按源码中的结构深度检查，例如 `Option<Vec<Box<T>>>` 到达三层。若引入多个同义别名，审查时核对它们是否让 API 更清晰。

### 规则维护位置

| 规则或诊断名 | 执行位置 | 验证样例 |
| --- | --- | --- |
| rustfmt、rustc 和 Clippy | [构建脚本](../build.rs) · [MCP lint 等级](../Cargo.toml) | [普通构建反例](../scripts/test-native-gate.mjs) |
| `rust/no-source-comments` | [Rust 词法检查](src/style.rs) · [文档属性](src/style/attributes.rs) | [注释反例](tests/fixtures/comments.txt) · [字符串正例](tests/fixtures/literals.txt) |
| `rust/no-lint-exceptions` | [属性与宏检查](src/style/attributes.rs) | [直接属性、条件属性和宏反例](tests/fixtures/suppression.txt) |
| `rust/source-boundary` | [源码发现](src/discovery.rs) · [属性与包含宏](src/style/attributes.rs) · [Cargo 模块来源](src/manifest.rs) | [生成文件正例](tests/fixtures/generated-include.txt) · [路径绕行反例](tests/fixtures/source-escape.txt) |
| `rust/readable-condition` | [条件运算符](src/style/flow/conditions.rs) | [阈值正反例](tests/fixtures/condition.txt) |
| `rust/max-depth`、`rust/complexity` | [控制流统计](src/style/flow.rs) | [嵌套反例](tests/fixtures/depth.txt) · [复杂度反例](tests/fixtures/complexity.txt) · [边界正例](tests/fixtures/flow-pass.txt) |
| `rust/max-nested-callbacks` | [闭包范围和深度](src/style/flow.rs) | [业务源码](tests/fixtures/callbacks.txt) · [测试源码](tests/fixtures/test-callbacks.txt) |
| `rust/type-complexity` | [组合类型统计](src/style/types.rs) | [组合类型样例](tests/fixtures/types.txt) |
| `rust/layer-dependency`、`rust/io-boundary`、`rust/stdio-boundary` | [模块归属](src/arch.rs) · [依赖和能力路径](src/arch/paths.rs) | [直接调用、完整路径、别名和转导](../scripts/test-boundaries.mjs) |
| `rust/error-propagation`、`rust/async-boundary` | [错误路径](src/arch/errors.rs) · [运行时能力](src/arch/paths.rs) | [目录错误传播、合法默认值和返回值丢弃](../scripts/test-boundaries.mjs) |
| `rust/protobuf-source` | [协议来源](src/arch/paths.rs) · [模式生成](../schema.rs) | [架构正反例](tests/architecture.rs) |
| `rust/mcp-registry` | [注册检查](src/mcp_registry.rs) · [产品登记](../src/registry.rs) · [发布契约](../contracts/mcp.json) | [隔离正反例](tests/mcp_registry.rs) · [普通构建门禁](../scripts/test-native-gate.mjs) |

[代码风格测试驱动](tests/style.rs)以独立临时源树执行正反例。编译门禁回归使用同一个原生 Cargo 入口，避免用独立检查成功替代构建证据。

## JS → Rust 对照

下表逐组列出服务端现行 ESLint、共用规则、Oxlint、格式化、依赖图和 SQLite 写入归属。状态描述在 Rust MCP 第一阶段如何处理这些约定。[共用 JS 规则](../../../../../tooling/studio-lint/script-rules.mjs) · [服务端 ESLint](../../server/eslint.config.mjs) · [服务端 Oxlint](../../server/.oxlintrc.json) · [服务端 lint 契约测试](../../server/tests/contracts/server-lint.test.mjs)

| JS／TS 基线 | 对应方式 | Rust MCP 第一阶段 |
| --- | --- | --- |
| `one-var`、`prefer-const`、`no-var`、`curly` | Rust 语言语法 | 声明原语和控制流由语言规定。绑定默认不可变，允许在同一模式解构相关字段。 |
| `no-else-return`、`no-lonely-if`、`no-unneeded-ternary` | Clippy 与 Rust 表达式风格 | 用惯用的 guard、合并条件、布尔表达式和表达式返回。保留有实际意义的 `if` 表达式。 |
| `no-nested-ternary`、`max-depth`、`complexity` | 按 Rust 语义改写 | Rust 的 `if` 表达式、`match`、循环、guard 和传播错误纳入可读性与复杂度。 |
| `no-dupe-else-if`、`no-constant-binary-expression` | Clippy 与 rustc | 检查相同和无效条件、逻辑上的恒定结果。 |
| `no-fallthrough`、`no-unreachable` | Rust 语言与编译器 | `match` 无 fallthrough，编译期间校验不可达代码与分支。 |
| `no-unsafe-finally`、`no-empty`、`no-useless-catch`、`preserve-caught-error`、`no-restricted-syntax` 的错误处理选择器 | 按 Rust 语义改写并跑行为契约 | 用 `Result`、`?` 和清楚的错误分支维持既有错误信息。只对有既有失败契约的调用检查吞错，并用请求失败测试确认返回结果。 |
| `arrow-body-style`、`prefer-arrow-callback`、`no-loop-func` | Rust 语言和 Clippy | 闭包、捕获、移动与借用遵从 Rust 的类型规则。Clippy 处理它能够确认的冗余闭包和返回。 |
| `max-nested-callbacks` | 按 Rust 语义改写 | 检查嵌套闭包。保留 JS 服务端生产 3 层、测试 5 层的约定。 |
| `no-async-promise-executor`、`no-promise-executor-return` | JS 专用语法约束 | Promise executor 语法留在 JS，Rust 对 future 的约束见异步结果。 |
| `studio/role-naming` | Rust 命名规则 | 由编译器检查类型、函数、常量的命名。React 组件、Hook、事件属性和处理函数命名继续由 JSX 规则检查。 |
| `studio/no-source-comments` | 直接迁移 | Rust 词法检查加文档属性检查。测试源码和构建工具适用同一规则。 |
| `studio/readable-condition` | 按 Rust 语义改写 | 保留单个条件最多两个逻辑运算符，并覆盖 match guard。 |
| `studio/type-complexity` | 按 Rust 语义改写 | 保留组合类型深度 3，计入 Rust 的组合类型语法。 |
| `@stylistic/padding-line-between-statements` 与 Oxfmt | Rust 格式化 | 以 rustfmt 的排版为门禁。JS 的 import、类型、函数和空行规则继续由原配置检查。 |
| Oxlint `eslint/no-unused-vars`、`typescript/no-deprecated` | Rust 编译器 | 把未使用和已弃用项的诊断作为构建错误。 |
| Oxlint `typescript/no-explicit-any` | Rust 类型 API | 保持类型边界。已知协议使用生成类型，必要的动态 JSON 留在协议接入层。 |
| Oxlint `typescript/no-floating-promises`、`typescript/no-misused-promises`、`typescript/return-await` | Rust 类型和 Clippy，加行为契约 | 检查丢弃的 future／结果。等待顺序、错误映射和连接恢复用真实行为验证。 |
| Oxlint `typescript/switch-exhaustiveness-check` | Rust 编译器 | 使用穷举的 `match` 处理协议状态。 |
| `no-eval`、`no-implied-eval`、`no-new-func` | JS 专用语法约束 | Rust 入口通过公开、静态声明的 API 装配能力。 |
| `require`、`TSImportEqualsDeclaration`、`import.meta.glob`、`getBuiltinModule`、非字面量／非法模块引用 | JS 专用语法及 Rust 对应规则 | Rust 使用明确的模块声明和依赖关系。检查未声明的路径来源、移动、别名和转导。 |
| `server/contract-boundary` 的声明层、导入方向、公开入口、私有 payload、类型导入、动态加载与重导出 | 按 Rust 模块语义迁移 | 私有可见性和解析后的引用用于守住入口、服务端口和平台适配器。Node 私有 payload、SVG／HTML 渲染器及产品端适配器维持自己现有边界。 |
| `server/contract-boundary` 的基础库、运行时能力、专属依赖和私有 SDK | 按能力归属迁移 | Rust handler 仅使用批准的服务侧能力。文件读取、进程、网络、数据库、协议 stdout 和生成消息归属由项目检查。跨模块循环依赖需要 Cargo 和项目边界共同检查。 |
| `no-restricted-globals`、`no-restricted-properties` 的全局时钟、随机、网络、进程、DOM 和计时器 | 按端口迁移 | 系统获取值和 I/O 归对应所有者。服务端业务层经公开能力调用。浏览器对象规则继续归 JS。 |
| `check-luming-studio-ii-dependencies` 的依赖环和工作区导出 | 检查 crate 与模块边界 | Cargo 拒绝 crate 依赖环，项目检查器验证 Rust 入口允许的模块依赖。现有跨 Web、Node、共享包的依赖图仍由 JS 检查。 |
| `server/sqlite-write-owner` | 本阶段阻断全部 Rust MCP 数据库访问 | 现有 JS 继续检查实际写表归属、动态写入目标和写入 SQL 形式。专属角色包括白板、目录、HTML 页面、文件夹生命周期及相关表。 |
| `runtimeMockSyntax` 和集成测试隔离约束 | 行为验证 | 用真实命令入口、真实注册与测试输入校验协议。本阶段最小夹具复用调用路径，业务数据及 SQLite 行为沿用现有 JS 集成测试。 |
| `noInlineConfig` | 直接迁移规则意图 | 拒绝手写源码中的 lint 降级属性和条件包裹形式。 |
| 服务端测试正反例及真实 `check/build` | 直接迁移验证方式 | 每条强制规则配通过／失败样例。以普通 Cargo 命令的退出状态和诊断位置核对实际入口。 |

## 工具行为核对

产品 Cargo 根目录在构建时检查发布工具清单。注册项必须以字面量名称绑定应用模块的已有函数，诊断指明 Rust 源码位置和对应的 JSON 指针。Rust 编译器检查函数签名。工具行为仍走发布包的 MCP 入口验收，包括工具列表、资源、实际调用、权限和后台交接。[协议源码](../../../packages/contracts/proto/luming/studio/v1) · [运行时契约](../tests/registry_contract.rs) · [当前服务端集成测试](../../server/tests/integration)

## 参考项目和采用方式

- Deno 的仓库检查脚本分别运行 JS lint、Clippy 和项目检查，另有专门校验禁用方法规则的检查。本工程复用各语言工具，并且测试规则本身能够拦住违规。[Deno 检查脚本](https://github.com/denoland/deno/blob/main/tools/lint.js)
- Ruff 在工作区集中配置编译器和 Clippy 规则，单独配置 stdout 等限制，贡献指南列出全工作区和多 target 的检查。本工程集中管理 lint 等级，并覆盖测试、示例及检查工具。[Ruff 工作区配置](https://github.com/astral-sh/ruff/blob/main/Cargo.toml) · [Ruff 贡献指南](https://docs.astral.sh/ruff/contributing/)
- rust-analyzer 把 crate 独立性等架构约束写成具体约定，并用测试程序检查。本工程对入口依赖、能力归属和注册一致性配套可运行的反例。[rust-analyzer 架构约定](https://rust-analyzer.github.io/book/contributing/architecture.html)
