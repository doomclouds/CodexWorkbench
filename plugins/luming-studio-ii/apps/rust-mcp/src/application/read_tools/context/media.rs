use super::{Context, Location, Payloads, ToolError, missing, text};
use crate::application::read_tools::lexical_id;
use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::{Value, json};

const IMAGE_BYTES: usize = 640 * 1024;
const NO_REPRESENTATION: &str = "notStoredForScope";
const NARROWER: &str = "用更小的对象或分区范围重新请求 preview。";
const REUSE: &str = "可尝试读取同一对象的保存态 preview，或使用用户提供的原图。";

pub(super) enum Visual {
    Image {
        block: Value,
        origin: &'static str,
        object: Option<String>,
    },
    Missing(Value),
}

fn unavailable(rep: &str, reason: &str, next: Option<&str>) -> Visual {
    Visual::Missing(missing(rep, reason, next))
}

fn png(bytes: &[u8]) -> bool {
    if !bytes.starts_with(&[137, 80, 78, 71, 13, 10, 26, 10]) || bytes.len() < 24 {
        return false;
    }
    let width = u32::from_be_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
    let height = u32::from_be_bytes([bytes[20], bytes[21], bytes[22], bytes[23]]);
    width > 0 && height > 0 && u64::from(width) * u64::from(height) <= 16_000_000
}

fn image_type(bytes: &[u8]) -> Option<&'static str> {
    if png(bytes) {
        return Some("image/png");
    }
    if bytes.starts_with(&[255, 216, 255]) {
        return Some("image/jpeg");
    }
    if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        return Some("image/webp");
    }
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return Some("image/gif");
    }

    None
}

fn block(content: String, mime_type: &str) -> Value {
    json!({"type": "image", "mimeType": mime_type, "data": content})
}

fn file_preview(file: &Value, revision: &str, board: bool) -> Option<Visual> {
    if file["revision"] != revision || file["mimeType"] != "image/png" {
        return None;
    }
    let raw = file["content"].as_str()?;
    let bytes = STANDARD.decode(raw).ok()?;
    if bytes.len() > IMAGE_BYTES || !png(&bytes) {
        return None;
    }
    let origin = if board {
        "savedBoard"
    } else {
        "savedSelection"
    };

    Some(Visual::Image {
        block: block(raw.to_owned(), "image/png"),
        origin,
        object: None,
    })
}

pub(super) fn preview(
    ctx: &mut Context,
    location: &Location,
    revision: &str,
    objects: &[&Value],
) -> Result<Visual, ToolError> {
    if !location.focus.is_null() {
        return Ok(unavailable(
            "preview",
            "contentUnitPreviewUnavailable",
            Some("在白板界面定位同一备注，再取得该内容单元的画面。"),
        ));
    }
    if objects.is_empty() || objects.len() > 48 {
        let reason = if objects.is_empty() {
            "noRenderableObjects"
        } else {
            "sizeLimit"
        };
        return Ok(unavailable("preview", reason, Some(NARROWER)));
    }

    let whole = location.scope["kind"] == "board";
    let mut request = json!({"boardId": location.board, "format": "BOARD_EXPORT_FORMAT_PNG"});
    if whole {
        request["whole"] = json!({});
    } else {
        let objects: Vec<_> = objects
            .iter()
            .map(|object| text(object, "objectId"))
            .collect();
        request["selection"] = json!({"objectIds": objects});
    }
    let route = if location.revision.is_some() {
        request["revision"] = json!(revision);
        "BoardHistoryService/ExportBoardVersion"
    } else {
        request["expectedRevision"] = json!(revision);
        "WhiteboardService/ExportBoard"
    };
    let response = ctx.rpc_bounded(route, request, 2 * 1024 * 1024)?;
    if let Some(image) = file_preview(&response["file"], revision, whole) {
        return Ok(image);
    }

    Ok(preview_failure(&response))
}

fn preview_failure(response: &Value) -> Visual {
    if response.get("browserPng").is_some() {
        return unavailable(
            "preview",
            "browserRequired",
            Some("在同一白板的对应保存版本中选中目标后导出 PNG。"),
        );
    }
    let oversized = response["rejected"]["reason"] == "BOARD_EXPORT_REJECTION_REASON_TOO_LARGE";
    let reason = if response.get("stale").is_some() {
        "revisionChanged"
    } else if oversized {
        "sizeLimit"
    } else {
        "previewUnavailable"
    };

    unavailable("preview", reason, Some(NARROWER))
}

fn candidate(payloads: &Payloads) -> Option<(&str, &str, &'static str)> {
    for (id, payload) in &payloads.values {
        if let Some(image) = payload.get("image") {
            return Some((id, text(image, "src"), "originalImage"));
        }
        if let Some(video) = payload.get("video") {
            return Some((id, text(video, "poster"), "savedVideoPoster"));
        }
    }

    None
}

fn valid_asset(board: &str, src: &str) -> bool {
    let Some(path) = src.strip_prefix("/studio-archive-assets/") else {
        return false;
    };
    let Some((owner, asset)) = path.split_once('/') else {
        return false;
    };

    owner == board && lexical_id(board) && lexical_id(asset)
}

fn rejected_image(id: &str, reason: &str) -> Visual {
    let mut item = missing("image", reason, Some(REUSE));
    item["objectId"] = json!(id);
    Visual::Missing(item)
}

pub(super) fn image(
    ctx: &mut Context,
    board: &str,
    payloads: &Payloads,
) -> Result<Visual, ToolError> {
    let Some((id, src, origin)) = candidate(payloads) else {
        return Ok(unavailable("image", NO_REPRESENTATION, None));
    };
    if !valid_asset(board, src) {
        return Ok(rejected_image(id, "noLocalImage"));
    }

    let (bytes, mime) = match ctx.get(src, IMAGE_BYTES) {
        Ok(asset) => asset,
        Err(error) if error.status.is_some() => {
            return Ok(rejected_image(id, "assetUnavailable"));
        }
        Err(error) => return Err(error),
    };
    let declared = mime
        .as_deref()
        .map(|value| value.split(';').next().unwrap_or_default().trim());
    if let Some(mime_type) = image_type(&bytes).filter(|value| Some(*value) == declared) {
        return Ok(Visual::Image {
            block: block(STANDARD.encode(bytes), mime_type),
            origin,
            object: Some(id.to_owned()),
        });
    }

    Ok(rejected_image(id, "unsupportedImage"))
}
