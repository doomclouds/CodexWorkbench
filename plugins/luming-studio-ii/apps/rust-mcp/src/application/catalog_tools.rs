mod artifacts;
mod folders;
mod html;
mod input;
mod projects;

use super::{Context, ToolError, ToolResult, reply};
use input::Input;
use serde_json::{Map, Value};

pub(crate) fn call(name: &str, args: &Value, ctx: &mut Context) -> ToolResult {
    match name {
        "artifact_list" | "artifact_tag_list" => artifacts::call(name, args, ctx),
        "project_catalog" | "project_sync" | "purpose_manage" | "tag_manage" => {
            projects::call(name, args, ctx)
        }
        "folder_list" | "folder_manage" => folders::call(name, args, ctx),
        "html_page_read" | "html_page_manage" => html::call(name, args, ctx),
        _ => Err(invalid("不支持此目录工具。")),
    }
}

fn invalid(message: &str) -> ToolError {
    ToolError::new("INVALID_ARGUMENT", message)
}

fn unavailable(message: &str) -> ToolError {
    ToolError::new("UNAVAILABLE", message)
}

fn required<'a>(source: &'a Value, field: &str, message: &str) -> Result<&'a Value, ToolError> {
    source
        .get(field)
        .filter(|value| !value.is_null())
        .ok_or_else(|| unavailable(message))
}

fn rows<'a>(source: &'a Value, field: &str) -> &'a [Value] {
    source
        .get(field)
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or_default()
}

fn copy_fields(target: &mut Value, source: &Value, keys: &[&str]) {
    if let Some(target) = target.as_object_mut() {
        target.extend(keys.iter().filter_map(|key| {
            source
                .get(*key)
                .map(|value| ((*key).to_owned(), value.clone()))
        }));
    }
}

fn select(source: &Value, keys: &[&str]) -> Value {
    let mut selected = Value::Object(Map::new());
    copy_fields(&mut selected, source, keys);
    selected
}

use artifacts::describe_html_page;

fn iso_date(value: &Value) -> ToolResult {
    let millis = value.as_i64().or_else(|| value.as_str()?.parse().ok());
    let date = millis
        .and_then(chrono::DateTime::from_timestamp_millis)
        .ok_or_else(|| unavailable("本机白板服务暂时不可用，请重新连接。"))?;
    Ok(Value::String(
        date.to_rfc3339_opts(chrono::SecondsFormat::Millis, true),
    ))
}

#[cfg(test)]
mod tests;

pub(super) fn normalize_for_schema(name: &str, args: &Value) -> Option<Value> {
    input::normalize_for_schema(name, args)
}
