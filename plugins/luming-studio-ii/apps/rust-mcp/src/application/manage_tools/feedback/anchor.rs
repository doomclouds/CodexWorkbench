use super::super::{Context, ToolError, copy_fields, invalid, list, present, set, text, version};
use serde_json::{Value, json};
use std::collections::HashSet;

fn number(value: &Value, key: &str) -> Option<f64> {
    value.get(key).and_then(Value::as_f64)
}

fn normalized(anchor: &Value) -> Result<(f64, f64), ToolError> {
    let u = number(anchor, "u").or(number(anchor, "x")).unwrap_or(0.5);
    let v = number(anchor, "v").or(number(anchor, "y")).unwrap_or(0.5);
    if !(0.0..=1.0).contains(&u) || !(0.0..=1.0).contains(&v) {
        return Err(invalid("请指定对象内有效的 u/v 相对位置。"));
    }
    Ok((u, v))
}

fn content(anchor: &Value) -> Result<Option<Value>, ToolError> {
    match text(anchor, "coordinateSpace") {
        Some("document") => {
            let block_ids = anchor["blockIds"]
                .as_array()
                .ok_or_else(|| invalid("文档备注需要 blockIds。"))?;
            let ids: Vec<_> = block_ids
                .iter()
                .filter_map(Value::as_str)
                .map(str::trim)
                .collect();
            Ok(Some(json!({"document":{"blockIds":ids}})))
        }
        Some("todo") => {
            let item_id = text(anchor, "itemId").ok_or_else(|| invalid("待办备注需要 itemId。"))?;
            Ok(Some(json!({"todoItemId":item_id.trim()})))
        }
        _ => Ok(None),
    }
}

fn ids(anchor: &Value) -> Vec<&str> {
    list(anchor, "elementIds")
        .iter()
        .filter_map(Value::as_str)
        .map(str::trim)
        .collect()
}

fn object_id(anchor: &Value) -> Result<Option<&str>, ToolError> {
    let mut candidates: Vec<&str> = ["objectId", "regionId"]
        .into_iter()
        .filter_map(|key| text(anchor, key))
        .map(str::trim)
        .collect();
    candidates.extend(ids(anchor));
    let object_id = candidates.first().copied();
    if candidates.iter().any(|id| Some(*id) != object_id) {
        return Err(invalid(
            "备注只能定位一个对象。多个对象可先创建建议的审阅来源。",
        ));
    }
    Ok(object_id)
}

fn scene(ctx: &mut Context, board_id: &str) -> Result<Value, ToolError> {
    let result = ctx.rpc(
        "WhiteboardService/GetBoardScene",
        json!({"boardId":board_id}),
    )?;
    Ok(result.get("scene").cloned().unwrap_or(Value::Null))
}

fn object<'a>(scene: &'a Value, object_id: &str) -> Option<&'a Value> {
    list(scene, "objects")
        .iter()
        .find(|item| text(item, "objectId") == Some(object_id))
}

fn group_point(anchor: &Value, primary: Option<&Value>) -> Result<(f64, f64), ToolError> {
    if text(anchor, "coordinateSpace").is_some_and(|coordinate| coordinate != "element") {
        return Ok((
            number(anchor, "x").unwrap_or(0.0),
            number(anchor, "y").unwrap_or(0.0),
        ));
    }
    let geometry = primary
        .and_then(|object| present(object, "geometry"))
        .ok_or_else(|| invalid("缺少分组首个对象的位置，请重新读取选区。"))?;
    let (u, v) = normalized(anchor)?;
    let width = number(geometry, "width").unwrap_or(0.0);
    let height = number(geometry, "height").unwrap_or(0.0);
    let horizontal = (u - 0.5) * width;
    let vertical = (v - 0.5) * height;
    let (sin, cos) = number(geometry, "rotation")
        .unwrap_or(0.0)
        .to_radians()
        .sin_cos();
    let x = number(geometry, "x").unwrap_or(0.0) + width / 2.0 + horizontal * cos - vertical * sin;
    let y = number(geometry, "y").unwrap_or(0.0) + height / 2.0 + horizontal * sin + vertical * cos;

    Ok((x, y))
}

fn group_entry(scene: &Value, versions: &Value, object_id: &str) -> Result<Value, ToolError> {
    let source = object(scene, object_id).ok_or_else(|| invalid("选区包含无法读取的对象。"))?;
    let observed =
        text(source, "geometryVersion").ok_or_else(|| invalid("选区包含无法读取的对象。"))?;
    let geometry = version(versions, object_id)?.unwrap_or_else(|| observed.to_owned());
    let mut entry = json!({"objectId":object_id,"geometryVersion":geometry});
    set(
        &mut entry,
        "payloadVersion",
        present(source, "payloadVersion"),
    );
    Ok(entry)
}

fn group(
    ctx: &mut Context,
    board_id: &str,
    anchor: &Value,
    versions: &Value,
) -> Result<Value, ToolError> {
    let scene = scene(ctx, board_id)?;
    let expected = version(anchor, "expectedBoardRevision")?
        .or_else(|| text(&scene, "boardRevision").map(str::to_owned));
    let object_ids = ids(anchor);
    let unique = object_ids.iter().copied().collect::<HashSet<_>>();
    let Some(expected) = expected.filter(|_| unique.len() == object_ids.len()) else {
        return Err(invalid("无法核对选区版次，或选区存在重复对象。"));
    };
    let objects = object_ids
        .iter()
        .map(|id| group_entry(&scene, versions, id))
        .collect::<Result<Vec<_>, _>>()?;
    let primary = object_ids.first().and_then(|id| object(&scene, id));
    let (x, y) = group_point(anchor, primary)?;
    let mut selection =
        json!({"point":{"x":x,"y":y},"objects":objects,"expectedBoardRevision":expected});
    if let Some((width, height)) = number(anchor, "width").zip(number(anchor, "height")) {
        selection["bounds"] = json!({"x":number(anchor,"x").unwrap_or(x),"y":number(anchor,"y").unwrap_or(y),"width":width,"height":height});
    }

    Ok(json!({"selection":selection}))
}

fn object_point(
    ctx: &mut Context,
    board_id: &str,
    object_id: &str,
    anchor: &Value,
    versions: &Value,
    content: Option<Value>,
) -> Result<Value, ToolError> {
    let geometry = match version(anchor, "geometryVersion")? {
        Some(geometry) => Some(geometry),
        None => version(versions, object_id)?,
    };
    let payload = match version(anchor, "payloadVersion")? {
        Some(payload) => Some(payload),
        None => version(anchor, "sourceVersion")?,
    };
    let needs_observation = geometry.is_none() || (content.is_some() && payload.is_none());
    let scene = if needs_observation {
        Some(scene(ctx, board_id)?)
    } else {
        None
    };
    let observed = scene.as_ref().and_then(|scene| object(scene, object_id));
    let (u, v) = normalized(anchor)?;
    let geometry = geometry
        .or_else(|| {
            observed
                .and_then(|value| text(value, "geometryVersion"))
                .map(str::to_owned)
        })
        .ok_or_else(|| invalid("无法确认对象的几何版本。请先读取目标对象。"))?;
    let mut point = json!({"u":u,"v":v,"objectId":object_id,"geometryVersion":geometry});
    let Some(content) = content else {
        return Ok(json!({"objectPoint":point}));
    };
    point["payloadVersion"] = json!(
        payload
            .or_else(|| observed
                .and_then(|value| text(value, "payloadVersion"))
                .map(str::to_owned))
            .ok_or_else(|| invalid("无法确认备注对应的正文版本。请先读取源内容。"))?
    );
    copy_fields(&mut point, &content, &["document", "todoItemId"]);
    Ok(json!({"contentPoint":point}))
}

fn board_point(anchor: &Value) -> Value {
    json!({"boardPoint":{"x":number(anchor,"x").unwrap_or(0.0),"y":number(anchor,"y").unwrap_or(0.0)}})
}

pub(super) fn target(
    ctx: &mut Context,
    board_id: &str,
    anchor: &Value,
    versions: &Value,
) -> Result<Value, ToolError> {
    let content = content(anchor)?;
    let coordinate = text(anchor, "coordinateSpace");
    let grouped = list(anchor, "elementIds").len() > 1;
    if coordinate == Some("selection") || (grouped && content.is_none()) {
        return group(ctx, board_id, anchor, versions);
    }
    if coordinate == Some("board") {
        return Ok(board_point(anchor));
    }
    if let Some(id) = object_id(anchor)? {
        return object_point(ctx, board_id, id, anchor, versions, content);
    }
    if content.is_some() || coordinate == Some("element") {
        return Err(invalid("对象备注需要稳定对象 ID。"));
    }
    Ok(board_point(anchor))
}

#[cfg(test)]
mod tests;
