mod archive;
mod export;
mod feedback;
mod manage;
mod share;

use super::{Context, ToolError, ToolResult, reply};
use serde_json::{Value, json};

pub(crate) fn call(name: &str, args: &Value, ctx: &mut Context) -> ToolResult {
    match name {
        "artifact_manage" => manage::call(args, ctx),
        "artifact_feedback" => feedback::call(args, ctx),
        "artifact_share" => share::call(args, ctx),
        "artifact_export" => export::call(args, ctx),
        _ => Err(invalid("未知白板管理工具。")),
    }
}

fn invalid(message: impl Into<String>) -> ToolError {
    ToolError::new("INVALID_ARGUMENT", message)
}

fn unavailable(message: impl Into<String>) -> ToolError {
    ToolError::new("UNAVAILABLE", message)
}

fn file_error(_: ToolError) -> ToolError {
    unavailable("本机白板服务暂时不可用，请重新连接。")
}

fn text<'a>(value: &'a Value, key: &str) -> Option<&'a str> {
    value.get(key)?.as_str()
}

fn list<'a>(value: &'a Value, key: &str) -> &'a [Value] {
    value
        .get(key)
        .and_then(Value::as_array)
        .map_or(&[], Vec::as_slice)
}

fn present<'a>(value: &'a Value, key: &str) -> Option<&'a Value> {
    value.get(key).filter(|item| !item.is_null())
}

fn check_alias<'a>(
    first: Option<&'a str>,
    second: Option<&'a str>,
    message: &str,
) -> Result<Option<&'a str>, ToolError> {
    let first = first.map(str::trim);
    let second = second.map(str::trim);
    if first.zip(second).is_some_and(|(left, right)| left != right) {
        return Err(invalid(message));
    }

    Ok(first.or(second))
}

fn alias<'a>(
    value: &'a Value,
    first: &str,
    second: &str,
    missing: &str,
) -> Result<&'a str, ToolError> {
    check_alias(
        text(value, first),
        text(value, second),
        "新旧字段不能指定两个不同的 ID。",
    )?
    .ok_or_else(|| invalid(missing))
}

fn board_id(value: &Value) -> Result<&str, ToolError> {
    alias(value, "boardId", "artifactId", "请指定白板 artifactId。")
}

fn command_id(value: &Value) -> Result<&str, ToolError> {
    alias(
        value,
        "commandId",
        "operationId",
        "请提供稳定的 operationId，重试时使用同一 ID。",
    )
}

fn version(value: &Value, key: &str) -> Result<Option<String>, ToolError> {
    let Some(value) = present(value, key) else {
        return Ok(None);
    };

    let potential = value.as_u64().or_else(|| value.as_str()?.parse().ok());
    potential
        .map(|number| Some(number.to_string()))
        .ok_or_else(|| invalid("版本超出服务支持的整数范围。"))
}

fn set(target: &mut Value, key: &str, value: Option<&Value>) {
    if let Some(value) = value {
        target[key] = value.clone();
    }
}

fn copy_fields(target: &mut Value, source: &Value, fields: &[&str]) {
    for key in fields {
        set(target, key, present(source, key));
    }
}

fn opt_str(value: &Value, key: &str, default: &str) -> Value {
    Value::String(text(value, key).unwrap_or(default).to_owned())
}

fn opt_bool(value: &Value, key: &str) -> Value {
    Value::Bool(value.get(key).and_then(Value::as_bool).unwrap_or(false))
}

fn enum_suffix<'a>(value: &'a Value, prefix: &str) -> &'a str {
    value
        .as_str()
        .and_then(|name| name.strip_prefix(prefix))
        .unwrap_or("")
}

fn structured_error(code: &str, message: &str, fields: Value) -> Value {
    let mut error = json!({"code":code,"message":message});
    if let Some(fields) = fields.as_object() {
        for (key, value) in fields {
            error[key] = value.clone();
        }
    }

    envelope(error, json!([]))
}

fn envelope(error: Value, content: Value) -> Value {
    json!({"content":content,"isError":true,"structuredContent":{"ok":false,"error":error}})
}

fn failure(code: &str, message: &str, details: Value) -> Value {
    let mut value = envelope(
        json!({"code":code,"message":message}),
        json!([{"type":"text","text":message}]),
    );
    if !details.is_null() {
        value["structuredContent"]["data"] = details;
    }

    value
}

fn validate_fields(args: &Value, allowed: &[&str], label: &str) -> Result<(), ToolError> {
    if let Some(fields) = args.as_object()
        && let Some((key, _)) = fields
            .iter()
            .find(|(key, item)| !item.is_null() && !allowed.contains(&key.as_str()))
    {
        return Err(invalid(format!("{label}{key}。")));
    }

    Ok(())
}
