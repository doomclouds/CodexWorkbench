use super::super::{Context, ToolError, ToolResult};
use super::{byte_length, edit_fields, expected_fields, failure, id_field, input_error, too_large};
use serde_json::{Value, json};

const WRITE_ROUTE: &str = "BoardAgentWriteService/ApplyAgentBoardEdit";
const RECEIPT_ROUTE: &str = "BoardAgentWriteService/GetAgentBoardEditReceipt";
const MAX_REQUEST: usize = 256 * 1024;
const MAX_REPLY: usize = 2 * 1024 * 1024;

const BAD_INPUT: &str = "请使用 II 的 Protobuf JSON 几何或正文操作。";
const OVER_LIMIT: &str = "Agent 写入超过单次提交限制。";
const RECEIPT_MISMATCH: &str = "白板返回了无法核对的写入回执。";

struct EditRequest {
    board_id: String,
    command_id: String,
    body: Value,
}

pub(super) fn apply(args: &Value, ctx: &mut Context) -> ToolResult {
    match apply_edit(args, ctx) {
        Ok(data) => Ok(data),
        Err(error) => Ok(failure(error)),
    }
}

fn apply_edit(args: &Value, ctx: &mut Context) -> Result<Value, ToolError> {
    let request = build_edit(args, ctx.agent_id())?;
    require_section_details(args)?;
    let result = ctx
        .agent_rpc_bounded(WRITE_ROUTE, request.body, MAX_REPLY)
        .map_err(write_failure)?;
    check_receipt(&result, &request.board_id, &request.command_id)?;
    let applied = result["receipt"].get("applied").is_some();

    Ok(json!({
        "content": [],
        "structuredContent": {"ok": applied, "data": result},
        "isError": !applied
    }))
}

pub(super) fn read_receipt(args: &Value, ctx: &mut Context) -> Result<Value, ToolError> {
    let request = build_edit(args, ctx.agent_id())?;
    let result = ctx
        .agent_rpc_bounded(RECEIPT_ROUTE, json!({"original": request.body}), MAX_REPLY)
        .map_err(write_failure)?;
    if result.get("receipt").is_none() {
        return Err(ToolError::new(
            "COMMIT_RESULT_UNKNOWN",
            "未找到同一任务与原命令的已提交回执。",
        ));
    }
    check_receipt(&result, &request.board_id, &request.command_id)?;

    Ok(result)
}

fn build_edit(args: &Value, agent_id: &str) -> Result<EditRequest, ToolError> {
    let invalid = || input_error(BAD_INPUT);
    let fields = ["boardId", "taskId", "generation", "commandId", "operations"];
    if !expected_fields(args, &fields) {
        return Err(invalid());
    }
    let board_id = id_field(args, "boardId", true).ok_or_else(invalid)?;
    let task_id = id_field(args, "taskId", true).ok_or_else(invalid)?;
    let generation = id_field(args, "generation", true).ok_or_else(invalid)?;
    let command_id = id_field(args, "commandId", true).ok_or_else(invalid)?;
    let operations = args["operations"]
        .as_array()
        .filter(|operations| (1..=60).contains(&operations.len()))
        .ok_or_else(invalid)?;
    if !operations.iter().all(edit_fields) {
        return Err(invalid());
    }
    let body = json!({
        "boardId": board_id,
        "agentId": agent_id,
        "taskId": task_id,
        "generation": generation,
        "commandId": command_id,
        "operations": operations
    });
    if byte_length(&body) > MAX_REQUEST {
        return Err(too_large(OVER_LIMIT));
    }

    Ok(EditRequest {
        board_id,
        command_id,
        body,
    })
}

fn require_section_details(args: &Value) -> Result<(), ToolError> {
    let operations = args["operations"]
        .as_array()
        .ok_or_else(|| input_error(BAD_INPUT))?;
    for (index, operation) in operations.iter().enumerate() {
        let object = &operation["geometry"]["create"]["object"];
        if object["kind"] == "section" && object["section"].is_null() {
            return Err(ToolError::new(
                "INVALID_ARGUMENT",
                format!(
                    "第 {} 项创建分区需要填写 operations[{index}].geometry.create.object.section，例如 section:{{transparent:true}}。",
                    index + 1
                ),
            ));
        }
    }

    Ok(())
}

fn check_receipt(result: &Value, board_id: &str, command_id: &str) -> Result<(), ToolError> {
    let receipt = &result["receipt"];
    let board_matches = receipt["boardId"] == board_id;
    let command_matches = receipt["commandId"] == command_id;
    if board_matches && command_matches {
        return Ok(());
    }

    Err(super::unavailable(RECEIPT_MISMATCH))
}

fn write_failure(error: ToolError) -> ToolError {
    match error.status {
        Some(400) => input_error("请提供有效的工作区和有序白板操作。"),
        Some(401 | 403) => ToolError::new("FORBIDDEN", "当前 Agent 没有对白板工作区的写入权限。"),
        Some(409) => ToolError::new("CONFLICT", "请求内容与原白板写入命令不一致。"),
        Some(413) => too_large(OVER_LIMIT),
        Some(_) => super::unavailable("白板写入结果待核对。以相同命令 ID 重送原请求。"),
        None if error.code == "INVALID_ARGUMENT" => input_error(BAD_INPUT),
        None if error.code == "TOO_LARGE" => error,
        None => super::unavailable("写入结果待核对，请以相同命令 ID 重送原请求。"),
    }
}

#[cfg(test)]
mod tests;
