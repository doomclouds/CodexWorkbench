mod content;
mod context;
mod data;
mod exact;
mod find;
mod json_text;
mod markup;
mod page;
mod regions;

use super::{Context, ToolError, ToolResult, reply};
use serde_json::{Map, Value};

type Object = Map<String, Value>;

pub(crate) fn call(name: &str, args: &Value, ctx: &mut Context) -> ToolResult {
    match name {
        "artifact_context" => context::run(args, ctx),
        "artifact_read" => exact::run(args, ctx).map(reply),
        _ => Err(error("INVALID_ARGUMENT", "读取工具名称无效。")),
    }
}

fn error(code: &'static str, message: impl Into<String>) -> ToolError {
    ToolError::new(code, message)
}

fn invalid(message: &'static str) -> ToolError {
    error("INVALID_ARGUMENT", message)
}

fn text<'a>(value: &'a Value, field: &str) -> &'a str {
    value[field].as_str().unwrap_or_default()
}

fn rows<'a>(value: &'a Value, field: &str) -> &'a [Value] {
    value[field]
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or_default()
}

fn number(value: &Value, field: &str) -> f64 {
    value[field].as_f64().unwrap_or_default()
}

fn lexical_id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 128
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-'))
}

fn selected_fields(value: &Value, keys: &[&str]) -> Object {
    keys.iter()
        .filter_map(|key| {
            value
                .get(key)
                .map(|value| ((*key).to_owned(), value.clone()))
        })
        .collect()
}

fn decimal(value: &str) -> Option<u64> {
    if value.len() > 1 && value.starts_with('0') {
        return None;
    }
    if value.is_empty() || !value.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }

    value.parse().ok()
}

fn revision(value: &Value) -> Result<Option<String>, ToolError> {
    if value.is_null() {
        return Ok(None);
    }
    let number = if let Some(value) = value.as_str() {
        decimal(value.strip_prefix("revision-").unwrap_or(value))
    } else {
        value
            .as_u64()
            .filter(|value| *value <= page::MAX_SAFE_INTEGER)
    };
    number
        .map(|value| Some(value.to_string()))
        .ok_or_else(|| invalid("版本超出服务支持的整数范围。"))
}

fn clip(text: &str, max: usize) -> &str {
    let mut size = 0;
    for (byte, scalar) in text.char_indices() {
        size += scalar.len_utf16();
        if size > max {
            return &text[..byte];
        }
    }

    text
}

#[cfg(test)]
mod tests;
