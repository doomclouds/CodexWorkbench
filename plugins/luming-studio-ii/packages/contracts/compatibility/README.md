# Studio II 协议兼容基线

`luming-studio-ii-1.0.4.binpb` 是 Protobuf `FileDescriptorSet`。来源为商城仓库的 Studio II 1.0.4 提交 `ae51292fe7cdffc89694788b6ff24d31f1d5d538`。该提交的 `plugins/luming-studio-ii/plugin.json` 声明版本 1.0.4，商城清单包含此插件，并跟踪安装所需的运行资源。基线由该提交的 `packages/contracts/proto/` 与 `buf.yaml` 生成。

`pnpm check:compatibility` 用仓库锁定的 Buf 版本和 `FILE` 规则对比当前协议。门禁覆盖字段、服务和生成客户端所依赖的文件与包结构。比较目标随仓库交付，运行检查只需已安装的工具，浅克隆无需额外取得源码提交。

复核基线时，从仓库根目录把以下路径导出到已存在的临时目录。替换命令里的 `TEMP` 后，使用 Buf 1.75.0 生成描述符并比对 SHA-256。

```sh
git archive --format=tar --output=TEMP/studio-1.0.4.tar ae51292fe7cdffc89694788b6ff24d31f1d5d538 plugins/luming-studio-ii/packages/contracts/buf.yaml plugins/luming-studio-ii/packages/contracts/proto
tar -xf TEMP/studio-1.0.4.tar -C TEMP
pnpm --filter @codexworkbench/luming-studio-ii-contracts exec buf build TEMP/plugins/luming-studio-ii/packages/contracts --as-file-descriptor-set --exclude-source-info -o TEMP/luming-studio-ii-1.0.4.binpb
```

SHA-256 `0c31a2dd84dbb5c66885fd12e787119e99e5253947471fbfc26b60191a8804ff`
