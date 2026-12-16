# 按项目、标签或名称查找

1. 已有 Studio 项目 ID 就直接用，跳到第 3 步。「当前项目」需要宿主当前聊天对应的项目身份，可用宿主提供的 `list_threads` 和 `list_projects` 按 ID 匹配。路径、最近一条聊天或同名项目不足以确定。无法辨认时请用户选择。
2. 用 `project_catalog({action:"resolve", hostRef})` 解析已确认的宿主 `{hostId, projectId, label}`，可附 `path`。后续用返回的 **`project.projectId`**。`unbound` 表示尚未绑定，不转查全库。即使 `hostMetadataChanged:true`，只读时也不调 `project_sync`。
3. 按标签找时用 `tag_manage({action:"list", projectId})` 从本项目的 `tags[]` 按名称取 `tagId`。同时满足两个标签时用下面的写法。任一匹配用 `"any"`。按标题找时加 `query`，无标签用 `tagFilter:{untaggedOnly:true}`。

```js
artifact_list({
  projectId, kinds:["whiteboard","html-page","document","workbook"],
  tagFilter:{ids:[firstId, secondId], match:"all"}
})
```

项目查询包含子目录。全库查四类时去掉项目和项目标签条件，仍显式传四种 `kinds`。沿用原条件，把 `nextCursor` 传给 `cursor` 读完 `artifacts[]`。按 `id` 核对件数，列明名称、类型、项目和目录，同名项分开。空结果不扩大范围。

浏览项目目录用 `folder_list({projectId})`，下钻传 `folderId`，续页传 `offset:nextOffset`，都保留原项目 ID。未归属目录要看四类作品，开启 `includeHtmlPages`、`includeDocuments` 和 `includeWorkbooks`。管理操作见[项目与文件夹](project-library.md)。
