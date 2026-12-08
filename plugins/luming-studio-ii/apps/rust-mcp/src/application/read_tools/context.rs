mod media;
mod projection;

use super::super::agent_tools;
use super::data::{Payloads, Snapshot};
use super::{
    Context, ToolError, ToolResult, clip, data, decimal, invalid, page, regions, rows,
    selected_fields, text,
};
use serde_json::{Value, json};

const REPRESENTATIONS: &[&str] = &[
    "overview",
    "text",
    "structure",
    "preview",
    "image",
    "source",
];

pub(super) fn run(args: &Value, ctx: &mut Context) -> ToolResult {
    let source = args["sourceRef"]["boardId"]
        .as_str()
        .or(args["boardId"].as_str());
    if let Some(board) = source {
        return agent_tools::with_read(board, ctx, |ctx| read(args, ctx));
    }

    read(args, ctx)
}

struct Location {
    board: String,
    scope: Value,
    revision: Option<String>,
    refer: Value,
    focus: Value,
    point: Value,
    excerpt: String,
}

fn locate(args: &Value, ctx: &mut Context) -> Result<Location, ToolError> {
    let source = &args["sourceRef"];
    let board = args["boardId"]
        .as_str()
        .or(source["boardId"].as_str())
        .ok_or_else(|| invalid("请提供白板 ID 或备注来源引用。"))?;
    if source.is_null() {
        return Ok(Location {
            board: board.to_owned(),
            scope: canonical_scope(&args["scope"]),
            revision: args["revision"].as_str().map(str::to_owned),
            refer: Value::Null,
            focus: Value::Null,
            point: Value::Null,
            excerpt: String::new(),
        });
    }
    if source["boardId"] != board || !args["scope"].is_null() || !args["revision"].is_null() {
        return Err(invalid("备注来源使用自身的白板、目标和版次。"));
    }
    let anchor = data::frozen(ctx, board, text(source, "feedbackThreadId"), false)?;
    let scope = anchor_scope(&anchor["target"]);
    let focus = anchor_focus(&anchor["target"]["contentPoint"]);
    let point = selected_fields(&anchor["frozenPoint"], &["x", "y"]);

    Ok(Location {
        board: board.to_owned(),
        scope,
        focus,
        revision: Some(
            anchor["sourceBoardRevision"]
                .as_str()
                .unwrap_or("0")
                .to_owned(),
        ),
        refer: Value::Object(selected_fields(
            source,
            &["kind", "boardId", "feedbackThreadId"],
        )),
        point: if anchor["frozenPoint"].is_null() {
            Value::Null
        } else {
            Value::Object(point)
        },
        excerpt: clip(text(&anchor, "frozenExcerpt"), 2_400).to_owned(),
    })
}

fn canonical_scope(scope: &Value) -> Value {
    match text(scope, "kind") {
        "objects" => json!({"kind": "objects", "objectIds": scope["objectIds"]}),
        "section" => json!({"kind": "section", "sectionId": scope["sectionId"]}),
        "region" => {
            json!({"kind": "region", "bounds": selected_fields(&scope["bounds"], &["x", "y", "width", "height"])})
        }
        _ => json!({"kind": "board"}),
    }
}

fn anchor_scope(target: &Value) -> Value {
    for kind in ["objectPoint", "contentPoint"] {
        if let Some(target) = target.get(kind) {
            return json!({"kind": "objects", "objectIds": [text(target, "objectId")]});
        }
    }
    let selection = &target["selection"];
    let ids: Vec<_> = rows(selection, "objects")
        .iter()
        .map(|item| text(item, "objectId"))
        .collect();
    if ids.is_empty()
        && let Some(bounds) = selection.get("bounds")
    {
        return json!({"kind": "region", "bounds": selected_fields(bounds, &["x", "y", "width", "height"])});
    }

    json!({"kind": "objects", "objectIds": ids})
}

fn anchor_focus(content: &Value) -> Value {
    for key in ["document", "todoItemId"] {
        if let Some(value) = content.get(key) {
            return json!({key: value});
        }
    }

    Value::Null
}

struct ContextPage {
    wanted: Vec<&'static str>,
    key: String,
    offset: usize,
    limit: usize,
}

impl ContextPage {
    fn begin(args: &Value, location: &mut Location) -> Result<Self, ToolError> {
        let selection = rows(args, "include");
        let wanted: Vec<_> = REPRESENTATIONS
            .iter()
            .copied()
            .filter(|name| {
                (selection.is_empty() && *name == "overview")
                    || selection.iter().any(|part| part == *name)
            })
            .collect();
        let key = super::json_text::stringify(&json!([
            location.board,
            location.scope,
            location.refer,
            wanted
        ]))?;
        let offset = if let Some(encoded) = args["cursor"].as_str() {
            let cursor = page::decoded(encoded).ok_or_else(bad_cursor)?;
            Self::resume(&cursor, &key, location)?
        } else {
            0
        };
        let limit = args["pageSize"]
            .as_u64()
            .and_then(|size| usize::try_from(size).ok())
            .unwrap_or(8);

        Ok(Self {
            wanted,
            key,
            offset,
            limit,
        })
    }

    fn resume(cursor: &Value, key: &str, location: &mut Location) -> Result<usize, ToolError> {
        let previous = text(cursor, "key");
        let revision = cursor["revision"]
            .as_str()
            .filter(|value| decimal(value).is_some())
            .ok_or_else(bad_cursor)?;
        let offset = cursor["offset"]
            .as_u64()
            .filter(|offset| (1..=100_000).contains(offset))
            .and_then(|offset| usize::try_from(offset).ok())
            .ok_or_else(bad_cursor)?;
        let exactly_three = cursor
            .as_object()
            .is_some_and(|properties| properties.len() == 3);
        if !exactly_three
            || previous.encode_utf16().count() > 12_000
            || cursor["key"].as_str().is_none()
        {
            return Err(bad_cursor());
        }
        if previous != key {
            return Err(invalid("续读时请沿用相同白板、范围和表示类型。"));
        }
        if location
            .revision
            .as_deref()
            .is_some_and(|expected| expected != revision)
        {
            return Err(invalid("续读游标与请求版次不一致。"));
        }
        location.revision = Some(revision.to_owned());

        Ok(offset)
    }

    fn has(&self, representation: &str) -> bool {
        self.wanted.contains(&representation)
    }

    fn requests_payload(&self) -> bool {
        self.wanted
            .iter()
            .any(|part| !matches!(*part, "overview" | "preview"))
    }

    fn next(&self, revision: &str, offset: usize) -> String {
        page::encoded(&json!({"key": self.key, "revision": revision, "offset": offset}))
    }
}

fn bad_cursor() -> ToolError {
    invalid("续读游标无效，请从第一页重新读取。")
}

fn read(args: &Value, ctx: &mut Context) -> ToolResult {
    let mut location = locate(args, ctx)?;
    let page = ContextPage::begin(args, &mut location)?;
    let snapshot = match data::snapshot(ctx, &location.board, location.revision.as_deref(), false) {
        Ok(snapshot) => snapshot,
        Err(error) if error.code == "NOT_FOUND" && !location.refer.is_null() => {
            return Ok(archived(&location, &page));
        }
        Err(error) => return Err(error),
    };

    ContextRead::new(location, page).render(ctx, &snapshot)
}

fn missing(rep: &str, reason: &str, next: Option<&str>) -> Value {
    let mut result = json!({"representation": rep, "reason": reason});
    if let Some(next) = next {
        result["next"] = json!(next);
    }

    result
}

fn size_limit(rep: &str) -> Value {
    missing(rep, "sizeLimit", Some("缩小对象范围或单独读取需要的对象。"))
}

fn base(location: &Location) -> Value {
    let mut data = json!({"boardId": location.board, "scope": location.scope});
    if let Some(revision) = &location.revision {
        data["revision"] = json!(revision);
    }
    if !location.refer.is_null() {
        data["sourceRef"] = location.refer.clone();
    }
    if !location.point.is_null() {
        data["point"] = location.point.clone();
    }

    data
}

fn archived(location: &Location, page: &ContextPage) -> Value {
    let returned = page.has("text") && !location.excerpt.is_empty();
    let present = if returned { vec!["text"] } else { Vec::new() };
    let content = if returned {
        vec![excerpt(&location.excerpt)]
    } else {
        Vec::new()
    };
    let missing: Vec<_> = page
        .wanted
        .iter()
        .filter(|item| !present.contains(item))
        .map(|item| {
            missing(
                item,
                "revisionUnavailable",
                Some("确认仍需查看现有对象时，按对象或分区范围读取当前保存版次。"),
            )
        })
        .collect();
    let mut data = base(location);
    data["returned"] = json!(present);
    data["missing"] = json!(missing);

    json!({"content": content, "structuredContent": {"ok": true, "data": data}})
}

fn excerpt(text: &str) -> Value {
    json!({"type": "text", "text": format!("备注冻结摘录\n{text}")})
}

fn categories(objects: &[&Value]) -> Value {
    let mut kinds = serde_json::Map::new();
    for object in objects {
        let name = text(object, "kind");
        let count = kinds.entry(name.to_owned()).or_insert(json!(0));
        *count = json!(count.as_u64().unwrap_or_default() + 1);
    }

    Value::Object(kinds)
}

struct ContextRead {
    location: Location,
    page: ContextPage,
    content: Vec<Value>,
    returned: Vec<&'static str>,
    missing: Vec<Value>,
    media: Vec<Value>,
}

impl ContextRead {
    fn new(location: Location, page: ContextPage) -> Self {
        Self {
            location,
            page,
            content: Vec::new(),
            returned: Vec::new(),
            missing: Vec::new(),
            media: Vec::new(),
        }
    }

    fn present(&mut self, representation: &'static str) {
        if !self.returned.contains(&representation) {
            self.returned.push(representation);
        }
    }

    fn render(mut self, ctx: &mut Context, snapshot: &Snapshot) -> ToolResult {
        let scope = self.location.scope.clone();
        let selected = regions::select(snapshot.objects(), &scope);
        let page_objects: Vec<_> = selected
            .objects
            .iter()
            .copied()
            .skip(self.page.offset)
            .take(self.page.limit)
            .collect();
        let payloads = self.payloads(ctx, snapshot, &page_objects)?;
        let objects = self.represent(snapshot, &page_objects, &payloads);
        self.add_visual(ctx, snapshot, &selected.objects, &payloads)?;
        let mut data = base(&self.location);
        data["revision"] = json!(snapshot.revision);
        data["title"] = json!(clip(text(&snapshot.scene, "title"), 160));
        data["count"] = json!(selected.objects.len());
        if self.page.has("overview") {
            data["kinds"] = categories(&selected.objects);
        }
        data["objects"] = json!(objects);
        data["returned"] = json!(self.returned);
        data["missing"] = json!(self.missing);
        data["missingObjectIds"] = json!(selected.missing);
        data["missingPayloadIds"] = json!(payloads.missing);
        data["media"] = json!(self.media);
        let offset = self.page.offset + page_objects.len();
        if offset < selected.objects.len() {
            data["nextCursor"] = json!(self.page.next(&snapshot.revision, offset));
        }

        Ok(json!({"content": self.content, "structuredContent": {"ok": true, "data": data}}))
    }

    fn payloads(
        &mut self,
        ctx: &mut Context,
        snapshot: &Snapshot,
        objects: &[&Value],
    ) -> Result<Payloads, ToolError> {
        if self.page.requests_payload() {
            let version = self.location.revision.as_deref();
            match data::stored_payloads(ctx, snapshot, objects, version, false) {
                Ok(payloads) => return Ok(payloads),
                Err(error) if error.code == "TOO_LARGE" => self.missing.extend(
                    self.page
                        .wanted
                        .iter()
                        .filter(|name| !matches!(**name, "overview" | "preview"))
                        .map(|name| size_limit(name)),
                ),
                Err(error) => return Err(error),
            }
        }

        Ok(Payloads {
            values: Vec::new(),
            missing: Vec::new(),
        })
    }

    fn represent(
        &mut self,
        snapshot: &Snapshot,
        objects: &[&Value],
        payloads: &Payloads,
    ) -> Vec<Value> {
        let mut rendered = Vec::with_capacity(objects.len());
        for object in objects {
            let payload = payloads.get(text(object, "objectId"));
            rendered.push(self.object(snapshot, object, payload));
        }
        self.text_fallback();
        for label in ["structure", "overview"] {
            if self.page.has(label) {
                self.present(label);
            }
        }

        rendered
    }

    fn text_fallback(&mut self) {
        if self.page.has("text")
            && !self.returned.contains(&"text")
            && !self.location.excerpt.is_empty()
        {
            self.content.push(excerpt(&self.location.excerpt));
            self.present("text");
        }
        for label in ["text", "source"] {
            if self.page.has(label) && !self.returned.contains(&label) {
                self.missing.push(missing(label, "notStoredForScope", None));
            }
        }
    }

    fn object(&mut self, snapshot: &Snapshot, object: &Value, payload: Option<&Value>) -> Value {
        let structure = self.page.has("structure");
        let mut rendered = if structure {
            projection::object(object, snapshot.objects())
        } else {
            json!({"id": object["objectId"], "kind": object["kind"], "label": projection::label(object)})
        };
        let Some(payload) = payload else {
            return rendered;
        };
        let (parts, source) =
            projection::payload(payload, &self.location.focus, self.page.has("text"));
        if structure && let Some(details) = parts.structure {
            rendered["structure"] = details;
        }
        self.object_text(
            object,
            &mut rendered,
            parts.text.as_deref(),
            parts.saved_markup,
            parts.truncated,
        );
        if self.page.has("source")
            && let Some(source) = source
            && !source.content.is_empty()
        {
            self.content.push(named_text(object, &source.content));
            self.present("source");
            rendered["source"] = json!({"truncated": source.truncated});
            if let Some(version) = source.revision {
                rendered["source"]["revision"] = version;
            }
        }

        rendered
    }

    fn object_text(
        &mut self,
        object: &Value,
        rendered: &mut Value,
        text: Option<&str>,
        markup: bool,
        truncated: bool,
    ) {
        if let Some(text) = text.filter(|text| self.page.has("text") && !text.is_empty()) {
            self.content.push(named_text(object, text));
            self.present("text");
            rendered["textTruncated"] = json!(truncated);
            if markup {
                rendered["textOrigin"] = json!("savedMarkup");
            }
        }
    }

    fn add_visual(
        &mut self,
        ctx: &mut Context,
        snapshot: &Snapshot,
        objects: &[&Value],
        payloads: &Payloads,
    ) -> Result<(), ToolError> {
        if self.page.has("preview") {
            let preview = media::preview(ctx, &self.location, &snapshot.revision, objects);
            self.visual("preview", preview)?;
        }
        if self.page.has("image") {
            let image = media::image(ctx, &self.location.board, payloads);
            self.visual("image", image)?;
        }

        Ok(())
    }

    fn visual(
        &mut self,
        name: &'static str,
        result: Result<media::Visual, ToolError>,
    ) -> Result<(), ToolError> {
        match result {
            Ok(media::Visual::Image {
                block,
                origin,
                object,
            }) => {
                self.content.push(block);
                self.present(name);
                let mut data = json!({"representation": name, "origin": origin});
                if let Some(id) = object {
                    data["objectId"] = json!(id);
                }
                self.media.push(data);
            }
            Ok(media::Visual::Missing(result)) => self.missing.push(result),
            Err(error) if error.code == "TOO_LARGE" => self.missing.push(size_limit(name)),
            Err(error) => return Err(error),
        }

        Ok(())
    }
}

fn named_text(object: &Value, value: &str) -> Value {
    let title = projection::label(object);
    let id = text(object, "objectId");
    json!({"type": "text", "text": format!("{title} [{id}]\n{value}")})
}
