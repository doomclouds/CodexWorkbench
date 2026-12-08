use super::input::trim_js;
use super::{
    Context, Input, ToolError, ToolResult, copy_fields, invalid, reply, rows, select, unavailable,
};
use serde_json::{Value, json};

const LIST_INPUT: &str = "请按文件夹列表要求填写参数。";
const MANAGE_INPUT: &str =
    "请按文件夹操作填写所需参数。移入回收站须明确 recursive，永久删除须传入预览版本和命令 ID。";
const UNAVAILABLE: &str = "本机白板服务暂时不可用，请重新连接。";
const RESPONSE_LIMIT: usize = 4 * 1024 * 1024;

struct Request {
    route: &'static str,
    body: Value,
}

impl Request {
    fn new(route: &'static str, body: Value) -> Self {
        Self { route, body }
    }
}

pub(super) fn call(name: &str, args: &Value, context: &mut Context) -> ToolResult {
    match name {
        "folder_list" => list(args, context),
        "folder_manage" => manage(args, context),
        _ => Err(invalid(MANAGE_INPUT)),
    }
}

fn list(args: &Value, context: &mut Context) -> ToolResult {
    let request = list_request(args)?;
    let result = context.rpc_bounded(request.route, request.body, RESPONSE_LIMIT)?;
    list_result(request.route, &result).map(reply)
}

fn list_request(args: &Value) -> Result<Request, ToolError> {
    let input = Input::new(args, LIST_INPUT)?;
    input.fields(
        &[],
        &[
            "folderId",
            "pageSize",
            "offset",
            "cursor",
            "includeHtmlPages",
            "projectId",
            "trashed",
        ],
    )?;
    let folder = input.optional_folder("folderId")?;
    let project = input.optional_id("projectId")?;
    let size = input.page_size()?;
    let offset = input.offset()?;
    let cursor = input.cursor()?;
    let include_html = input.optional_flag("includeHtmlPages")?;

    if input.optional_flag("trashed")?.unwrap_or(false) {
        if folder.is_some() || include_html.is_some() {
            return Err(invalid(
                "文件夹回收批次按项目列出，请省略 folderId 和 includeHtmlPages。",
            ));
        }
        if cursor.is_some() && offset.is_some() {
            return Err(invalid("游标 cursor 和偏移 offset 只能使用其中一个。"));
        }
        return Ok(Request::new(
            "BoardCatalogService/ListDeletedFolders",
            json!({ "projectId": project, "pageSize": size, "offset": offset, "cursor": cursor }),
        ));
    }
    if cursor.is_some() {
        return Err(invalid(
            "cursor 用于读取文件夹回收批次。普通文件夹列表使用 offset。",
        ));
    }

    Ok(Request::new(
        "BoardCatalogService/ListFolder",
        json!({
            "folderId": folder,
            "projectId": project,
            "pageSize": size,
            "offset": offset,
            "includeHtmlPages": include_html.unwrap_or(project.is_some()),
        }),
    ))
}

fn list_result(route: &str, message: &Value) -> ToolResult {
    if route == "BoardCatalogService/ListDeletedFolders" {
        let batches: Vec<_> = rows(message, "batches")
            .iter()
            .map(describe_batch)
            .collect();
        let mut result = json!({ "batches": batches });
        copy_fields(&mut result, message, &["nextOffset", "nextCursor"]);
        return Ok(result);
    }

    let path: Vec<_> = rows(message, "path").iter().map(describe_folder).collect();
    let items = rows(message, "items")
        .iter()
        .map(describe_item)
        .collect::<Result<Vec<_>, _>>()?;
    let mut result = json!({ "path": path, "items": items });
    copy_fields(&mut result, message, &["nextOffset"]);
    Ok(result)
}

fn describe_folder(folder: &Value) -> Value {
    let mut result = json!({ "type": "folder", "id": folder["folderId"], "name": folder["name"] });
    copy_fields(&mut result, folder, &["projectId"]);
    result
}

fn describe_counts(counts: &Value) -> Value {
    json!({
        "folders": counts["folders"].as_u64().unwrap_or(0),
        "boards": counts["boards"].as_u64().unwrap_or(0),
        "htmlPages": counts["htmlPages"].as_u64().unwrap_or(0),
    })
}

fn describe_item(item: &Value) -> ToolResult {
    if let Some(folder) = object(item, "folder") {
        return Ok(describe_folder(folder));
    }
    if let Some(board) = object(item, "board") {
        return Ok(json!({ "type": "whiteboard", "id": board["boardId"], "name": board["title"] }));
    }
    if let Some(page) = object(item, "htmlPage") {
        return Ok(json!({ "type": "html-page", "id": page["pageId"], "name": page["title"] }));
    }
    Err(unavailable(UNAVAILABLE))
}

fn describe_batch(batch: &Value) -> Value {
    let original_path: Vec<_> = rows(batch, "originalPath")
        .iter()
        .map(describe_folder)
        .collect();
    let mut data = json!({
        "batchId": batch["batchId"],
        "recursive": batch["recursive"].as_bool().unwrap_or(false),
        "parentFolderId": batch["parentFolderId"],
        "trashedAtMillis": batch["trashedAtMillis"].as_str().unwrap_or("0"),
        "originalPath": original_path,
    });
    copy_fields(
        &mut data,
        batch,
        &["originalProjectId", "originalProjectName"],
    );
    if let Some(folder) = object(batch, "folder") {
        data["folder"] = describe_folder(folder);
    }
    if let Some(counts) = object(batch, "counts") {
        data["counts"] = describe_counts(counts);
    }
    data
}

fn manage(args: &Value, context: &mut Context) -> ToolResult {
    let input = Input::new(args, MANAGE_INPUT)?;
    let action = input.text("action")?;
    let request = manage_request(action, &input)?;
    let confirmation = select(
        &request.body,
        &["folderId", "batchId", "recursive", "commandId"],
    );
    let result = context.rpc_bounded(request.route, request.body, RESPONSE_LIMIT)?;
    manage_result(action, &confirmation, &result).map(reply)
}

fn manage_request(action: &str, input: &Input<'_>) -> Result<Request, ToolError> {
    match action {
        "create" | "rename" => folder_mutation(action, input),
        "delete_preview" | "delete" => recycle_request(action, input),
        "restore" | "purge_preview" | "purge" => batch_request(action, input),
        _ => Err(invalid(MANAGE_INPUT)),
    }
}

fn folder_mutation(action: &str, input: &Input<'_>) -> Result<Request, ToolError> {
    let folder = input.folder("folderId")?;
    let name = input.title("name")?;
    match action {
        "create" => {
            input.fields(
                &["action", "folderId", "name"],
                &["parentFolderId", "projectId"],
            )?;
            Ok(Request::new(
                "BoardCatalogService/CreateFolder",
                json!({
                    "folderId": folder,
                    "name": name,
                    "parentFolderId": input.optional_folder("parentFolderId")?,
                    "projectId": input.optional_id("projectId")?,
                }),
            ))
        }
        _ => {
            input.fields(&["action", "folderId", "name"], &[])?;
            Ok(Request::new(
                "BoardCatalogService/RenameFolder",
                json!({ "folderId": folder, "name": name }),
            ))
        }
    }
}

fn recycle_request(action: &str, input: &Input<'_>) -> Result<Request, ToolError> {
    let folder = input.folder("folderId")?;
    if action == "delete_preview" {
        input.fields(&["action", "folderId"], &[])?;
        return Ok(Request::new(
            "BoardCatalogService/PreviewFolderDelete",
            json!({ "folderId": folder }),
        ));
    }

    input.fields(
        &[
            "action",
            "folderId",
            "recursive",
            "expectedVersion",
            "commandId",
        ],
        &[],
    )?;
    Ok(Request::new(
        "BoardCatalogService/DeleteFolder",
        json!({
            "folderId": folder,
            "recursive": input.flag("recursive")?,
            "expectedVersion": input.bounded_text("expectedVersion", 1, usize::MAX)?,
            "commandId": input.id("commandId")?,
        }),
    ))
}

fn batch_request(action: &str, input: &Input<'_>) -> Result<Request, ToolError> {
    let batch = batch_id(input)?;
    match action {
        "restore" => {
            input.fields(&["action", "batchId", "commandId"], &[])?;
            Ok(Request::new(
                "BoardCatalogService/RestoreFolder",
                json!({ "batchId": batch, "commandId": input.id("commandId")? }),
            ))
        }
        "purge_preview" => {
            input.fields(&["action", "batchId"], &[])?;
            Ok(Request::new(
                "BoardCatalogService/PreviewFolderPurge",
                json!({ "batchId": batch }),
            ))
        }
        _ => {
            input.fields(&["action", "batchId", "expectedVersion", "commandId"], &[])?;
            Ok(Request::new(
                "BoardCatalogService/PurgeFolder",
                json!({
                    "batchId": batch,
                    "expectedVersion": input.bounded_text("expectedVersion", 1, usize::MAX)?,
                    "commandId": input.id("commandId")?,
                }),
            ))
        }
    }
}

fn batch_id<'a>(input: &Input<'a>) -> Result<&'a str, ToolError> {
    let batch = input.bounded_text("batchId", 1, 256)?;
    if trim_js(batch).is_empty() {
        return Err(invalid(MANAGE_INPUT));
    }
    Ok(batch)
}

fn manage_result(action: &str, request: &Value, result: &Value) -> ToolResult {
    match action {
        "delete_preview" => delete_preview(request, &result["preview"]),
        "delete" => recycle_result(request, result),
        "restore" => restore_result(result),
        "purge_preview" | "purge" => purge_result(action, request, result),
        _ => folder_result(request, result),
    }
}

fn folder_result(request: &Value, result: &Value) -> ToolResult {
    let folder = &result["folder"];
    if folder["folderId"] != request["folderId"] {
        return Err(unavailable("未确认文件夹写入结果，请用 folder_list 核对。"));
    }
    Ok(json!({ "folder": describe_folder(folder) }))
}

fn restore_result(result: &Value) -> ToolResult {
    let folder = &result["folder"];
    if !nonempty(folder, "folderId") {
        return Err(unavailable("未确认恢复结果，请使用相同命令 ID 重试。"));
    }
    Ok(json!({ "folder": describe_folder(folder) }))
}

fn delete_preview(request: &Value, preview: &Value) -> ToolResult {
    let folder = &preview["folder"];
    let counts = object(preview, "direct").zip(object(preview, "recursive"));
    let Some((direct, recursive)) = counts else {
        return Err(unavailable("未取得文件夹内容及版本，请重新预览。"));
    };
    if folder["folderId"] != request["folderId"] || !nonempty(preview, "version") {
        return Err(unavailable("未取得文件夹内容及版本，请重新预览。"));
    }
    Ok(json!({ "preview": {
        "folder": describe_folder(folder),
        "parentFolderId": preview["parentFolderId"],
        "direct": describe_counts(direct),
        "recursive": describe_counts(recursive),
        "version": preview["version"],
        "conflicts": rows(preview, "conflicts"),
    } }))
}

fn recycle_result(request: &Value, result: &Value) -> ToolResult {
    let batch = &result["batch"];
    if let Some(purged) = result["purgedBatchId"].as_str() {
        if !batch.is_null() || request["commandId"].as_str() != Some(purged) {
            return Err(unavailable("回收终态与原命令不符，请核对回收记录。"));
        }
        return Ok(select(result, &["purgedBatchId"]));
    }

    let same_folder = batch["folder"]["folderId"] == request["folderId"];
    let recursive = batch["recursive"].as_bool().unwrap_or(false);
    let same_recursive = Some(recursive) == request["recursive"].as_bool();
    if !same_folder || !same_recursive || !nonempty(batch, "batchId") {
        return Err(unavailable("未确认删除结果，请使用相同命令 ID 重试。"));
    }
    Ok(json!({ "batch": describe_batch(batch) }))
}

fn purge_result(action: &str, request: &Value, result: &Value) -> ToolResult {
    if action == "purge_preview" {
        let preview = &result["preview"];
        let counts = matched_counts(request, preview)
            .filter(|_| nonempty(preview, "version"))
            .ok_or_else(|| unavailable("缺少该文件夹的永久删除范围。"))?;
        return Ok(json!({
            "preview": { "batchId": preview["batchId"], "counts": describe_counts(counts), "version": preview["version"] }
        }));
    }

    let receipt = &result["receipt"];
    let counts = matched_counts(request, receipt)
        .ok_or_else(|| unavailable("未确认永久删除结果，请使用相同命令 ID 重试。"))?;
    Ok(json!({ "receipt": { "batchId": receipt["batchId"], "counts": describe_counts(counts) } }))
}

fn matched_counts<'a>(request: &Value, response: &'a Value) -> Option<&'a Value> {
    if request["batchId"] == response["batchId"] {
        return object(response, "counts");
    }
    None
}

fn object<'a>(owner: &'a Value, key: &str) -> Option<&'a Value> {
    owner.get(key).filter(|value| value.is_object())
}

fn nonempty(owner: &Value, key: &str) -> bool {
    owner[key].as_str().is_some_and(|value| !value.is_empty())
}

#[cfg(test)]
mod tests;
