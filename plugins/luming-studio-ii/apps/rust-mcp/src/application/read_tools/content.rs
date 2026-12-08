use super::data::{Payloads, Snapshot};
use super::exact::{Args, CONTENT_BYTES};
use super::page;
use super::{
    Context, Object, ToolError, ToolResult, data, error, invalid, revision, rows, selected_fields,
    text,
};
use serde_json::{Value, json};

pub(super) fn item(object: &Value, payload: Option<&Value>) -> Value {
    json!({"id": text(object, "objectId"), "object": object, "payload": payload})
}

pub(super) fn units(
    ctx: &mut Context,
    snapshot: Option<&Snapshot>,
    ids: &[&str],
) -> Result<Vec<Value>, ToolError> {
    let Some(snapshot) = snapshot else {
        return Ok(ids
            .iter()
            .map(|id| json!({"id": id, "after": null}))
            .collect());
    };
    let objects: Vec<_> = ids.iter().filter_map(|id| snapshot.object(id)).collect();
    let payloads = data::stored_payloads(ctx, snapshot, &objects, Some(&snapshot.revision), true)?;

    Ok(ids
        .iter()
        .map(|id| {
            let after = snapshot
                .object(id)
                .map(|object| item(object, payloads.get(id)));
            json!({"id": id, "after": after})
        })
        .collect())
}

pub(super) fn read_objects(ctx: &mut Context, snapshot: &Snapshot, args: &Args) -> ToolResult {
    let units = units(ctx, Some(snapshot), &args.distinct_ids())?;
    let mut base = json!({"artifact": snapshot.summary()});
    let page = args.page(&snapshot.revision, CONTENT_BYTES)?;
    if args.mode() == "units" {
        return page::row_page(
            &units,
            "units",
            &selected_fields(&base, &["artifact"]),
            &page,
        );
    }

    let items: Vec<_> = units
        .iter()
        .filter(|unit| !unit["after"].is_null())
        .map(|unit| unit["after"].clone())
        .collect();
    let missing: Vec<_> = units
        .iter()
        .filter(|unit| unit["after"].is_null())
        .map(|unit| &unit["id"])
        .collect();
    base["missingIds"] = json!(missing);
    page::row_page(
        &items,
        "items",
        &selected_fields(&base, &["artifact", "missingIds"]),
        &page,
    )
}

pub(super) fn flatten_blocks(blocks: &[Value]) -> Vec<&Value> {
    let mut pending: Vec<_> = blocks.iter().rev().collect();
    let mut flattened = Vec::new();
    while let Some(block) = pending.pop() {
        flattened.push(block);
        pending.extend(rows(block, "children").iter().rev());
    }

    flattened
}

struct Target<'a> {
    object: &'a Value,
    anchor: Option<&'a Value>,
    payloads: Payloads,
}

impl Target<'_> {
    fn payload(&self) -> Option<&Value> {
        self.payloads.get(text(self.object, "objectId"))
    }

    fn base(&self, args: &Args, snapshot: &Snapshot) -> Object {
        let mut base = serde_json::Map::new();
        base.insert("artifact".to_owned(), snapshot.summary());
        base.insert("elementId".to_owned(), json!(text(self.object, "objectId")));
        base.extend(selected_fields(
            self.object,
            &["geometryVersion", "payloadVersion"],
        ));
        if let Some(id) = args.opt("feedbackId") {
            base.insert("feedbackId".to_owned(), json!(id));
        }

        base
    }
}

fn load_target<'a>(
    ctx: &mut Context,
    snapshot: &'a Snapshot,
    args: &Args,
    frozen: &'a Value,
) -> Result<Target<'a>, ToolError> {
    let object = args
        .opt("elementId")
        .and_then(|id| snapshot.object(id))
        .ok_or_else(|| error("NOT_FOUND", "当前读取修订没有指定的对象。"))?;
    let anchor = data::frozen_target(frozen, object)?;
    let payloads = data::stored_payloads(ctx, snapshot, &[object], Some(&snapshot.revision), true)?;

    Ok(Target {
        object,
        anchor,
        payloads,
    })
}

type Ids<'a> = Vec<&'a str>;

fn scoped_ids<'a>(
    requested: &[&'a str],
    allowed: Option<Ids<'a>>,
) -> Result<Option<Ids<'a>>, ToolError> {
    if let Some(ids) = &allowed
        && requested.iter().any(|id| !ids.contains(id))
    {
        return Err(error("OUT_OF_SCOPE", "正文单元不属于该反馈的冻结范围。"));
    }
    if requested.is_empty() {
        return Ok(allowed);
    }

    Ok(Some(requested.to_vec()))
}

fn absent<'a>(ids: &'a [&str], entries: &[&Value], key: &str) -> Vec<&'a str> {
    ids.iter()
        .copied()
        .filter(|id| entries.iter().all(|item| text(item, key) != *id))
        .collect()
}

fn document_rows(target: &Target<'_>, args: &Args) -> Result<Object, ToolError> {
    let wrong_anchor = target
        .anchor
        .is_some_and(|anchor| anchor.get("document").is_none());
    let document = target
        .payload()
        .and_then(|payload| payload.get("document"))
        .filter(|_| !wrong_anchor)
        .ok_or_else(|| invalid("目标没有可读取的文档块。"))?;
    let allowed = target.anchor.map(|anchor| {
        rows(&anchor["document"], "blockIds")
            .iter()
            .filter_map(Value::as_str)
            .collect()
    });
    let scoped = scoped_ids(&args.ids("blockIds"), allowed)?;
    let roots = rows(document, "blocks");
    let (blocks, missing) = if let Some(ids) = &scoped {
        let blocks: Vec<_> = flatten_blocks(roots)
            .into_iter()
            .filter(|block| ids.contains(&text(block, "blockId")))
            .collect();
        let missing = Some(absent(ids, &blocks, "blockId"));
        (blocks, missing)
    } else {
        (roots.iter().collect(), None)
    };
    let mut result = Object::new();
    result.insert("blocks".to_owned(), json!(blocks));
    result.insert(
        "schemaVersion".to_owned(),
        json!(document["schemaVersion"].as_u64().unwrap_or_default()),
    );
    if let Some(ids) = missing {
        result.insert("missingBlockIds".to_owned(), json!(ids));
    }

    Ok(result)
}

fn task_rows(target: &Target<'_>, args: &Args) -> Result<Object, ToolError> {
    let wrong_anchor = target
        .anchor
        .is_some_and(|anchor| anchor.get("todoItemId").is_none());
    let todo = target
        .payload()
        .and_then(|payload| payload.get("todo"))
        .filter(|_| !wrong_anchor)
        .ok_or_else(|| invalid("目标没有可读取的 Todo 任务。"))?;
    let allowed = target.anchor.map(|anchor| vec![text(anchor, "todoItemId")]);
    let scoped = scoped_ids(&args.ids("itemIds"), allowed)?;
    let checked = args.value("checked").as_bool();
    let all: Vec<_> = rows(todo, "items").iter().collect();
    let tasks: Vec<_> = all
        .iter()
        .copied()
        .filter(|item| {
            let has_id = scoped
                .as_ref()
                .is_none_or(|ids| ids.is_empty() || ids.contains(&text(item, "itemId")));
            let matches =
                checked.is_none_or(|checked| item["checked"].as_bool().unwrap_or(false) == checked);
            has_id && matches
        })
        .collect();
    let mut result = Object::new();
    result.insert("items".to_owned(), json!(tasks));
    if let Some(ids) = scoped {
        result.insert(
            "missingItemIds".to_owned(),
            json!(absent(&ids, &all, "itemId")),
        );
    }

    Ok(result)
}

fn read_source(target: &Target<'_>, snapshot: &Snapshot, args: &Args) -> ToolResult {
    let mut base = target.base(args, snapshot);
    let page = args.page(&snapshot.revision, CONTENT_BYTES)?;
    let expected = revision(args.value("sourceRevision"))?;
    let payload = target.payload();
    if let Some(svg) = payload.and_then(|item| item.get("svg")) {
        let checksum = payload
            .and_then(|item| item["payloadVersion"].as_str())
            .or_else(|| target.object["payloadVersion"].as_str())
            .unwrap_or("0");
        if expected
            .as_deref()
            .is_some_and(|version| version != checksum)
        {
            return Err(error(
                "VERSION_NOT_FOUND",
                "当前快照的 SVG 源码版本不匹配。",
            ));
        }
        base.insert(
            "regionId".to_owned(),
            json!(text(target.object, "objectId")),
        );
        base.insert("sourceRevision".to_owned(), json!(checksum));

        return page::source_page(text(svg, "source"), "svg", &base, &page);
    }
    if expected.is_some() {
        return Err(invalid("该对象没有对应的图解源码版本。"));
    }

    let value = source_value(target, args)?;
    let text = super::json_text::stringify(&value)?;
    page::source_page(&text, "json", &base, &page)
}

fn source_value(target: &Target<'_>, args: &Args) -> ToolResult {
    if let Some(anchor) = target.anchor {
        if anchor.get("document").is_some() {
            return document_rows(target, args).map(Value::Object);
        }
        if anchor.get("todoItemId").is_some() {
            return task_rows(target, args).map(Value::Object);
        }
    }

    Ok(item(target.object, target.payload()))
}

pub(super) fn read_content(
    ctx: &mut Context,
    snapshot: &Snapshot,
    args: &Args,
    frozen: &Value,
) -> ToolResult {
    let target = load_target(ctx, snapshot, args, frozen)?;
    if args.mode() == "source" {
        return read_source(&target, snapshot, args);
    }

    let (key, mut rows) = if args.mode() == "blocks" {
        ("blocks", document_rows(&target, args)?)
    } else {
        ("items", task_rows(&target, args)?)
    };
    let values = rows
        .shift_remove(key)
        .and_then(|value| value.as_array().cloned())
        .unwrap_or_default();
    let mut base = target.base(args, snapshot);
    base.extend(rows);
    page::row_page(
        &values,
        key,
        &base,
        &args.page(&snapshot.revision, CONTENT_BYTES)?,
    )
}
