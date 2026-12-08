use super::{
    Context, ToolError, ToolResult, archive, check_alias, copy_fields, enum_suffix, failure,
    invalid, list, opt_bool, opt_str, present, reply, text, validate_fields, version,
};
use serde_json::{Value, json};

const COMMON_WRITE: &[&str] = &["action", "commandId", "operationId"];
const CATALOG_LIMIT: usize = 128 * 1024;
const BOARD: &[&str] = &["boardId", "artifactId"];
const VERSION: &[&str] = &["expectedEntryVersion", "entryVersion"];

fn inputs(action: &str) -> Vec<&'static str> {
    let mut base = COMMON_WRITE.to_vec();
    match action {
        "create" => base.extend([
            "title",
            "type",
            "folderId",
            "projectId",
            "hostRef",
            "purposeNames",
            "tagIds",
        ]),
        "move" => base = vec!["action", "boardId", "artifactId", "folderId", "projectId"],
        "receipt" => base.push("receiptKind"),
        "import" => base.extend(["archivePath", "title"]),
        "asset-import" => base.extend(["boardId", "artifactId", "assetPath"]),
        "asset-list" => {
            base = vec![
                "action",
                "boardId",
                "artifactId",
                "assetCursor",
                "assetLimit",
            ]
        }
        "asset-delete" => base = vec!["action", "boardId", "artifactId", "assetId"],
        _ => {
            base.extend(BOARD);
            base.extend(VERSION);
            match action {
                "duplicate" => {
                    base.retain(|field| !VERSION.contains(field));
                    base.extend(["title", "type"]);
                }
                "rename" => base.push("title"),
                "pin" => base.push("pinned"),
                "purge" => base.extend(["artifactIds", "expectedEntryVersions"]),
                _ => {}
            }
        }
    }
    base
}

fn require_alias<'a>(
    args: &'a Value,
    fields: &[&str; 2],
    label: &str,
) -> Result<&'a str, ToolError> {
    check_alias(
        text(args, fields[0]),
        text(args, fields[1]),
        &format!("{label}的两个参数不一致。"),
    )?
    .ok_or_else(|| invalid(format!("请提供{label}。")))
}

pub(super) fn board(args: &Value) -> Result<&str, ToolError> {
    require_alias(args, &["boardId", "artifactId"], "目标白板 ID")
}

pub(super) fn command(args: &Value) -> Result<&str, ToolError> {
    require_alias(args, &["commandId", "operationId"], "稳定命令 ID")
}

fn entry_version(values: &Value, key: &str) -> Result<Option<String>, ToolError> {
    version(values, key).map_err(|_| invalid("entryVersion 超出可用范围。"))
}

fn require_version(value: Option<String>) -> Result<String, ToolError> {
    value.ok_or_else(|| invalid("请先从 artifact_list 或上一条回执读取目标 entryVersion。"))
}

fn target_version(args: &Value) -> Result<String, ToolError> {
    let preferred = entry_version(args, "expectedEntryVersion")?;
    let alias = entry_version(args, "entryVersion")?;
    if preferred
        .as_ref()
        .zip(alias.as_ref())
        .is_some_and(|(left, right)| left != right)
    {
        return Err(invalid("expectedEntryVersion 与 entryVersion 不一致。"));
    }
    require_version(preferred.or(alias))
}

fn purge_targets(args: &Value) -> Result<Vec<Value>, ToolError> {
    let Some(ids) = args.get("artifactIds").and_then(Value::as_array) else {
        if present(args, "expectedEntryVersions").is_some() {
            return Err(invalid(
                "expectedEntryVersions 仅用于 artifactIds 批量永久删除。",
            ));
        }

        return Ok(vec![
            json!({"boardId":board(args)?,"expectedEntryVersion":target_version(args)?}),
        ]);
    };
    if BOARD
        .iter()
        .chain(VERSION)
        .any(|key| present(args, key).is_some())
    {
        return Err(invalid("单个白板和批量 artifactIds 二选一。"));
    }

    let ids: Vec<_> = ids.iter().filter_map(Value::as_str).collect();
    let set: std::collections::HashSet<_> = ids.iter().copied().collect();
    if ids.len() != set.len() {
        return Err(invalid("批量永久删除的白板 ID 不能重复。"));
    }
    let versions = &args["expectedEntryVersions"];
    if !versions
        .as_object()
        .is_some_and(|map| map.keys().all(|id| set.contains(id.as_str())))
    {
        return Err(invalid("请在 expectedEntryVersions 提供各目标目录项版本。"));
    }

    ids.into_iter()
        .map(|id| {
            let expected = require_version(entry_version(versions, id)?)?;
            Ok(json!({"boardId":id,"expectedEntryVersion":expected}))
        })
        .collect()
}

fn action_fields(request: &mut Value, args: &Value, action: &str) -> Result<(), ToolError> {
    match action {
        "rename" => {
            let title = text(args, "title")
                .map(str::trim)
                .filter(|title| !title.is_empty());
            request["title"] = json!(title.ok_or_else(|| invalid("重命名需要非空白板标题。"))?);
        }
        "pin" => {
            let pinned = args["pinned"]
                .as_bool()
                .ok_or_else(|| invalid("请明确 pinned 为 true 或 false。"))?;
            request["pinned"] = json!(pinned);
        }
        "trash" => request["lifecycle"] = json!("BOARD_LIFECYCLE_ACTION_TRASH"),
        "restore" => request["lifecycle"] = json!("BOARD_LIFECYCLE_ACTION_RESTORE"),
        _ => return Err(invalid("请选择可用的目录项更新操作。")),
    }

    Ok(())
}

fn catalog_write(
    ctx: &mut Context,
    args: &Value,
    action: &str,
    command_id: &str,
) -> Result<Value, ToolError> {
    if action == "create" {
        let mut request =
            json!({"commandId":command_id, "title":text(args,"title").map_or("",str::trim)});
        copy_fields(&mut request, args, &["folderId", "hostRef"]);
        set_project(&mut request, args);
        copy_trimmed_list(&mut request, args, "purposeNames");
        copy_trimmed_list(&mut request, args, "tagIds");
        return ctx.create_board_rpc("BoardCatalogService/CreateBoard", request, CATALOG_LIMIT);
    }
    if action == "purge" {
        let targets = purge_targets(args)?;
        return ctx.rpc_bounded(
            "BoardCatalogService/PurgeBoards",
            json!({"commandId":command_id,"targets":targets}),
            CATALOG_LIMIT,
        );
    }

    let board_id = board(args)?;
    if action == "duplicate" {
        if text(args, "title").is_some_and(|title| !title.trim().is_empty()) {
            return Err(invalid(
                "副本由目录生成标题。复制后可用返回的 entryVersion 重命名。",
            ));
        }
        return ctx.rpc_bounded(
            "BoardCatalogService/DuplicateBoard",
            json!({"commandId":command_id,"sourceBoardId":board_id}),
            CATALOG_LIMIT,
        );
    }

    let mut request = json!({"commandId":command_id,"boardId":board_id,"expectedEntryVersion":target_version(args)?});
    action_fields(&mut request, args, action)?;
    ctx.rpc_bounded("BoardCatalogService/ManageBoard", request, CATALOG_LIMIT)
}

fn set_project(request: &mut Value, args: &Value) {
    if let Some(project_id) = text(args, "projectId") {
        request["projectId"] = json!(project_id.trim());
    }
}

fn copy_trimmed_list(request: &mut Value, args: &Value, key: &str) {
    if let Some(items) = args.get(key).and_then(Value::as_array) {
        let trimmed: Vec<_> = items
            .iter()
            .filter_map(Value::as_str)
            .map(str::trim)
            .collect();
        request[key] = json!(trimmed);
    }
}

fn issue(reason: &Value) -> (&'static str, &'static str) {
    match enum_suffix(reason, "CATALOG_REJECTION_REASON_") {
        "INVALID_TITLE" => ("INVALID_TITLE", "白板标题无效，请输入有效标题。"),
        "COMMAND_ID_REUSE" => ("COMMAND_ID_REUSE", "此命令 ID 已用于其他操作。"),
        "FORBIDDEN" => ("FORBIDDEN", "当前身份无权管理该白板。"),
        "ENTRY_VERSION_CHANGED" => ("ENTRY_VERSION_CHANGED", "目录项已更新，请先重新读取。"),
        "STATE_CHANGED" => ("STATE_CHANGED", "白板的活跃或回收状态已变化。"),
        "INVALID_COMMAND" => ("INVALID_ARGUMENT", "管理命令无效。"),
        "FOLDER_NOT_FOUND" => ("NOT_FOUND", "未找到目标文件夹。"),
        _ => ("REJECTED", "目录服务拒绝了管理操作。"),
    }
}

fn tags(purpose: &Value) -> Value {
    let mut value = json!({"tagId":purpose["purposeId"],"name":purpose["name"],"retired":opt_bool(purpose,"retired"),"version":opt_str(purpose,"version","0"),"color":opt_str(purpose,"color","")});
    copy_fields(&mut value, purpose, &["affectedWorks"]);
    value
}

fn purpose(purpose: &Value) -> Value {
    json!({"purposeId":purpose["purposeId"],"name":purpose["name"],"retired":opt_bool(purpose,"retired"),"version":opt_str(purpose,"version","0")})
}

fn artifact(board: &Value) -> Value {
    let mut value = json!({"id":board["boardId"],"boardId":board["boardId"],"type":"whiteboard","title":board["title"],"pinned":opt_bool(board,"pinned"),"canManage":opt_bool(board,"canManage")});
    copy_fields(
        &mut value,
        board,
        &[
            "entryVersion",
            "updatedAtMillis",
            "projectId",
            "projectName",
        ],
    );
    if text(board, "projectId").is_some_and(|id| !id.is_empty()) {
        let entries = list(board, "purposes");
        value["purposes"] = Value::Array(entries.iter().map(purpose).collect());
        value["tags"] = Value::Array(entries.iter().map(tags).collect());
    }
    value
}

fn purged(value: &Value, command_id: &str) -> Value {
    let items = list(value, "items");
    let deleted: Vec<_> = items
        .iter()
        .filter(|item| item["deleted"].as_bool() == Some(true))
        .map(|item| item["boardId"].clone())
        .collect();
    let failures: Vec<_> = items
        .iter()
        .filter_map(|item| {
            let reason = present(item, "rejected")?;
            let (code, message) = issue(&reason["reason"]);
            Some(json!({"artifactId":item["boardId"],"code":code,"message":message}))
        })
        .collect();
    reply(
        json!({"commandId":command_id,"status":"purged","deletedIds":deleted,"failures":failures}),
    )
}

fn catalog_receipt(value: &Value, command_id: &str) -> Value {
    let data = json!({"commandId":command_id});
    if text(value, "commandId") != Some(command_id) {
        return failure(
            "COMMIT_RESULT_UNKNOWN",
            "未确认命令回执，请使用同一命令 ID 查询 receipt。",
            data,
        );
    }
    if let Some(board) = present(value, "created") {
        return reply(
            json!({"commandId":command_id,"status":"created","artifact":artifact(board),"folderId":value["folderId"]}),
        );
    }
    if let Some(board) = present(value, "changed") {
        return reply(
            json!({"commandId":command_id,"status":"changed","artifact":artifact(board)}),
        );
    }
    if let Some(rejected) = present(value, "rejected") {
        let (code, message) = issue(&rejected["reason"]);
        return failure(
            code,
            message,
            json!({"commandId":command_id,"status":"rejected"}),
        );
    }
    if let Some(purge) = present(value, "purged") {
        return purged(purge, command_id);
    }

    failure(
        "COMMIT_RESULT_UNKNOWN",
        "回执未包含结果，请使用同一命令 ID 查询 receipt。",
        data,
    )
}

fn move_unknown(board_id: &str) -> Value {
    failure(
        "COMMIT_RESULT_UNKNOWN",
        "未确认白板移动结果，请先用 folder_list 核对归属。",
        json!({"boardId":board_id}),
    )
}

fn move_board(ctx: &mut Context, args: &Value) -> ToolResult {
    let board_id = board(args)?;
    let mut request = json!({"boardId":board_id});
    copy_fields(&mut request, args, &["folderId"]);
    set_project(&mut request, args);
    let moved = match ctx.rpc_bounded(
        "BoardCatalogService/MoveBoardToFolder",
        request,
        CATALOG_LIMIT,
    ) {
        Ok(response) => response,
        Err(error) if error.code == "UNAVAILABLE" => return Ok(move_unknown(board_id)),
        Err(error) => return Err(error),
    };
    let check_folder = present(args, "folderId").is_some() || present(args, "projectId").is_none();
    let wrong_folder = check_folder && present(&moved, "folderId") != present(args, "folderId");
    let wrong_project =
        text(args, "projectId").is_some_and(|id| text(&moved, "projectId") != Some(id.trim()));
    if text(&moved, "boardId") != Some(board_id) || wrong_folder || wrong_project {
        return Ok(move_unknown(board_id));
    }
    let mut result = json!({"boardId":board_id,"folderId":moved["folderId"]});
    copy_fields(&mut result, &moved, &["projectId"]);
    Ok(reply(result))
}

pub(super) fn write_failure(error: ToolError, command_id: &str, kind: &str) -> ToolResult {
    if error.code != "UNAVAILABLE" {
        return Err(error);
    }
    if kind == "asset" {
        return Ok(failure(
            "COMMIT_RESULT_UNKNOWN",
            "导入结果未确认。请用同一命令 ID 与原始文件重试，或查询资产列表。",
            json!({"commandId":command_id,"action":"asset-import"}),
        ));
    }
    Ok(failure(
        "COMMIT_RESULT_UNKNOWN",
        "命令结果未确认。请使用同一命令 ID 查询回执。",
        json!({"commandId":command_id,"receiptKind":kind}),
    ))
}

pub(super) fn call(args: &Value, ctx: &mut Context) -> ToolResult {
    let action = text(args, "action").ok_or_else(|| invalid("请选择管理操作。"))?;
    validate_fields(args, &inputs(action), "当前管理操作不接受 ")?;
    match action {
        "asset-import" | "asset-list" | "asset-delete" => return archive::asset(args, action, ctx),
        "move" => return move_board(ctx, args),
        _ => {}
    }

    let command_id = command(args)?;
    match action {
        "receipt" if text(args, "receiptKind") == Some("archive") => {
            archive::receipt(ctx, command_id)
        }
        "receipt" => {
            let value = ctx.rpc_bounded(
                "BoardCatalogService/GetCatalogCommandReceipt",
                json!({"commandId":command_id}),
                CATALOG_LIMIT,
            )?;
            if text(&value["notRecorded"], "commandId") == Some(command_id) {
                return Ok(reply(
                    json!({"commandId":command_id,"status":"not_recorded"}),
                ));
            }
            Ok(catalog_receipt(&value["receipt"], command_id))
        }
        "import" => archive::import(ctx, args, command_id),
        _ => match catalog_write(ctx, args, action, command_id) {
            Ok(value) => Ok(catalog_receipt(&value["receipt"], command_id)),
            Err(error) => write_failure(error, command_id, "catalog"),
        },
    }
}

#[cfg(test)]
mod tests;
