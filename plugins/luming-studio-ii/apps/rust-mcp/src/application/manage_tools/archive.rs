use super::{
    Context, ToolError, ToolResult, copy_fields, enum_suffix, failure, file_error, invalid, list,
    manage, present, reply, text,
};
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};

const CATALOG_LIMIT: usize = 128 * 1024;
const ARCHIVE_LIMIT: usize = 128 * 1024 * 1024;
const ASSET_LIMIT: usize = 20 * 1024 * 1024;

fn archive_issue(reason: &Value) -> (&'static str, &'static str) {
    match enum_suffix(reason, "ARCHIVE_IMPORT_REJECTION_REASON_") {
        "INVALID_ARCHIVE" => ("INVALID_ARCHIVE", "无法读取此白板备份。"),
        "UNSUPPORTED_VERSION" => ("UNSUPPORTED_VERSION", "此备份的版本暂不受支持。"),
        "INCOMPATIBLE_CONTENT" => ("INCOMPATIBLE_CONTENT", "备份包含不兼容的内容。"),
        "COMMAND_ID_REUSE" => ("COMMAND_ID_REUSE", "此命令 ID 已用于其他操作。"),
        _ => ("REJECTED", "导入服务拒绝此备份。"),
    }
}

fn archive_receipt(value: &Value, command_id: &str) -> Value {
    let detail = json!({"commandId":command_id,"receiptKind":"archive"});
    if text(value, "commandId") != Some(command_id) {
        return failure(
            "COMMIT_RESULT_UNKNOWN",
            "未确认导入回执，请查询 archive 类型的 receipt。",
            detail,
        );
    }
    if let Some(imported) = present(value, "imported") {
        return reply(json!({
            "commandId":command_id,"receiptKind":"archive","status":"imported","artifact":{
                "id":imported["boardId"],"boardId":imported["boardId"],"type":"whiteboard","title":imported["title"]
            }
        }));
    }
    if let Some(rejected) = present(value, "rejected") {
        let (code, message) = archive_issue(&rejected["reason"]);
        return failure(
            code,
            message,
            json!({"commandId":command_id,"receiptKind":"archive","status":"rejected"}),
        );
    }
    failure(
        "COMMIT_RESULT_UNKNOWN",
        "回执未包含导入结果，请查询 archive 类型的 receipt。",
        detail,
    )
}

pub(super) fn receipt(ctx: &mut Context, command_id: &str) -> ToolResult {
    let value = ctx.rpc_bounded(
        "BoardArchiveService/GetArchiveImportReceipt",
        json!({"commandId":command_id}),
        CATALOG_LIMIT,
    )?;
    if text(&value["notRecorded"], "commandId") == Some(command_id) {
        return Ok(reply(
            json!({"commandId":command_id,"receiptKind":"archive","status":"not_recorded"}),
        ));
    }

    Ok(archive_receipt(&value["receipt"], command_id))
}

fn local_path<'a>(args: &'a Value, key: &str, missing_message: &str) -> Result<&'a str, ToolError> {
    text(args, key)
        .filter(|path| !path.trim().is_empty())
        .ok_or_else(|| invalid(missing_message))
}

pub(super) fn import(ctx: &mut Context, args: &Value, command_id: &str) -> ToolResult {
    let path = local_path(args, "archivePath", "请提供用户指定的本机备份文件路径。")?;
    if text(args, "title").is_some_and(|value| !value.trim().is_empty()) {
        return Err(invalid("导入保留备份标题。可在导入后重命名。"));
    }
    let body = ctx.read_archive(path).map_err(file_error)?;
    if body.is_empty() {
        return Err(invalid("备份文件为空。"));
    }
    if body.len() > ARCHIVE_LIMIT {
        return Err(ToolError::new("TOO_LARGE", "白板备份超过 128 MiB。"));
    }

    match ctx.import_archive(command_id, &body) {
        Ok(response) => Ok(archive_receipt(&response["receipt"], command_id)),
        Err(error) => manage::write_failure(error, command_id, "archive"),
    }
}

fn asset_issue(reason: &Value) -> (&'static str, &'static str) {
    match enum_suffix(reason, "BOARD_ASSET_REJECTION_") {
        "INVALID_MEDIA" => ("INVALID_MEDIA", "仅支持可用的白板图片与视频文件。"),
        "TOO_LARGE" => ("TOO_LARGE", "白板媒体超过 20 MiB。"),
        "COMMAND_ID_REUSE" => ("COMMAND_ID_REUSE", "此命令 ID 已用于其他媒体内容。"),
        "NOT_FOUND" => ("NOT_FOUND", "该白板资源不存在或已移除。"),
        "REFERENCE_IN_USE" => ("REFERENCE_IN_USE", "此资源仍被白板或历史内容引用。"),
        _ => ("REJECTED", "服务拒绝资源操作。"),
    }
}

fn reject_asset(board_id: &str, reason: &Value, command_id: Option<&str>) -> Value {
    let (code, message) = asset_issue(reason);
    let mut data = json!({"boardId":board_id});
    if let Some(command_id) = command_id {
        data["commandId"] = json!(command_id);
    }
    failure(code, message, data)
}

fn asset_ref(value: &Value) -> Value {
    let mut result = json!({});
    copy_fields(
        &mut result,
        value,
        &["assetId", "src", "mediaType", "byteLength"],
    );
    result
}

fn import_asset(ctx: &mut Context, args: &Value, board_id: &str) -> ToolResult {
    let path = local_path(args, "assetPath", "请提供用户指定的本机媒体文件路径。")?;
    let command_id = manage::command(args)?;
    let bytes = ctx.read_asset(path).map_err(file_error)?;
    if bytes.is_empty() {
        return Err(invalid("媒体文件为空。"));
    }
    if bytes.len() > ASSET_LIMIT {
        return Err(ToolError::new("TOO_LARGE", "白板媒体超过 20 MiB。"));
    }

    let request =
        json!({"boardId":board_id,"commandId":command_id,"content":STANDARD.encode(bytes)});
    let response = match ctx.rpc_bounded(
        "BoardArchiveService/ImportBoardAsset",
        request,
        CATALOG_LIMIT,
    ) {
        Ok(response) => response,
        Err(error) => return manage::write_failure(error, command_id, "asset"),
    };
    if let Some(asset) = present(&response, "asset") {
        return Ok(reply(
            json!({"boardId":board_id,"commandId":command_id,"status":"imported","asset":asset_ref(asset)}),
        ));
    }
    if let Some(reason) = present(&response, "rejected") {
        return Ok(reject_asset(board_id, reason, Some(command_id)));
    }
    Ok(failure(
        "COMMIT_RESULT_UNKNOWN",
        "导入结果不明。请保留同一命令 ID 与原文件重试。",
        json!({"boardId":board_id,"commandId":command_id}),
    ))
}

fn delete_unknown(board_id: &str, asset_id: &str) -> Value {
    failure(
        "COMMIT_RESULT_UNKNOWN",
        "无法确认移除结果。请查询资产列表或按原 assetId 重试。",
        json!({"boardId":board_id,"assetId":asset_id}),
    )
}

fn delete_asset(ctx: &mut Context, board_id: &str, asset_id: &str) -> ToolResult {
    let request = json!({"boardId":board_id,"assetId":asset_id});
    let response = match ctx.rpc_bounded(
        "BoardArchiveService/DeleteBoardAsset",
        request,
        CATALOG_LIMIT,
    ) {
        Ok(response) => response,
        Err(error) if error.code == "UNAVAILABLE" => return Ok(delete_unknown(board_id, asset_id)),
        Err(error) => return Err(error),
    };
    if text(&response, "removed") == Some(asset_id) {
        return Ok(reply(
            json!({"boardId":board_id,"assetId":asset_id,"status":"removed"}),
        ));
    }
    if let Some(reason) = present(&response, "rejected") {
        return Ok(reject_asset(board_id, reason, None));
    }

    Ok(delete_unknown(board_id, asset_id))
}

pub(super) fn asset(args: &Value, action: &str, ctx: &mut Context) -> ToolResult {
    let board_id = manage::board(args)?;
    match action {
        "asset-import" => import_asset(ctx, args, board_id),
        "asset-list" => {
            let mut request = json!({"boardId":board_id});
            super::set(&mut request, "cursor", present(args, "assetCursor"));
            super::set(&mut request, "limit", present(args, "assetLimit"));
            let result = ctx.rpc_bounded(
                "BoardArchiveService/ListBoardAssets",
                request,
                CATALOG_LIMIT,
            )?;
            let mut data = json!({"boardId":board_id});
            data["assets"] = Value::Array(list(&result, "assets").iter().map(asset_ref).collect());
            copy_fields(&mut data, &result, &["nextCursor"]);
            Ok(reply(data))
        }
        _ => {
            let asset_id =
                text(args, "assetId").ok_or_else(|| invalid("请提供资产列表中的 assetId。"))?;
            delete_asset(ctx, board_id, asset_id)
        }
    }
}
