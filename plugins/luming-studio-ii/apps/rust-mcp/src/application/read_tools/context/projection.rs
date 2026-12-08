use super::super::{clip, data, markup, number, rows, selected_fields, text};
use serde_json::{Value, json};

pub(super) struct Parts {
    pub(super) text: Option<String>,
    pub(super) saved_markup: bool,
    pub(super) truncated: bool,
    pub(super) structure: Option<Value>,
}

impl Parts {
    fn new(text: Option<String>, structure: Option<Value>) -> Self {
        Self {
            text,
            structure,
            saved_markup: false,
            truncated: false,
        }
    }

    fn plain(text: String, structure: Value) -> Self {
        Self::new(Some(text), Some(structure))
    }

    fn structure(value: Value) -> Self {
        Self::new(None, Some(value))
    }

    fn capped(mut self) -> Self {
        if let Some(text) = &mut self.text {
            let length = clip(text, 2_400).len();
            self.truncated |= length < text.len();
            text.truncate(length);
        }

        self
    }
}

pub(super) struct Source {
    pub(super) content: String,
    pub(super) revision: Option<Value>,
    pub(super) truncated: bool,
}

pub(super) fn label(object: &Value) -> &str {
    let label = clip(text(object, "label"), 160);
    if label.is_empty() {
        return text(object, "objectId");
    }

    label
}

fn geometry(geometry: &Value) -> Value {
    json!({
        "x": number(geometry, "x"), "y": number(geometry, "y"),
        "width": number(geometry, "width"), "height": number(geometry, "height"),
        "rotation": number(geometry, "rotation"),
    })
}

fn enum_index(value: &Value, prefix: &str, values: &[&str]) -> usize {
    if let Some(index) = value.as_u64().and_then(|index| usize::try_from(index).ok()) {
        return index;
    }

    value
        .as_str()
        .and_then(|value| value.strip_prefix(prefix))
        .and_then(|suffix| values.iter().position(|key| *key == suffix))
        .unwrap_or_default()
}

fn relation(endpoint: &Value, objects: &[Value]) -> Value {
    let mut result = json!({});
    if let Some(attachment) = endpoint.get("attachment") {
        let target = text(attachment, "objectId");
        result["target"] = json!(target);
        if let Some(object) = objects.iter().find(|object| object["objectId"] == target) {
            result["label"] = json!(label(object));
        }
        result["port"] = json!(enum_index(
            &attachment["port"],
            "CONNECTOR_PORT_",
            &["UNSPECIFIED", "TOP", "BOTTOM", "LEFT", "RIGHT"],
        ));
    }
    if let Some(point) = endpoint.get("point") {
        result["point"] = json!({"x": number(point, "x"), "y": number(point, "y")});
    }

    result
}

fn connector(connector: &Value, objects: &[Value]) -> Value {
    let heads = ["UNSPECIFIED", "NONE", "ARROW", "CIRCLE"];
    json!({
        "start": relation(&connector["start"], objects), "end": relation(&connector["end"], objects),
        "startHead": enum_index(&connector["startHead"], "CONNECTOR_HEAD_", &heads),
        "endHead": enum_index(&connector["endHead"], "CONNECTOR_HEAD_", &heads),
    })
}

pub(super) fn object(object: &Value, objects: &[Value]) -> Value {
    let mut result = json!({
        "id": object["objectId"], "kind": object["kind"],
        "label": clip(text(object, "label"), 160), "locked": object["locked"] == true,
    });
    if let Some(fields) = result.as_object_mut() {
        fields.extend(selected_fields(
            object,
            &["parentId", "groupId", "geometryVersion", "payloadVersion"],
        ));
    }
    if let Some(bounds) = object.get("geometry") {
        result["bounds"] = geometry(bounds);
    }
    if let Some(shape) = object.get("shape") {
        result["outline"] = json!(text(shape, "outline"));
    }
    if let Some(section) = object.get("section") {
        result["transparent"] = json!(section["transparent"] == true);
    }
    if let Some(detail) = object.get("connector") {
        result["connector"] = connector(detail, objects);
    }

    result
}

fn ordered_blocks(blocks: &[Value], focus: &Value) -> Vec<Value> {
    let allowed = focus["document"]["blockIds"].as_array();
    let mut pending: Vec<_> = blocks.iter().rev().map(|block| (block, 0)).collect();
    let mut excerpts = Vec::new();
    let mut visited = 0;
    while let Some((block, depth)) = pending.pop() {
        visited += 1;
        if excerpts.len() == 24 || visited > 2_000 {
            break;
        }
        if depth >= 12 {
            continue;
        }
        let id = &block["blockId"];
        if allowed.is_none_or(|ids| ids.contains(id)) {
            excerpts.push(excerpt(block, depth));
        }
        pending.extend(
            rows(block, "children")
                .iter()
                .rev()
                .map(|child| (child, depth + 1)),
        );
    }

    excerpts
}

fn excerpt(block: &Value, depth: usize) -> Value {
    let body = markup::rich_value(&block["content"], true, 0);
    let kind = clip(text(block, "type"), 160);
    let mut excerpt =
        json!({"id": block["blockId"], "type": kind, "depth": depth, "text": clip(&body, 240)});
    if kind == "checkListItem" {
        excerpt["checked"] = json!(block["props"]["checked"] == true);
    }

    excerpt
}

fn checkbox(checked: bool, text: &str) -> String {
    let mark = if checked { 'x' } else { ' ' };
    format!("- [{mark}] {text}")
}

fn document_text(block: &Value) -> Option<String> {
    let content = text(block, "text");
    if content.is_empty() {
        return None;
    }
    if let Some(checked) = block["checked"].as_bool() {
        return Some(checkbox(checked, content));
    }
    let marker = match text(block, "type") {
        "heading" => "## ",
        "bulletListItem" => "- ",
        "numberedListItem" => "1. ",
        _ => "",
    };

    Some(format!("{marker}{content}"))
}

fn document(document: &Value, focus: &Value) -> Parts {
    let outline = ordered_blocks(rows(document, "blocks"), focus);
    let content = outline
        .iter()
        .filter_map(document_text)
        .collect::<Vec<_>>()
        .join("\n");
    Parts::plain(
        content,
        json!({"title": clip(text(document, "title"), 160), "blocks": outline}),
    )
}

fn todo(todo: &Value, focus: &Value) -> Parts {
    let selector = focus["todoItemId"].as_str();
    let scoped: Vec<_> = rows(todo, "items")
        .iter()
        .filter(|item| selector.is_none_or(|id| item["itemId"] == id))
        .collect();
    let mut rendered = Vec::new();
    let mut lines = Vec::new();
    for item in scoped.iter().take(24) {
        let title = clip(text(item, "text"), 160);
        let checked = item["checked"] == true;
        rendered.push(json!({"id": item["itemId"], "text": title, "checked": checked}));
        lines.push(checkbox(checked, title));
    }

    Parts::plain(
        lines.join("\n"),
        json!({
            "title": clip(text(todo, "title"), 160), "items": rendered, "count": scoped.len(),
        }),
    )
}

fn plain_cell(cell: &Value) -> Value {
    if let Some(text) = cell["text"].as_str() {
        return json!(clip(text, 160));
    }
    if let Some(value) = cell.get("number").or_else(|| cell.get("boolValue")) {
        return value.clone();
    }

    Value::Null
}

fn cell_text(value: &Value) -> String {
    if value.is_null() {
        return String::new();
    }
    if let Some(text) = value.as_str() {
        return text.replace('\n', " ");
    }
    if let Some(number) = value.as_f64() {
        return super::super::json_text::number(number);
    }

    value.to_string()
}

fn table(table: &Value) -> Parts {
    let grid = &table["grid"];
    let rows_all = rows(grid, "rows");
    let matrix: Vec<Vec<_>> = rows_all
        .iter()
        .take(12)
        .map(|row| rows(row, "cells").iter().take(12).map(plain_cell).collect())
        .collect();
    let table_text = if matrix.is_empty() {
        table["text"].as_str().map(str::to_owned)
    } else {
        Some(
            matrix
                .iter()
                .map(|row| row.iter().map(cell_text).collect::<Vec<_>>().join(" | "))
                .collect::<Vec<_>>()
                .join("\n"),
        )
    };
    let mut structure = json!({
        "rows": matrix, "rowCount": rows_all.len(), "columnCount": rows(grid, "columnIds").len(),
    });
    if !grid.is_null() {
        for key in ["rowIds", "columnIds"] {
            let ids = rows(grid, key);
            structure[key] = json!(&ids[..ids.len().min(12)]);
        }
    }
    if let Some(head) = grid.get("head") {
        structure["head"] = head.clone();
    }

    Parts::new(table_text, Some(structure))
}

fn styled_text(payload: &Value) -> Parts {
    let mut style = selected_fields(
        payload,
        &["color", "fontFamily", "fontSize", "bold", "italic"],
    );
    if let Some(family) = payload["fontFamily"].as_str() {
        style.insert("fontFamily".to_owned(), json!(clip(family, 160)));
    }

    Parts::plain(text(payload, "text").to_owned(), Value::Object(style))
}

fn svg_parts(payload: &Value, revision: Option<Value>, focus: &Value, include_text: bool) -> Parts {
    let source = text(payload, "source");
    let mut structure = json!({"hasSource": true});
    if let Some(revision) = revision {
        structure["sourceRevision"] = revision;
    }
    let mut parts = Parts::structure(structure);
    parts.saved_markup = true;
    if include_text && focus.is_null() && !source.is_empty() {
        let (visible, truncated) = markup::visible_markup(source, false);
        parts.text = Some(visible);
        parts.truncated = truncated;
    }

    parts
}

fn saved_source(payload: &Value, focus: &Value) -> Option<Source> {
    if !focus.is_null() {
        return None;
    }
    let source = payload.get("svg").map(|payload| text(payload, "source"))?;
    let content = clip(source, 6_000);
    Some(Source {
        content: content.to_owned(),
        revision: payload.get("payloadVersion").cloned(),
        truncated: content.len() < source.len(),
    })
}

fn link(payload: &Value) -> Parts {
    let mut structure = json!({});
    if let Some(href) = payload["href"].as_str() {
        structure["href"] = json!(clip(href, 1_024));
    }

    Parts::structure(structure)
}

fn project(payload: &Value, focus: &Value, include_text: bool) -> Parts {
    let key = data::BODIES
        .iter()
        .find(|key| payload.get(**key).is_some())
        .copied()
        .unwrap_or_default();
    let body = &payload[key];
    match key {
        "text" => styled_text(body),
        "document" => document(body, focus),
        "todo" => todo(body, focus),
        "table" => table(body),
        "svg" => svg_parts(
            body,
            payload.get("payloadVersion").cloned(),
            focus,
            include_text,
        ),
        "image" => Parts::structure(Value::Object(selected_fields(
            body,
            &["naturalSize", "crop"],
        ))),
        "video" => Parts::structure(json!({"hasPoster": !text(body, "poster").is_empty()})),
        "link" => link(body),
        "sticker" => Parts::structure(json!({"stickerId": text(body, "stickerId")})),
        "ink" => Parts::structure(json!({"points": rows(body, "points").len()})),
        "extension" => Parts::structure(json!({"schemaId": text(body, "schemaId")})),
        _ => Parts::new(None, None),
    }
}

pub(super) fn payload(
    payload: &Value,
    focus: &Value,
    include_text: bool,
) -> (Parts, Option<Source>) {
    (
        project(payload, focus, include_text).capped(),
        saved_source(payload, focus),
    )
}
