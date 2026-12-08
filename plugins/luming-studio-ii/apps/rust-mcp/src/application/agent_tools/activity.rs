use super::super::{Context, ToolError, ToolResult};
use super::{
    bounded_text, expected_fields, id_field, input_error, is_identifier, too_large, unavailable,
};
use serde_json::{Value, json};

const ROUTE: &str = "BoardRoomService/ChangeAgentActivity";
const MAX_BYTES: usize = 32 * 1024;
const COORDINATE_LIMIT: f64 = 10_000_000.0;
const MAX_SAFE_INTEGER: u64 = 9_007_199_254_740_991;
const INVALID_ACTION: &str = "请按所选动作填写工作区范围、阶段与代次。";

struct Identity {
    board_id: String,
    task_id: String,
}

pub(super) fn perform(args: &Value, ctx: &mut Context) -> Result<Value, ToolError> {
    let identity = identity(args)?;
    let name = args["action"]
        .as_str()
        .ok_or_else(|| input_error(INVALID_ACTION))?;
    let action = request_action(name, args)?;
    if name == "begin" && !ctx.activity_state().join() {
        return Err(unavailable("白板工作区服务暂时不可用。"));
    }
    let request = json!({
        "boardId": identity.board_id,
        "taskId": identity.task_id,
        "agentId": ctx.agent_id(),
        (name): action
    });
    let result = ctx
        .agent_rpc_bounded(ROUTE, request, MAX_BYTES)
        .map_err(activity_failure)?;

    present(&identity, ctx.agent_id(), &result)
}

fn identity(args: &Value) -> Result<Identity, ToolError> {
    let invalid = || input_error(INVALID_ACTION);
    let board_id = id_field(args, "boardId", false).ok_or_else(invalid)?;
    let task_id = id_field(args, "taskId", true).ok_or_else(invalid)?;

    Ok(Identity { board_id, task_id })
}

fn request_action(name: &str, args: &Value) -> Result<Value, ToolError> {
    let fields: &[_] = match name {
        "begin" => &["scope", "label", "previousGeneration"],
        "update" => &["generation", "phase", "activeObjectIds"],
        "end" => &["generation"],
        "status" => &[],
        _ => return Err(input_error(INVALID_ACTION)),
    };
    let fields: Vec<_> = ["action", "boardId", "taskId"]
        .into_iter()
        .chain(fields.iter().copied())
        .collect();
    if !expected_fields(args, &fields) {
        return Err(input_error(INVALID_ACTION));
    }

    match name {
        "begin" => begin(args),
        "update" => update(args),
        "end" => Ok(json!({"generation": generation(args)?})),
        _ => Ok(json!({})),
    }
}

fn begin(args: &Value) -> Result<Value, ToolError> {
    let invalid = || input_error(INVALID_ACTION);
    let label = match args.get("label") {
        Some(value) => bounded_text(value, 1, 80).ok_or_else(invalid)?,
        None => "白板工作区",
    };
    let scope = begin_scope(&args["scope"])?;
    let mut result = json!({"scope": scope, "label": label});
    if args.get("previousGeneration").is_some() {
        let previous = id_field(args, "previousGeneration", true).ok_or_else(invalid)?;
        result["previousGeneration"] = json!(previous);
    }

    Ok(result)
}

fn begin_scope(scope: &Value) -> Result<Value, ToolError> {
    if expected_fields(scope, &["objectIds"]) && valid_ids(&scope["objectIds"], 1) {
        return Ok(json!({"objects": {"objectIds": scope["objectIds"]}}));
    }
    let bounds = &scope["bounds"];
    if expected_fields(scope, &["bounds"]) && valid_bounds(bounds) {
        return Ok(json!({"area": bounds}));
    }

    Err(input_error(INVALID_ACTION))
}

fn valid_ids(ids: &Value, minimum: usize) -> bool {
    ids.as_array()
        .filter(|ids| (minimum..=32).contains(&ids.len()))
        .is_some_and(|ids| {
            ids.iter()
                .all(|id| id.as_str().is_some_and(|value| is_identifier(value, true)))
        })
}

fn valid_bounds(bounds: &Value) -> bool {
    let fields = ["x", "y", "width", "height"];
    expected_fields(bounds, &fields)
        && ["x", "y"]
            .iter()
            .all(|name| valid_coordinate(&bounds[*name]))
        && ["width", "height"]
            .iter()
            .all(|name| valid_length(&bounds[*name]))
}

fn valid_coordinate(value: &Value) -> bool {
    value
        .as_f64()
        .is_some_and(|value| (-COORDINATE_LIMIT..=COORDINATE_LIMIT).contains(&value))
}

fn valid_length(value: &Value) -> bool {
    value
        .as_f64()
        .is_some_and(|value| value > 0.0 && value <= COORDINATE_LIMIT)
}

fn generation(args: &Value) -> Result<String, ToolError> {
    id_field(args, "generation", true).ok_or_else(|| input_error(INVALID_ACTION))
}

fn update(args: &Value) -> Result<Value, ToolError> {
    let generation = generation(args)?;
    let phase = match args["phase"].as_str() {
        Some("preparing") => "AGENT_ACTIVITY_PHASE_PREPARING",
        Some("writing") => "AGENT_ACTIVITY_PHASE_WRITING",
        Some("verifying") => "AGENT_ACTIVITY_PHASE_VERIFYING",
        _ => return Err(input_error(INVALID_ACTION)),
    };
    let active_ids = &args["activeObjectIds"];
    if !valid_ids(active_ids, 0) {
        return Err(input_error(INVALID_ACTION));
    }

    Ok(json!({"generation": generation, "phase": phase, "activeObjectIds": active_ids}))
}

fn present(identity: &Identity, agent_id: &str, result: &Value) -> Result<Value, ToolError> {
    if let Some(workspace) = result.get("workspace") {
        return present_workspace(identity, agent_id, workspace);
    }
    if let Some(ended) = result.get("ended") {
        return present_ended(identity, ended);
    }
    if let Some(error) = rejection(result["rejected"].as_str()) {
        return Err(error);
    }

    Err(unavailable("白板工作区服务没有返回有效状态。"))
}

fn present_workspace(
    identity: &Identity,
    agent_id: &str,
    workspace: &Value,
) -> Result<Value, ToolError> {
    let invalid = || unavailable("白板工作区结果无法核对。");
    if workspace["agentId"] != agent_id || workspace["taskId"] != identity.task_id {
        return Err(invalid());
    }
    let generation = id_field(workspace, "generation", true).ok_or_else(invalid)?;
    let expires_at = expiry(&workspace["expiresAtUnixMs"]).ok_or_else(invalid)?;
    let phase = match workspace["phase"].as_str() {
        Some("AGENT_ACTIVITY_PHASE_PREPARING") => "preparing",
        Some("AGENT_ACTIVITY_PHASE_WRITING") => "writing",
        Some("AGENT_ACTIVITY_PHASE_VERIFYING") => "verifying",
        _ => return Err(invalid()),
    };

    Ok(json!({
        "boardId": identity.board_id,
        "taskId": identity.task_id,
        "generation": generation,
        "expiresAtUnixMs": expires_at,
        "status": "active",
        "phase": phase
    }))
}

fn expiry(value: &Value) -> Option<u64> {
    value
        .as_u64()
        .or_else(|| value.as_str()?.parse().ok())
        .filter(|number| (1..=MAX_SAFE_INTEGER).contains(number))
}

fn present_ended(identity: &Identity, ended: &Value) -> Result<Value, ToolError> {
    let invalid = || unavailable("白板工作区服务没有返回有效状态。");
    let generation = id_field(ended, "generation", true).ok_or_else(invalid)?;
    let reason = match ended["reason"].as_str() {
        Some("AGENT_ACTIVITY_END_REASON_COMPLETED") => "completed",
        Some("AGENT_ACTIVITY_END_REASON_RELEASED") => "released",
        Some("AGENT_ACTIVITY_END_REASON_EXPIRED") => "expired",
        _ => return Err(invalid()),
    };

    Ok(json!({
        "boardId": identity.board_id,
        "taskId": identity.task_id,
        "generation": generation,
        "status": "ended",
        "reason": reason
    }))
}

fn rejection(reason: Option<&str>) -> Option<ToolError> {
    let (code, message) = match reason? {
        "AGENT_ACTIVITY_REJECTION_INVALID" => ("INVALID_ARGUMENT", "工作区范围或当前焦点无效。"),
        "AGENT_ACTIVITY_REJECTION_OVERLAP" => {
            ("WORKSPACE_OVERLAP", "范围与另一个 Agent 的活跃工作区重叠。")
        }
        "AGENT_ACTIVITY_REJECTION_CAPACITY" => {
            ("WORKSPACE_CAPACITY", "当前白板的 Agent 工作区已满。")
        }
        "AGENT_ACTIVITY_REJECTION_NOT_FOUND" => {
            ("WORKSPACE_NOT_FOUND", "没有找到当前任务的工作区。")
        }
        "AGENT_ACTIVITY_REJECTION_GENERATION_CHANGED" => {
            ("GENERATION_CHANGED", "工作区代次已变化，请先查询状态。")
        }
        "AGENT_ACTIVITY_REJECTION_WORKSPACE_RELEASED" => {
            ("WORKSPACE_RELEASED", "所有者已结束此任务的工作区。")
        }
        _ => return None,
    };

    Some(ToolError::new(code, message))
}

fn activity_failure(error: ToolError) -> ToolError {
    match error.status {
        Some(401 | 403 | 404) => {
            ToolError::new("FORBIDDEN", "当前 Agent 没有访问此白板工作区的权限。")
        }
        Some(413) => too_large("工作区请求超过体积限制。"),
        Some(status) if status >= 500 => unavailable("白板工作区服务暂时不可用。"),
        Some(_) => input_error("工作区请求无效。"),
        None if error.code == "TOO_LARGE" => too_large("工作区结果超过体积限制。"),
        None => unavailable("白板工作区服务暂时不可用。"),
    }
}

pub(super) fn with_read(
    board_id: &str,
    ctx: &mut Context,
    operation: impl FnOnce(&mut Context) -> ToolResult,
) -> ToolResult {
    let activity_id = ctx.allocate_id();
    if !ctx.activity_state().register_read(&activity_id) {
        return operation(ctx);
    }
    let observation = Observation {
        context: ctx.clone(),
        board_id: board_id.to_owned(),
        activity_id: activity_id.clone(),
    };
    ctx.background(move || observation.run());
    let result = operation(ctx);
    ctx.activity_state().read_finished(&activity_id);

    result
}

struct Observation {
    context: Context,
    board_id: String,
    activity_id: String,
}

impl Observation {
    fn run(mut self) {
        if self.context.activity_state().closing() || !self.publish(true) {
            return;
        }
        if self
            .context
            .activity_state()
            .wait_for_read(&self.activity_id)
        {
            self.publish(false);
        }
    }

    fn publish(&mut self, reading: bool) -> bool {
        publish_read(
            &self.board_id,
            &self.activity_id,
            reading,
            &mut self.context,
        )
    }
}

impl Drop for Observation {
    fn drop(&mut self) {
        self.context
            .activity_state()
            .unregister_read(&self.activity_id);
    }
}

pub(super) fn disconnect(ctx: &mut Context) {
    let request = json!({"agentId": ctx.agent_id(), "disconnect": {}});
    if let Err(error) = ctx.agent_rpc_observation(ROUTE, request, MAX_BYTES) {
        ctx.report_error(&error);
    }
}

fn publish_read(board_id: &str, activity_id: &str, reading: bool, ctx: &mut Context) -> bool {
    let request = json!({
        "boardId": board_id,
        "agentId": ctx.agent_id(),
        "readPresence": {"activityId": activity_id, "reading": reading}
    });
    match ctx.agent_rpc_observation(ROUTE, request, MAX_BYTES) {
        Ok(_) => true,
        Err(error) => {
            if error.status.is_none() {
                ctx.report_error(&error);
            }

            false
        }
    }
}

#[cfg(test)]
mod tests;
