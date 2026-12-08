use super::{
    Context, ToolError, ToolResult, board_id, copy_fields, enum_suffix, file_error, invalid, list,
    present, reply, set, structured_error, text, unavailable, version,
};
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};
use std::collections::HashSet;

const MAX_EXPORT_REPLY: usize = (128 * 1024 + 32) * 1024;
const INLINE_LIMIT: usize = 768 * 1024;

struct ExportFormat {
    value: &'static str,
    mime: &'static str,
    suffix: &'static str,
}

fn format(name: &str) -> Result<ExportFormat, ToolError> {
    let (value, mime, suffix) = match name {
        "html" => ("BOARD_EXPORT_FORMAT_HTML", "text/html", ".html"),
        "json" => ("BOARD_EXPORT_FORMAT_JSON", "application/json", ".json"),
        "svg" => ("BOARD_EXPORT_FORMAT_SVG", "image/svg+xml", ".svg"),
        "png" => ("BOARD_EXPORT_FORMAT_PNG", "image/png", ".png"),
        "zip" => ("BOARD_EXPORT_FORMAT_ZIP", "application/zip", ".studio.zip"),
        _ => return Err(invalid("请选择有效的导出格式。")),
    };
    Ok(ExportFormat {
        value,
        mime,
        suffix,
    })
}

fn scope(args: &Value, name: &str) -> Result<Value, ToolError> {
    if ["ids", "regionId", "rect"]
        .iter()
        .filter(|key| present(args, key).is_some())
        .count()
        > 1
    {
        return Err(invalid("导出范围只接受 ids、regionId 或 rect 中的一项。"));
    }
    let scale = args["scale"].as_f64().is_some_and(|scale| scale != 1.0);
    if name != "png" && (present(args, "rect").is_some() || scale) {
        return Err(invalid("矩形裁切和自定像素倍率仅用于 PNG 导出。"));
    }
    let mut ids: Vec<_> = list(args, "ids")
        .iter()
        .filter_map(Value::as_str)
        .map(str::trim)
        .collect();
    if let Some(region) = text(args, "regionId") {
        ids.push(region.trim());
    }
    if ids.iter().copied().collect::<HashSet<_>>().len() != ids.len() {
        return Err(invalid("选区不能包含重复的对象 ID。"));
    }
    if name == "zip" && (!ids.is_empty() || present(args, "atRevision").is_some()) {
        return Err(invalid(
            "完整 ZIP 备份适用于当前整板，可以另行导出某个历史版。",
        ));
    }
    if ids.is_empty() {
        return Ok(json!({"whole":{}}));
    }

    Ok(json!({"selection":{"objectIds":ids}}))
}

fn browser(board_id: &str, name: &str, args: &Value, plan: Option<&Value>) -> Value {
    let mut data = json!({"kind":"browserRenderRequired","artifactId":board_id,"format":name,
        "message":"这个导出需要在 Studio 白板浏览器中完成渲染，请从白板的导出入口下载文件。"});
    if let Some(plan) = plan {
        copy_fields(&mut data, plan, &["revision", "width", "height"]);
        set(&mut data, "bounds", present(args, "rect"));
    }
    reply(data)
}

fn get_revision(ctx: &mut Context, board_id: &str) -> Result<String, ToolError> {
    let value = ctx.rpc(
        "WhiteboardService/GetBoardScene",
        json!({"boardId":board_id}),
    )?;
    let scene = &value["scene"];
    if text(scene, "boardId") == Some(board_id)
        && let Some(revision) = text(scene, "boardRevision")
    {
        return Ok(revision.to_owned());
    }
    Err(unavailable("无法确认该白板已保存的版本。"))
}

fn export_error(response: &Value, args: &Value) -> Value {
    if let Some(stale) = present(response, "stale") {
        let mut fields = json!({});
        set(&mut fields, "currentRevision", present(stale, "revision"));
        return structured_error("CONFLICT", "白板已有更新，请重新读取后导出。", fields);
    }
    if present(response, "unavailable").is_some() {
        return structured_error("NOT_FOUND", "该历史版本已经不可用。", Value::Null);
    }
    let Some(rejected) = present(response, "rejected") else {
        return structured_error("UNAVAILABLE", "导出服务未返回结果。", Value::Null);
    };
    let (code, message) = match enum_suffix(&rejected["reason"], "BOARD_EXPORT_REJECTION_REASON_") {
        "INVALID_SELECTION" if present(args, "rect").is_some() => {
            ("EMPTY_CAPTURE", "指定范围内没有可绘制的白板对象。")
        }
        "INVALID_SELECTION" => ("INVALID_SELECTION", "部分对象已经失效，请重新读取选区。"),
        "UNSUPPORTED" => ("UNSUPPORTED", "当前内容和范围无法生成所选格式。"),
        "ASSET_UNAVAILABLE" => (
            "ASSET_UNAVAILABLE",
            "某些资源不可用，请核对白板中的图片、视频或图解。",
        ),
        "TOO_LARGE" => ("TOO_LARGE", "导出超出大小限制，请缩小范围。"),
        _ => ("UNAVAILABLE", "导出请求被拒绝。"),
    };

    structured_error(code, message, Value::Null)
}

fn png_dimensions(bytes: &[u8]) -> Result<(u32, u32), ToolError> {
    if !bytes.starts_with(&[137, 80, 78, 71, 13, 10, 26, 10]) {
        return Err(unavailable("导出服务未返回有效的 PNG 文件。"));
    }
    let row = bytes
        .get(16..24)
        .ok_or_else(|| unavailable("导出服务未返回有效的 PNG 文件。"))?;
    let [a, b, c, d, e, f, g, h] = row else {
        return Err(unavailable("导出服务未返回有效的 PNG 文件。"));
    };

    Ok((
        u32::from_be_bytes([*a, *b, *c, *d]),
        u32::from_be_bytes([*e, *f, *g, *h]),
    ))
}

fn safe_filename(name: &str, suffix: &str) -> bool {
    name.ends_with(suffix)
        && !name
            .chars()
            .any(|ch| ch.is_control() || "\\/:*?\"<>|".contains(ch))
}

fn deliver(
    ctx: &mut Context,
    args: &Value,
    board_id: &str,
    revision: &str,
    format: &ExportFormat,
    file: &Value,
) -> ToolResult {
    let filename = text(file, "filename").unwrap_or("");
    let content = text(file, "content").unwrap_or("");
    let valid_type = text(file, "mimeType") == Some(format.mime);
    let valid_rev = text(file, "revision").unwrap_or("0") == revision;
    let valid = valid_type && valid_rev;
    if !valid || !safe_filename(filename, format.suffix) {
        return Err(unavailable("导出回执的文件或版次不匹配。"));
    }
    let bytes = STANDARD
        .decode(content)
        .map_err(|_| unavailable("导出回执的文件或版次不匹配。"))?;
    if bytes.is_empty() {
        return Err(unavailable("导出回执的文件或版次不匹配。"));
    }
    let mut data = json!({"kind":"file","artifactId":board_id,"revision":revision,
        "filename":filename,"mimeType":format.mime,"size":bytes.len()});
    set(&mut data, "bounds", present(args, "rect"));
    if format.mime == "image/png" {
        let (width, height) = png_dimensions(&bytes)?;
        data["width"] = json!(width);
        data["height"] = json!(height);
    }
    data["downloadPath"] = json!(ctx.write_export(filename, &bytes).map_err(file_error)?);

    let mut output = reply(data);
    let selected = ["ids", "regionId", "rect"]
        .iter()
        .any(|key| present(args, key).is_some());
    let inline = selected && args["includeImage"].as_bool() != Some(false);
    if format.mime == "image/png" && inline && bytes.len() <= INLINE_LIMIT {
        output["content"] = json!([{"type":"image","mimeType":format.mime,"data":content}]);
    }
    Ok(output)
}

fn export_request(
    ctx: &mut Context,
    args: &Value,
    board_id: &str,
    name: &str,
    format: &ExportFormat,
) -> Result<(String, Value), ToolError> {
    let mut request = scope(args, name)?;
    let historical = version(args, "atRevision")?;
    let expected = version(args, "expectedRevision")?;
    if historical.is_some() && expected.is_some() {
        return Err(invalid("历史版次与当前版次检查不能同时指定。"));
    }
    let (method, field) = if historical.is_some() {
        ("BoardHistoryService/ExportBoardVersion", "revision")
    } else {
        ("WhiteboardService/ExportBoard", "expectedRevision")
    };
    let revision = match historical.or(expected) {
        Some(revision) => revision,
        None => get_revision(ctx, board_id)?,
    };
    request[field] = json!(revision);
    request["boardId"] = json!(board_id);
    request["format"] = json!(format.value);
    set(&mut request, "scale", present(args, "scale"));
    if let Some(rect) = present(args, "rect") {
        request["rectangle"] =
            json!({"x":rect["x"],"y":rect["y"],"width":rect["w"],"height":rect["h"]});
    }

    let result = ctx.rpc_bounded(method, request, MAX_EXPORT_REPLY)?;
    Ok((revision, result))
}

pub(super) fn call(args: &Value, ctx: &mut Context) -> ToolResult {
    let board_id = board_id(args)?;
    let name = text(args, "format").unwrap_or("");
    let format = format(name)?;
    if present(args, "viewId").is_some() {
        return Ok(browser(board_id, name, args, None));
    }
    let (revision, response) = export_request(ctx, args, board_id, name, &format)?;
    if let Some(file) = present(&response, "file") {
        return deliver(ctx, args, board_id, &revision, &format, file);
    }
    if let Some(plan) = present(&response, "browserPng") {
        return Ok(browser(board_id, name, args, Some(plan)));
    }
    Ok(export_error(&response, args))
}

#[cfg(test)]
mod tests;
