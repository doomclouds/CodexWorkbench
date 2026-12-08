use super::super::{
    Context, ToolError, ToolResult, command_id, copy_fields, invalid, list, present, reply,
    structured_error, text, unavailable, version,
};
use super::action_text;
use serde_json::{Value, json};

const CHOICE_LIMIT: usize = 2 * 1024 * 1024;
const SUGGESTION_LIMIT: usize = 32 * 1024;
const SUGGESTION_REQUEST_LIMIT: usize = 128 * 1024;

fn argument<'a>(args: &'a Value, key: &str, message: &str) -> Result<&'a str, ToolError> {
    text(args, key)
        .map(str::trim)
        .ok_or_else(|| invalid(message))
}

fn proposal(args: &Value, board_id: &str) -> Result<Value, ToolError> {
    let proposal_id = argument(args, "proposalId", "请指定建议回执中的 proposalId。")?;
    let version = version(args, "expectedProposalVersion")?
        .ok_or_else(|| invalid("请提供已读取的 expectedProposalVersion。"))?;
    Ok(json!({"proposalId":proposal_id,"boardId":board_id,"expectedProposalVersion":version}))
}

fn option_id(args: &Value) -> Result<&str, ToolError> {
    argument(args, "optionId", "请指定方案 optionId。")
}

fn view_object(value: &Value) -> Value {
    let mut object = json!({"objectId":value["objectId"],"kind":value["kind"],"label":value["label"].as_str().unwrap_or("")});
    if let Some(geometry) = present(value, "geometry") {
        let field = |name: &str| geometry[name].as_f64().unwrap_or(0.0);
        object["geometry"] = json!({
            "$typeName":"luming.studio.v1.Geometry",
            "x":field("x"),"y":field("y"),"width":field("width"),"height":field("height"),"rotation":field("rotation")
        });
    }
    object
}

fn preview(ctx: &mut Context, board_id: &str, args: &Value) -> ToolResult {
    let mut request = proposal(args, board_id)?;
    request["optionId"] = json!(option_id(args)?);
    let result = ctx.rpc_bounded(
        "BoardSuggestionService/PreviewBoardSuggestion",
        request,
        CHOICE_LIMIT,
    )?;
    let Some(preview) = present(&result, "preview") else {
        let code = if present(&result, "conflict").is_some() {
            "CONFLICT"
        } else {
            "INVALID_ARGUMENT"
        };
        return Ok(structured_error(
            code,
            "建议与当前保存状态不匹配，请重读后再预览。",
            Value::Null,
        ));
    };
    let mut data = json!({"changedObjects":list(preview,"changedObjects").iter().map(view_object).collect::<Vec<_>>(),
        "removedObjectIds":list(preview,"removedObjectIds"),"objectOrder":list(preview,"objectOrder")});
    copy_fields(&mut data, preview, &["boardRevision"]);
    Ok(reply(data))
}

fn choose(ctx: &mut Context, board_id: &str, args: &Value) -> ToolResult {
    if ctx.agent_id().is_empty() {
        return Err(ToolError::new(
            "FORBIDDEN",
            "当前会话没有 Agent 采纳能力。请在 Studio II 白板的「备注」面板打开建议，手动选择方案。",
        ));
    }
    let command_id = command_id(args)?;
    let mut request = proposal(args, board_id)?;
    request["commandId"] = json!(command_id);
    request["agentId"] = json!(ctx.agent_id());
    request["taskId"] = json!(argument(
        args,
        "taskId",
        "请提供 artifact_activity 返回的 taskId。"
    )?);
    request["generation"] = json!(argument(
        args,
        "generation",
        "请提供当前工作区 generation。"
    )?);
    request["optionId"] = json!(option_id(args)?);
    let result = ctx.agent_rpc_bounded(
        "BoardSuggestionService/ChooseAgentBoardSuggestion",
        request,
        CHOICE_LIMIT,
    )?;
    let receipt = &result["receipt"];
    if text(receipt, "commandId") != Some(command_id) || text(receipt, "boardId") != Some(board_id)
    {
        return Err(unavailable("未取得该建议的保存回执。"));
    }
    if let Some(applied) = present(receipt, "applied") {
        let ids: Vec<_> = list(applied, "changedObjects")
            .iter()
            .filter_map(|item| text(item, "objectId"))
            .collect();
        let mut data = json!({"commandId":command_id,"changedIds":ids,"removedObjectIds":list(applied,"removedObjectIds")});
        copy_fields(&mut data, applied, &["boardRevision"]);
        return Ok(reply(data));
    }
    let code = if present(receipt, "conflict").is_some() {
        "CONFLICT"
    } else {
        "INVALID_ARGUMENT"
    };
    Ok(structured_error(
        code,
        "未保存该方案的更改。请核对工作区代次、实际影响范围和建议版本。",
        json!({"commandId":command_id}),
    ))
}

fn withdraw(ctx: &mut Context, board_id: &str, args: &Value) -> ToolResult {
    let mut request = proposal(args, board_id)?;
    let command = command_id(args)?;
    request["commandId"] = json!(command);
    let result = ctx.rpc("BoardSuggestionService/RejectBoardSuggestion", request)?;
    if present(&result, "suggestion").is_none() {
        return Err(unavailable("未取得建议关闭确认。"));
    }
    Ok(reply(json!({"commandId":command,"proposal":result})))
}

fn suggestion_option(value: &Value) -> Result<Value, ToolError> {
    let mut option = json!({"optionId":text(value,"optionId").map(str::trim),"label":text(value,"label").map(str::trim)});
    if let Some(description) = text(value, "description") {
        option["description"] = json!(description.trim());
    }
    if let Some(edit) = present(value, "edit") {
        copy_fields(&mut option, edit, &["geometry", "content"]);
        return Ok(option);
    }

    if let Some(operations) = present(value, "operations") {
        option["operations"] = operations.clone();
        return Ok(option);
    }
    Err(invalid(
        "建议选项必须是合法的 Protobuf JSON 几何或正文操作。",
    ))
}

fn suggestion_error(error: ToolError) -> ToolResult {
    let (code, message) = match error.status {
        Some(401 | 403) => ("FORBIDDEN", "建议的冻结来源或 Agent 授权已失效。"),
        Some(413) => ("TOO_LARGE", "建议内容超过单次提交限制。"),
        Some(500..=599) => ("UNAVAILABLE", "本机白板服务暂时无法接收建议。"),
        Some(_) => ("INVALID_ARGUMENT", "建议与当前冻结来源或支持的操作不匹配。"),
        None if error.code == "INVALID_ARGUMENT" => (
            "INVALID_ARGUMENT",
            "建议选项必须是合法的 Protobuf JSON 几何或正文操作。",
        ),
        None if error.code == "TOO_LARGE" => {
            let message = if error.message.contains("请求") || error.message.contains("提交") {
                "建议内容超过单次提交限制。"
            } else {
                "建议确认超出可返回大小。"
            };
            ("TOO_LARGE", message)
        }
        None => return Err(error),
    };
    Ok(structured_error(code, message, Value::Null))
}

fn suggest(ctx: &mut Context, board_id: &str, args: &Value) -> ToolResult {
    let command = command_id(args)?;
    let source = argument(
        args,
        "sourceId",
        "请使用用户从白板备注附加到对话所提供的审阅来源 sourceId。",
    )?;
    let observation = action_text(args)?;
    let options = args["options"]
        .as_array()
        .ok_or_else(|| invalid("请提供两个到四个候选方案。"))?;
    let options = options
        .iter()
        .map(suggestion_option)
        .collect::<Result<Vec<_>, _>>()?;
    let request = json!({"boardId":board_id,"commandId":command,"sourceId":source,"observation":observation,"options":options});
    let response = match ctx.agent_rpc_budgeted(
        "BoardSuggestionService/SubmitBoardSuggestion",
        request,
        SUGGESTION_REQUEST_LIMIT,
        SUGGESTION_LIMIT,
    ) {
        Ok(response) => response,
        Err(error) => return suggestion_error(error),
    };
    if present(&response, "suggestion").is_none() {
        return Ok(structured_error(
            "UNAVAILABLE",
            "白板未返回建议确认。",
            Value::Null,
        ));
    }

    let mut value = reply(response);
    value["isError"] = json!(false);
    Ok(value)
}

pub(super) fn call(ctx: &mut Context, board_id: &str, args: &Value, action: &str) -> ToolResult {
    match action {
        "preview" => preview(ctx, board_id, args),
        "choose" => choose(ctx, board_id, args),
        "withdraw" => withdraw(ctx, board_id, args),
        _ => suggest(ctx, board_id, args),
    }
}

#[cfg(test)]
mod tests;
