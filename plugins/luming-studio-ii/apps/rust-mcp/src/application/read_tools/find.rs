use super::data::Snapshot;
use super::exact::{Args, OVERVIEW_BYTES};
use super::page::{self, Page};
use super::{
    Context, ToolError, ToolResult, clip, content, data, error, invalid, markup, number, regions,
    rows, selected_fields, text,
};
use serde_json::{Value, json};
use std::collections::HashSet;

const SEARCH_BYTES: usize = 8 * 1024;

fn candidates<'a>(snapshot: &'a Snapshot, args: &Args) -> Result<Vec<&'a Value>, ToolError> {
    let scope = regions::rect_scope(args.value("rect"));
    let all = snapshot.objects();
    let range: HashSet<_> = regions::select(all, &scope)
        .objects
        .into_iter()
        .map(|object| text(object, "objectId"))
        .collect();
    let parent = args
        .opt("parentId")
        .map(|id| in_parent(snapshot, id))
        .transpose()?;
    let ids = args.ids("ids");
    let kind = args.opt("type");
    let has_rect = !args.value("rect").is_null();

    Ok(all
        .iter()
        .filter(|object| {
            let id = text(object, "objectId");
            let right_kind = kind.is_none_or(|kind| kind == text(object, "kind"));
            let only_requested = ids.is_empty() || ids.contains(&id);
            let inside_rect = !has_rect || range.contains(id);
            let inside_parent = parent.as_ref().is_none_or(|scope| scope.contains(id));
            right_kind && only_requested && inside_rect && inside_parent
        })
        .collect())
}

fn in_parent<'a>(snapshot: &'a Snapshot, id: &str) -> Result<HashSet<&'a str>, ToolError> {
    let object = snapshot
        .object(id)
        .ok_or_else(|| error("NOT_FOUND", "找不到目标分区或父对象。"))?;
    if object["kind"] == "section" {
        let scope = json!({"kind": "section", "sectionId": id});
        let ids: HashSet<_> = regions::select(snapshot.objects(), &scope)
            .objects
            .iter()
            .map(|object| text(object, "objectId").to_owned())
            .collect();
        return Ok(snapshot
            .objects()
            .iter()
            .map(|object| text(object, "objectId"))
            .filter(|candidate| *candidate != id && ids.contains(*candidate))
            .collect());
    }

    Ok(snapshot
        .objects()
        .iter()
        .filter(|object| object["parentId"] == id)
        .map(|object| text(object, "objectId"))
        .collect())
}

fn clipped(value: &str, limit: usize) -> String {
    let prefix = clip(value, limit);
    if prefix.len() < value.len() {
        return format!("{prefix}…");
    }

    prefix.to_owned()
}

fn summary_item(object: &Value) -> Value {
    let mut result = json!({
        "id": object["objectId"], "type": object["kind"],
        "label": clipped(text(object, "label"), 96), "locked": object["locked"] == true,
    });
    let geometry = &object["geometry"];
    if !geometry.is_null() {
        result["bounds"] = json!({
            "x": number(geometry, "x"), "y": number(geometry, "y"), "w": number(geometry, "width"),
            "h": number(geometry, "height"), "rotation": number(geometry, "rotation"),
        });
    }
    if let Some(fields) = result.as_object_mut() {
        fields.extend(selected_fields(
            object,
            &["geometryVersion", "payloadVersion", "parentId", "groupId"],
        ));
    }

    result
}

fn suffix_at(input: &str, units: usize) -> &str {
    let mut consumed = 0;
    for (byte, scalar) in input.char_indices() {
        consumed += scalar.len_utf16();
        if consumed > units {
            return &input[byte..];
        }
    }

    ""
}

fn snippet(raw: &str, query: &str) -> Option<String> {
    let text = markup::normalize(raw);
    let lower = text.to_lowercase();
    let index = lower.find(query)?;
    let start = lower[..index].encode_utf16().count().saturating_sub(24);
    let excerpt = suffix_at(&text, start);
    let prefix = if start == 0 { "" } else { "…" };
    Some(clipped(&format!("{prefix}{excerpt}"), 128))
}

struct Source {
    text: String,
    location: Option<Value>,
}

impl Source {
    fn plain(text: String) -> Self {
        Self {
            text,
            location: None,
        }
    }

    fn unit(text: String, location: Value) -> Self {
        Self {
            text,
            location: Some(location),
        }
    }
}

fn cell_value(cell: &Value) -> Option<String> {
    if let Some(value) = cell["text"].as_str() {
        return Some(markup::visible_rich(value));
    }

    if let Some(value) = cell["number"].as_f64() {
        return Some(super::json_text::number(value));
    }

    cell.get("boolValue").map(Value::to_string)
}

fn cell_source(cell: &Value, row: Option<&Value>, column: Option<&Value>) -> Option<Source> {
    let text = cell_value(cell)?;
    let mut location = serde_json::Map::new();
    if let Some(id) = row {
        location.insert("rowId".to_owned(), id.clone());
    }
    if let Some(id) = column {
        location.insert("columnId".to_owned(), id.clone());
    }

    Some(Source::unit(text, Value::Object(location)))
}

fn table_sources(table: &Value) -> Vec<Source> {
    let grid = &table["grid"];
    let row_ids = rows(grid, "rowIds");
    let column_ids = rows(grid, "columnIds");
    let mut sources = Vec::new();
    for (row, record) in rows(grid, "rows").iter().enumerate() {
        for (column, cell) in rows(record, "cells").iter().enumerate() {
            sources.extend(cell_source(cell, row_ids.get(row), column_ids.get(column)));
        }
    }

    sources
}

fn payload_sources(payload: &Value) -> Vec<Source> {
    let body = data::BODIES
        .iter()
        .find(|body| payload.get(**body).is_some())
        .copied();
    match body {
        Some("text") => vec![Source::plain(markup::visible_rich(text(
            &payload["text"],
            "text",
        )))],
        Some("svg") => vec![Source::plain(
            markup::visible_markup(text(&payload["svg"], "source"), true).0,
        )],
        Some("document") => content::flatten_blocks(rows(&payload["document"], "blocks"))
            .into_iter()
            .map(|block| {
                Source::unit(
                    markup::rich_value(&block["content"], false, 0),
                    json!({"blockId": block["blockId"]}),
                )
            })
            .collect(),
        Some("todo") => rows(&payload["todo"], "items")
            .iter()
            .map(|item| {
                Source::unit(
                    text(item, "text").to_owned(),
                    json!({"itemId": item["itemId"]}),
                )
            })
            .collect(),
        Some("table") => table_sources(&payload["table"]),
        _ => Vec::new(),
    }
}

fn matching_rows(object: &Value, payload: Option<&Value>, query: &str) -> Vec<Value> {
    let header = summary_item(object);
    let label = snippet(&markup::visible_rich(text(object, "label")), query);
    let mut found = Vec::new();
    if let Some(label) = &label {
        let mut row = header.clone();
        row["snippet"] = json!(label);
        found.push(row);
    }
    let sources = payload.map(payload_sources).unwrap_or_default();
    for source in sources {
        if label.is_some() && source.location.is_none() {
            continue;
        }
        if let Some(snippet) = snippet(&source.text, query) {
            let mut row = header.clone();
            row["snippet"] = json!(snippet);
            if let Some(location) = source.location
                && let Some(fields) = row.as_object_mut()
            {
                fields.extend(selected_fields(
                    &location,
                    &["blockId", "itemId", "rowId", "columnId"],
                ));
            }
            found.push(row);
        }
    }

    found
}

struct Search<'a> {
    page: Page,
    snapshot: &'a Snapshot,
    matches: Vec<Value>,
    query: String,
}

impl Search<'_> {
    fn response(&self, position: Option<(usize, usize)>) -> Value {
        let mut response = json!({"artifact": self.snapshot.summary(), "items": self.matches});
        if let Some((offset, inner)) = position {
            response["nextCursor"] = json!(self.page.next(self.page.offset + offset, inner));
        }

        response
    }

    fn push(&mut self, row: Value, index: usize, inner: usize) -> Result<Option<Value>, ToolError> {
        if index == 0 && inner < self.page.inner {
            return Ok(None);
        }
        let continuation = (index, inner);
        let limited = self.matches.len() >= self.page.limit;
        self.matches.push(row);
        if limited || self.response(Some(continuation)).to_string().len() > self.page.bytes {
            self.matches.pop();
            if self.matches.is_empty() {
                return Err(error("TOO_LARGE", "单条搜索结果超过返回限制。"));
            }
            return Ok(Some(self.response(Some(continuation))));
        }

        Ok(None)
    }

    fn batch(
        &mut self,
        ctx: &mut Context,
        batch: &[&Value],
        start: usize,
    ) -> Result<Option<Value>, ToolError> {
        let payloads = data::stored_payloads(
            ctx,
            self.snapshot,
            batch,
            Some(&self.snapshot.revision),
            true,
        )?;
        for (index, object) in batch.iter().enumerate() {
            let payload = payloads.get(text(object, "objectId"));
            let matches = matching_rows(object, payload, &self.query);
            for (inner, row) in matches.into_iter().enumerate() {
                if let Some(response) = self.push(row, start + index, inner)? {
                    return Ok(Some(response));
                }
            }
        }

        Ok(None)
    }
}

fn search(ctx: &mut Context, snapshot: &Snapshot, args: &Args, objects: &[&Value]) -> ToolResult {
    let query = markup::normalize(args.opt("query").unwrap_or_default()).to_lowercase();
    if query.is_empty() {
        return Err(invalid("请输入要查找的文字。"));
    }
    let page = args.page(&snapshot.revision, SEARCH_BYTES)?;
    if page.offset > objects.len() || (page.offset == objects.len() && page.inner != 0) {
        return Err(error("INVALID_CURSOR", "搜索游标超过当前结果范围。"));
    }
    let page_end = objects.len().min(page.offset + 40);
    let scoped = &objects[page.offset..page_end];
    let mut search = Search {
        page,
        snapshot,
        matches: Vec::new(),
        query,
    };
    for (index, batch) in scoped.chunks(5).enumerate() {
        if let Some(response) = search.batch(ctx, batch, index * 5)? {
            return Ok(response);
        }
    }

    let continuation = (page_end < objects.len()).then_some((scoped.len(), 0));
    Ok(search.response(continuation))
}

pub(super) fn read(ctx: &mut Context, snapshot: &Snapshot, args: &Args) -> ToolResult {
    let objects = candidates(snapshot, args)?;
    if args.mode() == "search" {
        return search(ctx, snapshot, args, &objects);
    }

    let items: Vec<_> = objects.into_iter().map(summary_item).collect();
    let base = json!({"artifact": snapshot.summary()});
    page::row_page(
        &items,
        "items",
        &selected_fields(&base, &["artifact"]),
        &args.page(&snapshot.revision, OVERVIEW_BYTES)?,
    )
}
