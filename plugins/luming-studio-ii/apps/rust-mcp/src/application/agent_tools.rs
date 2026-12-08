mod activity;
mod edit;
mod lifecycle;
mod suggestions;

use super::{Context, ToolError, ToolResult};
pub(crate) use lifecycle::ActivityState;
use serde_json::{Value, json};

pub(crate) fn call(name: &str, args: &Value, ctx: &mut Context) -> ToolResult {
    match name {
        "artifact_activity" => tool_response(activity::perform(args, ctx), false),
        "artifact_apply" => edit::apply(args, ctx),
        "artifact_suggest" => suggestions::suggest(args, ctx),
        _ => Err(ToolError::new("INVALID_ARGUMENT", "未知 Agent 工具。")),
    }
}

pub(crate) fn read_receipt(args: &Value, ctx: &mut Context) -> Result<Value, ToolError> {
    edit::read_receipt(args, ctx)
}

pub(crate) fn with_read(
    board_id: &str,
    ctx: &mut Context,
    operation: impl FnOnce(&mut Context) -> ToolResult,
) -> ToolResult {
    activity::with_read(board_id, ctx, operation)
}

pub(crate) fn disconnect(ctx: &mut Context) {
    if ctx.activity_state().close() {
        activity::disconnect(ctx);
    }
}

fn tool_response(result: Result<Value, ToolError>, explicit_status: bool) -> ToolResult {
    let data = match result {
        Ok(value) => value,
        Err(error) => return Ok(failure(error)),
    };
    let mut response = json!({"content": [], "structuredContent": {"ok": true, "data": data}});
    if explicit_status {
        response["isError"] = Value::Bool(false);
    }

    Ok(response)
}

fn failure(error: ToolError) -> Value {
    json!({
        "content": [],
        "isError": true,
        "structuredContent": {
            "ok": false,
            "error": {"code": error.code, "message": error.message}
        }
    })
}

fn input_error(message: &str) -> ToolError {
    ToolError::new("INVALID_ARGUMENT", message)
}

fn unavailable(message: &str) -> ToolError {
    ToolError::new("UNAVAILABLE", message)
}

fn too_large(message: &str) -> ToolError {
    ToolError::new("TOO_LARGE", message)
}

fn is_identifier(value: &str, extended: bool) -> bool {
    let max = if extended { 160 } else { 128 };
    let length = 1..=max;
    length.contains(&value.len())
        && value.bytes().all(|byte| {
            byte.is_ascii_alphanumeric()
                || matches!(byte, b'_' | b'-')
                || (extended && matches!(byte, b'.' | b':'))
        })
}

fn id_field(args: &Value, field: &str, extended: bool) -> Option<String> {
    args.get(field)?
        .as_str()
        .filter(|value| is_identifier(value, extended))
        .map(str::to_owned)
}

fn expected_fields(args: &Value, fields: &[&str]) -> bool {
    args.as_object()
        .is_some_and(|map| map.keys().all(|key| fields.contains(&key.as_str())))
}

fn bounded_text(value: &Value, min: usize, max: usize) -> Option<&str> {
    let text = value.as_str()?.trim_matches(js_whitespace);
    let length = text.encode_utf16().count();
    (min..=max).contains(&length).then_some(text)
}

fn js_whitespace(character: char) -> bool {
    matches!(
        character,
        '\u{9}'..='\u{d}'
            | '\u{20}'
            | '\u{a0}'
            | '\u{1680}'
            | '\u{2000}'..='\u{200a}'
            | '\u{2028}'
            | '\u{2029}'
            | '\u{202f}'
            | '\u{205f}'
            | '\u{3000}'
            | '\u{feff}'
    )
}

fn edit_fields(value: &Value) -> bool {
    let Some(fields) = value.as_object() else {
        return false;
    };
    fields.len() == 1
        && fields
            .iter()
            .all(|(name, value)| valid_edit_field(name, value))
}

fn valid_edit_field(name: &str, value: &Value) -> bool {
    matches!(name, "geometry" | "content") && value.is_object()
}

fn byte_length(value: &Value) -> usize {
    value.to_string().len()
}
