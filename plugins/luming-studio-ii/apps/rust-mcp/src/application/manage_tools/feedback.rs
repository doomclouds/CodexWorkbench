mod anchor;
mod suggestions;

use super::{
    Context, ToolError, ToolResult, board_id, check_alias, command_id, copy_fields, enum_suffix,
    invalid, list, opt_bool, opt_str, present, reply, set, structured_error, text, unavailable,
    version,
};
use serde_json::{Value, json};

const FEEDBACK_LIMIT: usize = 768 * 1024;

pub(super) fn action_text(args: &Value) -> Result<&str, ToolError> {
    text(args, "text")
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .ok_or_else(|| invalid("请填写备注文本。"))
}

fn thread_id(args: &Value) -> Result<&str, ToolError> {
    check_alias(
        text(args, "threadId"),
        text(args, "feedbackId"),
        "threadId 和 feedbackId 应指向同一条备注。",
    )?
    .ok_or_else(|| invalid("请指定 feedbackId。"))
}

fn read_thread(ctx: &mut Context, board_id: &str, args: &Value) -> Result<Value, ToolError> {
    let mut request = json!({"boardId":board_id,"threadId":thread_id(args)?,"pageSize":args["limit"].as_u64().unwrap_or(10)});
    set(&mut request, "cursor", present(args, "cursor"));
    ctx.feedback_rpc("FeedbackService/GetThread", request, FEEDBACK_LIMIT)
}

fn edit(ctx: &mut Context, board_id: &str, args: &Value) -> Result<Value, ToolError> {
    let thread = thread_id(args)?;
    let id = check_alias(
        text(args, "messageId"),
        text(args, "replyId"),
        "messageId 和 replyId 应指向同一条回复。",
    )?;
    let expected = version(args, "expectedMessageVersion")?;
    let expected_text = text(args, "expectedText");
    let text_to_store = action_text(args)?;
    if let Some((id, expected)) = id
        .zip(expected.as_ref())
        .filter(|_| expected_text.is_none())
    {
        return Ok(
            json!({"threadId":thread,"messageId":id,"expectedMessageVersion":expected,"text":text_to_store}),
        );
    }

    let current = read_thread(ctx, board_id, args)?;
    let message = select_message(&current, id).ok_or_else(|| {
        ToolError::new("NOT_FOUND", "没有读到要编辑的回复，请提供回复 ID 和版本。")
    })?;
    if expected.is_none() && expected_text.is_none() {
        return Err(invalid(
            "请提供 expectedMessageVersion 或读取时的 expectedText。",
        ));
    }
    if expected_text.is_some_and(|expected| text(message, "text").unwrap_or("") != expected) {
        return Err(ToolError::new(
            "CONFLICT",
            "备注已被修改，请读取新内容后再编辑。",
        ));
    }
    let expected = expected.unwrap_or_else(|| text(message, "version").unwrap_or("0").to_owned());
    Ok(
        json!({"threadId":thread,"messageId":message["messageId"],"expectedMessageVersion":expected,"text":text_to_store}),
    )
}

fn select_message<'a>(response: &'a Value, id: Option<&str>) -> Option<&'a Value> {
    let first = present(&response["thread"], "first");
    if let Some(id) = id {
        return first
            .into_iter()
            .chain(list(response, "replies"))
            .find(|note| text(note, "messageId") == Some(id));
    }
    first
}

fn rejection(value: &Value, command_id: &str) -> Value {
    let (code, message) = match enum_suffix(&value["reason"], "FEEDBACK_REJECTION_REASON_") {
        "INVALID_TEXT" => ("INVALID_ARGUMENT", "备注内容无效。"),
        "INVALID_ANCHOR" => ("INVALID_ARGUMENT", "备注来源无效，请重新读取目标。"),
        "TARGET_CHANGED" => ("CONFLICT", "备注目标已有变化，请重新读取后再操作。"),
        "NOT_FOUND" => ("NOT_FOUND", "找不到对应的备注或回复。"),
        "FORBIDDEN" => ("FORBIDDEN", "当前身份无权执行这项备注操作。"),
        "VERSION_CHANGED" => ("CONFLICT", "备注或回复已有新版本，请先核对最新内容。"),
        "COMMAND_ID_REUSE" => ("CONFLICT", "同一操作 ID 已用于不同的请求。"),
        _ => ("UNAVAILABLE", "备注操作被拒绝。"),
    };
    let mut details = json!({"commandId":command_id});
    set(
        &mut details,
        "currentVersion",
        present(value, "currentVersion"),
    );
    structured_error(code, message, details)
}

fn receipt(value: &Value, board_id: &str, command_id: &str) -> ToolResult {
    if text(value, "boardId") != Some(board_id) || text(value, "commandId") != Some(command_id) {
        return Err(unavailable("未取得对应操作回执，请按 operationId 核对。"));
    }
    if let Some(applied) = present(value, "applied") {
        let mut data = json!({"commandId":command_id,"feedbackId":applied["threadId"],
            "threadId":applied["threadId"],"threadVersion":opt_str(applied,"threadVersion","0"),"deleted":opt_bool(applied,"deleted")});
        copy_fields(&mut data, applied, &["messageId", "messageVersion"]);
        return Ok(reply(data));
    }
    if let Some(rejected) = present(value, "rejected") {
        return Ok(rejection(rejected, command_id));
    }
    Err(unavailable("未得到完整回执，请核对原操作 ID。"))
}

fn get_receipt(ctx: &mut Context, board_id: &str, args: &Value) -> ToolResult {
    let command_id = command_id(args)?;
    let request = json!({"boardId":board_id,"commandId":command_id});
    let response = ctx.feedback_rpc(
        "FeedbackService/GetFeedbackReceipt",
        request,
        4 * 1024 * 1024,
    )?;
    if let Some(confirmed) = present(&response, "receipt") {
        return receipt(confirmed, board_id, command_id);
    }
    Ok(reply(json!({"commandId":command_id,"state":"notRecorded"})))
}

fn operation(
    ctx: &mut Context,
    board_id: &str,
    args: &Value,
    action: &str,
) -> Result<Value, ToolError> {
    match action {
        "create" => {
            let text = action_text(args)?;
            let target = anchor::target(ctx, board_id, &args["anchor"], &args["versions"])?;
            Ok(json!({"text":text,"anchor":target}))
        }
        "reply" => Ok(json!({"threadId":thread_id(args)?,"text":action_text(args)?})),
        "edit" => edit(ctx, board_id, args),
        "resolve" | "reopen" | "delete" => {
            let thread = thread_id(args)?;
            let version = version(args, "expectedThreadVersion")?
                .ok_or_else(|| invalid("修改讨论状态前请读取备注并提供 expectedThreadVersion。"))?;
            Ok(json!({"threadId":thread,"expectedThreadVersion":version}))
        }
        _ => Err(invalid("请选择有效的备注操作。")),
    }
}

fn mutate(ctx: &mut Context, board_id: &str, args: &Value, action: &str) -> ToolResult {
    let operation = operation(ctx, board_id, args, action)?;
    let no_command_id = ["commandId", "operationId"]
        .iter()
        .all(|key| present(args, key).is_none());
    let legacy = (action == "reply" && no_command_id)
        .then(|| text(args, "replyId").map(str::trim))
        .flatten();
    let command_id = match legacy {
        Some(legacy) => legacy,
        None => command_id(args)?,
    };
    let mut request = json!({"boardId":board_id,"commandId":command_id});
    request[action] = operation;
    let response = ctx.feedback_rpc("FeedbackService/ApplyFeedback", request, 4 * 1024 * 1024)?;
    receipt(&response["receipt"], board_id, command_id)
}

fn list_feedback(ctx: &mut Context, board_id: &str, args: &Value) -> ToolResult {
    let status = match text(args, "status") {
        Some("resolved") => "FEEDBACK_THREAD_STATUS_RESOLVED",
        Some("open" | "unresolved") => "FEEDBACK_THREAD_STATUS_OPEN",
        _ => "FEEDBACK_THREAD_STATUS_UNSPECIFIED",
    };
    let mut request =
        json!({"boardId":board_id,"pageSize":args["limit"].as_u64().unwrap_or(10),"status":status});
    set(&mut request, "cursor", present(args, "cursor"));
    Ok(reply(ctx.feedback_rpc(
        "FeedbackService/ListThreads",
        request,
        FEEDBACK_LIMIT,
    )?))
}

pub(super) fn call(args: &Value, ctx: &mut Context) -> ToolResult {
    let board = board_id(args)?;
    let action = text(args, "action").unwrap_or("");
    match action {
        "list" => list_feedback(ctx, board, args),
        "get" => Ok(reply(read_thread(ctx, board, args)?)),
        "receipt" => get_receipt(ctx, board, args),
        "suggest" | "preview" | "choose" | "withdraw" => {
            suggestions::call(ctx, board, args, action)
        }
        "send" | "attached" => Ok(structured_error(
            "APP_ONLY",
            "附加备注请从白板的备注或 Codex 对话界面操作。",
            Value::Null,
        )),
        "processing" => Ok(structured_error(
            "USE_ARTIFACT_ACTIVITY",
            "处理进度由 artifact_activity 的当前任务和代次维护。",
            Value::Null,
        )),
        _ => mutate(ctx, board, args, action),
    }
}
