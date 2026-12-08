use super::{
    Context, ToolError, ToolResult, board_id, command_id, copy_fields, enum_suffix, envelope,
    invalid, list, opt_bool, present, reply, text, unavailable, version,
};
use serde_json::{Value, json};

const GET: &str = "BoardSharingService/GetBoardSharing";
const UPDATE: &str = "BoardSharingService/UpdateBoardSharing";
const RECEIPT: &str = "BoardSharingService/GetBoardSharingReceipt";

fn validate_action(args: &Value, action: &str) -> Result<(), ToolError> {
    let allowed: &[&str] = match action {
        "status" | "reset" => &["role"],
        "start" => &["access", "role"],
        "link" => &["role", "on"],
        "role" | "restore" => &["role", "memberId"],
        "remove" | "forget" => &["memberId"],
        _ => &[],
    };
    for key in ["access", "role", "on", "memberId"] {
        if present(args, key).is_some() && !allowed.contains(&key) {
            return Err(invalid(format!("所选动作不接受参数 {key}。")));
        }
    }
    if text(args, "role") == Some("all") && action != "reset" {
        return Err(invalid("只有重置邀请时可以指定全部角色。"));
    }
    Ok(())
}

fn guest(role: Option<&str>) -> Result<&'static str, ToolError> {
    match role {
        Some("editor") => Ok("SHARING_ROLE_EDITOR"),
        Some("commenter") => Ok("SHARING_ROLE_COMMENTER"),
        Some("viewer") => Ok("SHARING_ROLE_VIEWER"),
        _ => Err(invalid("请选择 editor、commenter 或 viewer 角色。")),
    }
}

fn member(args: &Value) -> Result<&str, ToolError> {
    text(args, "memberId").ok_or_else(|| invalid("请填写成员 ID。"))
}

fn operation(args: &Value, action: &str) -> Result<Value, ToolError> {
    let role = text(args, "role");
    match action {
        "start" => {
            let scope = if text(args, "access") == Some("lan") {
                "SHARING_SCOPE_LAN"
            } else {
                "SHARING_SCOPE_LOCAL"
            };
            Ok(json!({"setScope":{"scope":scope}}))
        }
        "stop" => Ok(json!({"stop":{}})),
        "link" => {
            let on = args["on"]
                .as_bool()
                .ok_or_else(|| invalid("请填写 on 以启用或关闭邀请链接。"))?;
            let role = guest(role)?;
            Ok(json!({"setInvitation":{"role":role,"enabled":on}}))
        }
        "reset" => {
            let role = if let Some(role) = role.filter(|role| *role != "all") {
                guest(Some(role))?
            } else {
                "SHARING_ROLE_UNSPECIFIED"
            };
            Ok(json!({"resetInvitation":{"role":role}}))
        }
        "role" => Ok(json!({"changeMemberRole":{"actorId":member(args)?,"role":guest(role)?}})),
        "restore" => Ok(json!({"restoreMember":{"actorId":member(args)?,"role":guest(role)?}})),
        "remove" => Ok(json!({"removeMember":{"actorId":member(args)?}})),
        "forget" => Ok(json!({"forgetMember":{"actorId":member(args)?}})),
        _ => Err(invalid("此动作不修改分享设置。")),
    }
}

fn role(value: &Value) -> Option<&'static str> {
    match enum_suffix(value, "SHARING_ROLE_") {
        "OWNER" => Some("owner"),
        "EDITOR" => Some("editor"),
        "COMMENTER" => Some("commenter"),
        "VIEWER" => Some("viewer"),
        _ => None,
    }
}

fn add_role(target: &mut Value, value: &Value) {
    if let Some(role) = role(value) {
        target["role"] = json!(role);
    }
}

fn show_link(value: &Value) -> Value {
    let mut data = json!({"enabled":opt_bool(value,"enabled")});
    add_role(&mut data, &value["role"]);
    data
}

fn show_member(value: &Value) -> Value {
    let mut data = json!({"id":value["actorId"],"name":value["name"],"removed":opt_bool(value,"removed"),"active":opt_bool(value,"active")});
    add_role(&mut data, &value["role"]);
    copy_fields(&mut data, value, &["online", "lastSeenAtMillis"]);
    data
}

fn listener_failure(value: &Value) -> Option<Value> {
    if role(&value["role"]) != Some("owner") || value["enabled"].as_bool() != Some(true) {
        return None;
    }
    let (code, message) = match enum_suffix(&value["listenerFailure"], "SHARING_LISTENER_FAILURE_")
    {
        "PORT_IN_USE" => ("portInUse", "原分享端口被占用。"),
        "ADDRESS_UNAVAILABLE" => ("addressUnavailable", "原分享地址当前不可用。"),
        "PERMISSION_DENIED" => ("permissionDenied", "系统拒绝绑定原分享端口。"),
        "STARTUP_FAILED" => ("startupFailed", "分享监听暂时无法启动。"),
        _ => return None,
    };
    Some(
        json!({"code":code,"message":format!("{message} 排除故障后，用相同 access 执行 start 重试。")}),
    )
}

fn invitation(value: &Value, requested: Option<&str>) -> Option<Value> {
    let requested = requested?;
    let link = list(value, "links")
        .iter()
        .find(|link| role(&link["role"]) == Some(requested))?;
    let url = text(link, "url").filter(|url| !url.is_empty())?;
    (link["enabled"].as_bool() == Some(true)).then(|| json!({"role":requested,"url":url}))
}

fn state(value: &Value, requested: Option<&str>) -> Value {
    let mut data = json!({"artifactId":value["boardId"],"boardId":value["boardId"],
        "enabled":opt_bool(value,"enabled"),"version":value["version"],"canEdit":opt_bool(value,"canEdit"),"canComment":opt_bool(value,"canComment"),
        "links":list(value,"links").iter().map(show_link).collect::<Vec<_>>(),
        "members":list(value,"members").iter().map(show_member).collect::<Vec<_>>()});
    add_role(&mut data, &value["role"]);
    let access = match enum_suffix(&value["scope"], "SHARING_SCOPE_") {
        "LOCAL" => Some("local"),
        "LAN" => Some("lan"),
        _ => None,
    };
    if let Some(access) = access {
        data["access"] = json!(access);
    }
    if let Some(invitation) = invitation(value, requested) {
        data["invitation"] = invitation;
    }
    if let Some(failure) = listener_failure(value) {
        data["listenerFailure"] = failure;
    }
    data
}

fn read_state(ctx: &mut Context, board_id: &str) -> Result<Value, ToolError> {
    let value = ctx.rpc(GET, json!({"boardId":board_id}))?;
    let sharing = &value["sharing"];
    if text(sharing, "boardId") != Some(board_id) || text(sharing, "version").is_none() {
        return Err(unavailable("本机分享服务返回的状态不完整。"));
    }
    Ok(sharing.clone())
}

fn validated(
    receipt: Option<&Value>,
    board_id: &str,
    command_id: &str,
) -> Result<Option<Value>, ToolError> {
    let Some(receipt) = receipt else {
        return Ok(None);
    };
    let complete =
        text(&receipt["applied"], "version").is_some() || present(receipt, "rejected").is_some();
    let matches = text(receipt, "boardId") == Some(board_id)
        && text(receipt, "commandId") == Some(command_id);
    if !complete || !matches {
        return Err(unavailable("本机分享服务返回的回执与请求不匹配。"));
    }
    Ok(Some(receipt.clone()))
}

fn read_receipt(
    ctx: &mut Context,
    board_id: &str,
    command_id: &str,
) -> Result<Option<Value>, ToolError> {
    let value = ctx.rpc(RECEIPT, json!({"boardId":board_id,"commandId":command_id}))?;
    validated(present(&value, "receipt"), board_id, command_id)
}

fn submit(
    ctx: &mut Context,
    request: Value,
    board_id: &str,
    command_id: &str,
) -> Result<Option<Value>, ToolError> {
    let response = ctx
        .rpc(UPDATE, request)
        .and_then(|value| validated(present(&value, "receipt"), board_id, command_id));
    match response {
        Ok(Some(receipt)) => return Ok(Some(receipt)),
        Err(error)
            if ["INVALID_ARGUMENT", "FORBIDDEN", "NOT_FOUND", "CONFLICT"]
                .contains(&error.code.as_str()) =>
        {
            return Err(error);
        }
        _ => {}
    }
    Ok(read_receipt(ctx, board_id, command_id).ok().flatten())
}

fn failure(code: &str, message: &str, details: Value) -> Value {
    envelope(
        json!({"code":code,"message":message,"details":details}),
        json!([{"type":"text","text":message}]),
    )
}

fn rejection(value: &Value, details: Value) -> Value {
    let (code, message) = match enum_suffix(&value["reason"], "SHARING_REJECTION_REASON_") {
        "FORBIDDEN" => ("FORBIDDEN", "只有白板所有者可以更改分享设置。"),
        "VERSION_CHANGED" => ("CONFLICT", "分享配置已变化，请重新读取状态后操作。"),
        "COMMAND_ID_REUSE" => ("COMMAND_ID_REUSE", "此命令 ID 已用于不同的分享请求。"),
        "INVALID_COMMAND" => ("INVALID_ARGUMENT", "当前分享状态不允许此操作。"),
        "LAN_UNAVAILABLE" => ("LAN_UNAVAILABLE", "分享监听当前无法启动。"),
        "INVITATION_UNAVAILABLE" => ("INVITATION_UNAVAILABLE", "邀请当前不可用。"),
        "NAME_TAKEN" => ("NAME_TAKEN", "成员名称已被使用。"),
        "MEMBER_UNAVAILABLE" => ("MEMBER_UNAVAILABLE", "成员记录当前不可用。"),
        "ROLE_DISABLED" => ("ROLE_DISABLED", "请先启用目标角色的邀请链接。"),
        _ => ("UNAVAILABLE", "本机分享服务拒绝了此次操作。"),
    };
    failure(code, message, details)
}

fn show_applied(mut details: Value, receipt: &Value) -> Value {
    details["version"] = receipt["applied"]["version"].clone();
    details["state"] = json!("applied");
    details
}

fn receipt_call(ctx: &mut Context, board_id: &str, command_id: &str) -> ToolResult {
    let receipt = read_receipt(ctx, board_id, command_id)?;
    let details = json!({"boardId":board_id,"commandId":command_id,"recorded":receipt.is_some()});
    let Some(receipt) = receipt else {
        return Ok(reply(details));
    };
    if let Some(rejected) = present(&receipt, "rejected") {
        return Ok(rejection(rejected, details));
    }

    Ok(reply(show_applied(details, &receipt)))
}

fn invitation_role<'a>(args: &'a Value, action: &str) -> Option<&'a str> {
    let asks = matches!(action, "status" | "reset" | "start");
    let enabling = action == "link" && args["on"].as_bool() == Some(true);
    if asks || enabling {
        return text(args, "role").filter(|role| *role != "all");
    }
    None
}

fn change(ctx: &mut Context, args: &Value, board_id: &str, action: &str) -> ToolResult {
    let mut request = operation(args, action)?;
    let supplied = ["commandId", "operationId"]
        .iter()
        .any(|key| present(args, key).is_some());
    let expected = version(args, "expectedVersion")?;
    let (command_id, expected) = prepare(ctx, args, board_id, supplied, expected)?;
    request["boardId"] = json!(board_id);
    request["commandId"] = json!(command_id);
    request["expectedVersion"] = json!(expected);
    let receipt = submit(ctx, request, board_id, &command_id)?;
    let details = json!({"boardId":board_id,"commandId":command_id,"expectedVersion":expected});
    let Some(receipt) = receipt else {
        return Ok(failure(
            "COMMIT_RESULT_UNKNOWN",
            "未能确认分享操作结果。请先查询回执，重试时使用同一命令 ID、原版本和参数。",
            details,
        ));
    };
    if let Some(rejected) = present(&receipt, "rejected") {
        return Ok(rejection(rejected, details));
    }

    let mut data = show_applied(details, &receipt);
    if let Ok(current) = read_state(ctx, board_id) {
        let matching = current["version"] == data["version"];
        let invite = matching.then(|| invitation_role(args, action)).flatten();
        data["sharing"] = state(&current, invite);
    }
    Ok(reply(data))
}

fn prepare(
    ctx: &mut Context,
    args: &Value,
    board_id: &str,
    supplied: bool,
    expected: Option<String>,
) -> Result<(String, String), ToolError> {
    if supplied {
        let command = command_id(args)?;
        let expected = expected
            .ok_or_else(|| invalid("提供命令 ID 时请同时填写原分享版本 expectedVersion。"))?;
        return Ok((command.to_owned(), expected));
    }
    let command = ctx.allocate_id();
    let expected = match expected {
        Some(expected) => expected,
        None => text(&read_state(ctx, board_id)?, "version")
            .unwrap_or("0")
            .to_owned(),
    };
    Ok((command, expected))
}

pub(super) fn call(args: &Value, ctx: &mut Context) -> ToolResult {
    let action = text(args, "action").unwrap_or("status");
    validate_action(args, action)?;
    let board_id = board_id(args)?;
    match action {
        "status" => {
            let sharing = read_state(ctx, board_id)?;
            Ok(reply(state(&sharing, invitation_role(args, action))))
        }
        "receipt" => receipt_call(ctx, board_id, command_id(args)?),
        _ => change(ctx, args, board_id, action),
    }
}

#[cfg(test)]
mod tests;
