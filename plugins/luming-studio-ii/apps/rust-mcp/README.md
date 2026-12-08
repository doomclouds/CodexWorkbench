# Studio II Rust MCP 开发与验证

本 crate 实现 Studio II 的 21 个 MCP 工具、面板资源和 stdio 通信。插件通过运行包内的平台启动器选择 Rust 可执行文件。macOS 启动器使用 execve 替换当前进程，Windows 启动器把标准流交给原生子进程。用户安装预构建插件时仍需要 Node.js 以运行共享业务后台。[插件清单](../../mcp.json) · [工具注册](src/registry.rs)

| 位置 | 职责 |
| --- | --- |
| `src/transport/`、`src/bootstrap/` | MCP 握手、资源、JSON-RPC 和宿主连接的生命周期。 |
| `src/application/` | 目录与 HTML、读取、白板管理、反馈、分享、导出、建议、Agent 活动和面板请求。 |
| `src/infrastructure/` | 后台冷启动、复用、身份核对、版本交接、文件和分块 I/O。 |
| `src/protocol/`、`schema.rs` | 从 Studio 的 Protobuf 模式按需加载调用所需描述符，保留原有二进制契约。 |
| `contracts/mcp.json` | 对外公布的工具、参数模式和面板元数据；启动时核对每个名称均有 Rust 处理函数。 |
| `lint/` | 普通 Cargo 构建执行的团队检查与正反例。[规则索引](lint/README.md) |
| `tests/` | Rust 行为测试、旧 Node 与 Rust 工具对照、实际运行包的内存测量。 |

## 环境和命令

进入本目录时，rustup 根据 `rust-toolchain.toml` 选择固定的 Rust、rustfmt 和 Clippy。Windows 使用 Rust 工具链默认的链接器，macOS 使用 Xcode Command Line Tools。运行仓库检查或测试脚本还需 Node.js 24 和 pnpm 11.28.5。[rustup 工具链覆盖规则](https://rust-lang.github.io/rustup/overrides.html#the-rust-toolchain-file)

从仓库根目录进入 Rust 工程。规则表中标注「强制」的 lint 失败时，以下两个普通构建命令均返回非零。仓库自动检查加入 `--locked` 约束依赖解析。[强制 lint](lint/README.md#编译门禁)

```sh
cd plugins/luming-studio-ii/apps/rust-mcp
cargo build
cargo build --release
```

本地实验可用 `--target-dir` 或 `CARGO_TARGET_DIR` 指定本次新建的临时目录。复验结束后可删除该目录。

可从仓库根目录单独运行 Rust lint 或契约测试。服务端 `check:rust` 调用 `lint:rust`，后者执行一次 Rust 发布配置构建。仓库 `pnpm check`、`pnpm build` 和插件 `build:runtime` 都走这条入口。[服务端命令](../server/package.json) · [插件命令](../../package.json) · [仓库命令](../../../../package.json)

```sh
pnpm --filter @codexworkbench/luming-studio-ii-server lint:rust
pnpm --filter @codexworkbench/luming-studio-ii-server test:rust
```

`test:rust` 会执行 Rust 契约夹具、检查器测试和普通 Cargo 构建的反例测试。反例在临时副本中运行，开发目录里的源码不会被反例改写。双平台检查使用仓库现有的标签工作流。每次变更的实跑结果由交付报告记录。[标签工作流](../../../../.github/workflows/repository-checks.yml)

Cargo 在输入相同时复用成功构建。纯 `Fresh` 时跳过 `build.rs`，源码和纳入跟踪的配置变化后重新执行。编译器与 Clippy 的命名和类型检查依赖当前 target 的模块图与 `cfg`。Windows 专属分支由 Windows 任务检查。[检查范围](lint/README.md#编译门禁)

## 运行包功能验收

从仓库根目录执行以下命令。它在临时目录构建旧 Node 入口作对照，对已打包的宿主平台 Rust 入口真实调用全部工具，并覆盖目录、HTML、白板读取、归档、反馈和分享。测试结束后清理隔离数据。

```sh
node tooling/build-luming-studio-ii.mjs --verify-tools
```

## 核对编译门禁

第一个发布构建应成功。随后仅在隔离副本的测试文件中添加 `// TODO` 并重跑 `cargo build --release`。预期命令失败，诊断包含 `rust/no-source-comments`、文件位置和修正方式。把该行换成包含 `https://` 的合法 Rust 字符串后，同一命令应恢复成功。自动测试覆盖这组步骤。[普通 Cargo 构建测试](scripts/test-native-gate.mjs)
