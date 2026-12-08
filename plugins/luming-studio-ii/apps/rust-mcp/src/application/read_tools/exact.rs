mod archive;

use super::super::agent_tools;
use super::page::{self, Page};
use super::{
    Context, Object, ToolError, ToolResult, content, data, error, find, invalid, revision, rows,
    selected_fields, text,
};
use serde_json::{Value, json};

pub(super) const OVERVIEW_BYTES: usize = 16 * 1024;
pub(super) const CONTENT_BYTES: usize = 32 * 1024;

pub(super) struct Args {
    fields: Object,
}

type FieldNames = &'static [&'static str];

impl Args {
    fn parse(input: &Value) -> Result<Self, ToolError> {
        let mut fields = input
            .as_object()
            .cloned()
            .ok_or_else(|| invalid("读取参数必须是对象。"))?;
        let board = agreed(
            &fields,
            "boardId",
            "artifactId",
            "新旧字段不能指定两个不同的 ID。",
        )?
        .ok_or_else(|| invalid("请指定白板 artifactId。"))?;
        let element = agreed(&fields, "elementId", "regionId", "对象 ID与别名不一致。")?;
        let feedback = agreed(&fields, "feedbackId", "contextId", "反馈 ID与别名不一致。")?;
        normalize_fields(
            &mut fields,
            [
                ("boardId", Some(board)),
                ("elementId", element),
                ("feedbackId", feedback),
            ],
        );
        let args = Self { fields };
        args.validate_targets()?;
        args.reject_extra()?;
        Ok(args)
    }

    pub(super) fn value(&self, key: &str) -> &Value {
        self.fields.get(key).unwrap_or(&Value::Null)
    }

    pub(super) fn opt(&self, key: &str) -> Option<&str> {
        self.value(key).as_str()
    }

    pub(super) fn board(&self) -> &str {
        self.opt("boardId").unwrap_or_default()
    }

    pub(super) fn mode(&self) -> &str {
        self.opt("mode").unwrap_or("summary")
    }

    pub(super) fn cursor(&self) -> Option<&str> {
        self.opt("cursor")
    }

    pub(super) fn limit(&self) -> usize {
        self.value("limit")
            .as_u64()
            .and_then(|n| usize::try_from(n).ok())
            .unwrap_or(10)
    }

    pub(super) fn ids(&self, key: &str) -> Vec<&str> {
        self.value(key)
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .collect()
    }

    pub(super) fn distinct_ids(&self) -> Vec<&str> {
        let mut seen = std::collections::HashSet::new();
        self.ids("ids")
            .into_iter()
            .filter(|id| seen.insert(*id))
            .collect()
    }

    pub(super) fn page(&self, revision: &str, bytes: usize) -> Result<Page, ToolError> {
        Page::read(&self.fields, revision, bytes)?.resume(self.cursor())
    }

    fn validate_targets(&self) -> Result<(), ToolError> {
        let mode = self.mode();
        validate_required(self)?;
        let feedback = self.opt("feedbackId").is_some();
        let view = self.opt("viewId").is_some();
        if feedback && !matches!(mode, "context" | "blocks" | "tasks" | "source") {
            return Err(invalid(
                "反馈冻结来源请通过 context、blocks、tasks 或 source 读取。",
            ));
        }
        if view && (mode != "context" || feedback) {
            return Err(invalid("活视图必须是独立的明确 context 请求。"));
        }
        if mode == "context" && !feedback && !view {
            return Err(invalid("必须提供明确的反馈引用或宿主 viewId。"));
        }

        Ok(())
    }

    fn reject_extra(&self) -> Result<(), ToolError> {
        let mode = self.mode();
        let discovery = matches!(mode, "summary" | "search" | "region");
        let groups: [(bool, FieldNames); 11] = [
            (
                matches!(mode, "blocks" | "tasks" | "source"),
                &["elementId"],
            ),
            (
                discovery || matches!(mode, "objects" | "units" | "diff"),
                &["ids"],
            ),
            (mode == "blocks", &["blockIds"]),
            (mode == "tasks", &["itemIds", "checked"]),
            (
                mode == "diff",
                &["adjacent", "fromVersionId", "toVersionId", "versionId"],
            ),
            (mode == "source", &["sourceRevision"]),
            (mode == "search", &["query"]),
            (discovery, &["rect", "type", "parentId"]),
            (mode == "resource", &["assetId"]),
            (
                mode == "operation-receipt",
                &[
                    "taskId",
                    "generation",
                    "commandId",
                    "operationId",
                    "operations",
                ],
            ),
            (
                !matches!(
                    mode,
                    "assets" | "resource" | "history" | "diff" | "operation-receipt"
                ),
                &["atRevision"],
            ),
        ];
        if groups
            .iter()
            .any(|(allowed, keys)| !*allowed && keys.iter().any(|key| !self.value(key).is_null()))
        {
            return Err(invalid("所选模式不支持此目标约束。"));
        }

        Ok(())
    }
}

fn agreed(
    fields: &Object,
    current: &str,
    alias: &str,
    message: &'static str,
) -> Result<Option<String>, ToolError> {
    let current = fields.get(current).and_then(Value::as_str).map(str::trim);
    let alias = fields.get(alias).and_then(Value::as_str).map(str::trim);
    if current
        .zip(alias)
        .is_some_and(|(first, second)| first != second)
    {
        return Err(invalid(message));
    }

    Ok(current.or(alias).map(str::to_owned))
}

fn normalize_fields(fields: &mut Object, ids: [(&str, Option<String>); 3]) {
    for alias in ["artifactId", "regionId", "contextId"] {
        fields.shift_remove(alias);
    }
    for (key, value) in ids {
        fields.insert(key.to_owned(), json!(value));
    }
    for (key, value) in [("mode", json!("summary")), ("limit", json!(10))] {
        fields.entry(key.to_owned()).or_insert(value);
    }
    clean_strings(fields);
}

fn clean_strings(fields: &mut Object) {
    for key in ["query", "viewId", "parentId", "type"] {
        if let Some(field) = fields.get_mut(key)
            && let Some(value) = field.as_str()
        {
            *field = json!(value.trim());
        }
    }
    for key in ["ids", "itemIds", "blockIds"] {
        if let Some(values) = fields.get_mut(key).and_then(Value::as_array_mut) {
            values
                .iter_mut()
                .for_each(|value| *value = json!(value.as_str().unwrap_or_default().trim()));
        }
    }
    if let Some(rect) = fields.get_mut("rect") {
        *rect = Value::Object(selected_fields(rect, &["x", "y", "w", "h"]));
    }
}

fn validate_required(args: &Args) -> Result<(), ToolError> {
    let mode = args.mode();
    if matches!(mode, "blocks" | "tasks" | "source") && args.opt("elementId").is_none() {
        return Err(invalid("此模式需要稳定对象 ID。"));
    }
    if matches!(mode, "objects" | "units" | "diff") && args.ids("ids").is_empty() {
        return Err(invalid("此模式需要明确的 ids。"));
    }
    let search_missing = mode == "search" && args.opt("query").is_none_or(str::is_empty);
    let region_missing = mode == "region" && args.value("rect").is_null();
    if search_missing || region_missing {
        return Err(invalid("搜索需要 query，区域读取需要 rect。"));
    }
    if mode == "resource" && args.opt("assetId").is_none() {
        return Err(invalid("资源读取需要明确的 assetId。"));
    }

    Ok(())
}

fn receipt(args: &Args, ctx: &mut Context) -> ToolResult {
    let command = agreed(
        &args.fields,
        "commandId",
        "operationId",
        "命令 ID与别名不一致。",
    )?;
    let task = args.opt("taskId");
    let generation = args.opt("generation");
    let operations = args.value("operations");
    let ids = [Some(args.board()), task, generation, command.as_deref()];
    if args.cursor().is_some()
        || !ids.into_iter().all(valid_receipt_id)
        || !valid_operations(operations)
    {
        return Err(invalid(
            "查询回执需要原写入命令的 ID、工作区代次和完整 operations。",
        ));
    }

    agent_tools::read_receipt(
        &json!({
            "boardId": args.board(), "taskId": task, "generation": generation,
            "commandId": command, "operations": operations,
        }),
        ctx,
    )
}

fn valid_receipt_id(id: Option<&str>) -> bool {
    id.is_some_and(|id| {
        !id.is_empty()
            && id.len() <= 160
            && id.bytes().all(|byte| {
                byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-' | b'.' | b':')
            })
    })
}

fn valid_operations(value: &Value) -> bool {
    value.as_array().is_some_and(|operations| {
        (1..=60).contains(&operations.len()) && operations.iter().all(valid_operation)
    })
}

fn valid_operation(item: &Value) -> bool {
    item.as_object().is_some_and(|operation| {
        operation.len() == 1
            && ["geometry", "content"]
                .iter()
                .any(|key| item[*key].is_object())
    })
}

pub(super) fn run(input: &Value, ctx: &mut Context) -> ToolResult {
    let args = Args::parse(input)?;
    agent_tools::with_read(args.board(), ctx, |ctx| read(&args, ctx))
}

fn read(args: &Args, ctx: &mut Context) -> ToolResult {
    match args.mode() {
        "operation-receipt" => receipt(args, ctx),
        "history" => archive::history(args, ctx),
        "diff" => archive::diff(args, ctx),
        "assets" => archive::assets(args, ctx),
        "resource" => archive::resource(args, ctx),
        _ => current_or_frozen(args, ctx),
    }
}

fn current_or_frozen(args: &Args, ctx: &mut Context) -> ToolResult {
    let frozen = if let Some(id) = args.opt("feedbackId") {
        data::frozen(ctx, args.board(), id, true)?
    } else {
        Value::Null
    };
    let revision = data::frozen_revision(&frozen, revision(args.value("atRevision"))?)?;
    if args.mode() == "context" {
        return context(args, ctx, &frozen, revision.as_deref());
    }

    let snapshot = data::snapshot(ctx, args.board(), revision.as_deref(), true)?;
    match args.mode() {
        "objects" | "units" => content::read_objects(ctx, &snapshot, args),
        "blocks" | "tasks" | "source" => content::read_content(ctx, &snapshot, args, &frozen),
        "summary" | "search" | "region" => find::read(ctx, &snapshot, args),
        _ => Err(invalid("读取模式无效。")),
    }
}

fn context(args: &Args, ctx: &mut Context, frozen: &Value, revision: Option<&str>) -> ToolResult {
    if let Some(id) = args.opt("feedbackId") {
        return page::require_budget(
            json!({
                "boardId": args.board(), "feedbackId": id, "atRevision": revision, "anchor": frozen,
            }),
            OVERVIEW_BYTES,
        );
    }
    let missing = || {
        error(
            "LIVE_CONTEXT_REQUIRED",
            "该白板视图已关闭、过期或尚未同步，请使用当前 Codex 面板显示的 viewId。",
        )
    };
    let id = args
        .opt("viewId")
        .filter(|_| revision.is_none())
        .ok_or_else(missing)?;
    let response = ctx.rpc_bounded(
        "McpPanelViewService/ReadPanelView",
        json!({
            "boardId": args.board(), "viewId": id,
        }),
        OVERVIEW_BYTES,
    )?;
    let state = response.get("state").ok_or_else(missing)?;
    live_context(args.board(), id, state, &response["updatedAtMillis"])
}

fn camera(camera: &Value) -> Value {
    json!({
        "x": camera["x"].as_f64().unwrap_or_default(),
        "y": camera["y"].as_f64().unwrap_or_default(),
        "zoom": camera["zoom"].as_f64().unwrap_or_default(),
    })
}

fn live_context(board: &str, view: &str, state: &Value, updated: &Value) -> ToolResult {
    if text(state, "boardId") != board || state["viewport"].is_null() || updated.is_null() {
        return Err(error("UNAVAILABLE", "白板视图结果无法核对。"));
    }
    let mut context = json!({
        "boardId": board, "viewId": view, "selectedIds": rows(state, "selectedIds"),
        "selectedCount": state["selectedCount"].as_u64().unwrap_or_default(),
        "viewport": camera(&state["viewport"]), "updatedAtMillis": updated,
    });
    if let Some(focused) = state.get("focusedObjectId") {
        context["focusedObjectId"] = focused.clone();
    }
    if let Some(return_to) = state.get("returnViewport") {
        context["returnViewport"] = camera(return_to);
    }

    Ok(json!({"boardId": board, "viewId": view, "source": "live-panel", "contexts": [context]}))
}
