use super::super::{Context, ToolError, ToolResult};
use super::{
    bounded_text, byte_length, edit_fields, expected_fields, id_field, input_error, too_large,
    tool_response, unavailable,
};
use serde_json::{Map, Value, json};

const SUBMIT_ROUTE: &str = "BoardSuggestionService/SubmitBoardSuggestion";
const MAX_REQUEST: usize = 128 * 1024;
const MAX_REPLY: usize = 32 * 1024;
const OVER_LIMIT: &str = "建议内容超过单次提交限制。";
const INVALID_EDIT: &str = "建议选项必须是合法的 Protobuf JSON 几何或正文操作。";

pub(super) fn suggest(args: &Value, ctx: &mut Context) -> ToolResult {
    let result = normalize(args).and_then(|args| {
        if byte_length(&args) > MAX_REQUEST {
            return Err(too_large(OVER_LIMIT));
        }

        submit(&args, ctx)
    });

    tool_response(result, true)
}

fn normalize(args: &Value) -> Result<Value, ToolError> {
    let fields = ["boardId", "commandId", "sourceId", "observation", "options"];
    if !expected_fields(args, &fields) {
        return Err(input_error(INVALID_EDIT));
    }
    let invalid = || input_error(INVALID_EDIT);
    let board_id = id_field(args, "boardId", false).ok_or_else(invalid)?;
    let command_id = id_field(args, "commandId", false).ok_or_else(invalid)?;
    let source_id = id_field(args, "sourceId", false).ok_or_else(invalid)?;
    let observation = bounded_text(&args["observation"], 1, 2_000).ok_or_else(invalid)?;
    let options = args["options"]
        .as_array()
        .filter(|options| (2..=4).contains(&options.len()))
        .ok_or_else(invalid)?;
    let options = options
        .iter()
        .map(normalized_option)
        .collect::<Result<Vec<_>, _>>()?;

    Ok(json!({
        "boardId": board_id,
        "commandId": command_id,
        "sourceId": source_id,
        "observation": observation,
        "options": options
    }))
}

fn normalized_option(value: &Value) -> Result<Value, ToolError> {
    let invalid = || input_error(INVALID_EDIT);
    let fields = ["optionId", "label", "description", "edit", "operations"];
    if !expected_fields(value, &fields) {
        return Err(invalid());
    }
    let option_id = id_field(value, "optionId", false).ok_or_else(invalid)?;
    let label = bounded_text(&value["label"], 1, 100).ok_or_else(invalid)?;
    let mut option = json!({"optionId": option_id, "label": label});
    if let Some(description) = value.get("description") {
        let text = bounded_text(description, 0, 1_000).ok_or_else(invalid)?;
        option["description"] = json!(text);
    }

    match (value.get("edit"), value.get("operations")) {
        (Some(edit), None) if edit_fields(edit) => option["edit"] = edit.clone(),
        (None, Some(operations)) if valid_operations(operations) => {
            option["operations"] = operations.clone();
        }
        _ => return Err(invalid()),
    }

    Ok(option)
}

fn valid_operations(value: &Value) -> bool {
    value
        .as_array()
        .filter(|operations| (1..=60).contains(&operations.len()))
        .is_some_and(|operations| operations.iter().all(edit_fields))
}

fn encode_option(value: &Value) -> Result<Value, ToolError> {
    let mut option = value
        .as_object()
        .cloned()
        .ok_or_else(|| input_error(INVALID_EDIT))?;
    flatten_edit(&mut option)?;

    Ok(Value::Object(option))
}

fn flatten_edit(option: &mut Map<String, Value>) -> Result<(), ToolError> {
    match (option.remove("edit"), option.get("operations")) {
        (Some(edit), None) if edit_fields(&edit) => {
            let Value::Object(edit) = edit else {
                return Err(input_error(INVALID_EDIT));
            };
            option.extend(edit);
        }
        (None, Some(operations)) if valid_operations(operations) => (),
        _ => return Err(input_error(INVALID_EDIT)),
    }

    Ok(())
}

fn submit(args: &Value, ctx: &mut Context) -> Result<Value, ToolError> {
    let options = args["options"]
        .as_array()
        .ok_or_else(|| input_error(INVALID_EDIT))?
        .iter()
        .map(encode_option)
        .collect::<Result<Vec<_>, _>>()?;
    let request = json!({
        "boardId": args["boardId"],
        "commandId": args["commandId"],
        "sourceId": args["sourceId"],
        "observation": args["observation"],
        "options": options
    });
    let result = ctx
        .agent_rpc_budgeted(SUBMIT_ROUTE, request, MAX_REQUEST, MAX_REPLY)
        .map_err(submit_failure)?;
    if result.get("suggestion").is_none() {
        return Err(unavailable("白板未返回建议确认。"));
    }

    Ok(result)
}

fn submit_failure(error: ToolError) -> ToolError {
    match error.status {
        Some(401 | 403) => ToolError::new("FORBIDDEN", "建议的冻结来源或 Agent 授权已失效。"),
        Some(413) => too_large(OVER_LIMIT),
        Some(status) if status >= 500 => unavailable("本机白板服务暂时无法接收建议。"),
        Some(_) => input_error("建议与当前冻结来源或支持的操作不匹配。"),
        None if error.code == "INVALID_ARGUMENT" => input_error(INVALID_EDIT),
        None if error.code == "TOO_LARGE" => {
            if error.message.contains("请求") {
                too_large(OVER_LIMIT)
            } else {
                too_large("建议确认超出可返回大小。")
            }
        }
        None => unavailable("本机白板服务暂时不可用，请重新连接。"),
    }
}

#[cfg(test)]
mod tests;
