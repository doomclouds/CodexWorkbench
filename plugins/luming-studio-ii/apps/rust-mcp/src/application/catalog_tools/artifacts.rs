use super::projects::{describe_purpose, describe_tag, work_kind};
use super::{
    Context, Input, ToolError, ToolResult, copy_fields, invalid, reply, rows, select, unavailable,
};
use serde_json::{Value, json};

const LIST_ARGUMENT: &str = "请按作品目录查询要求填写参数。";
const TAG_LIST_ARGUMENT: &str = "请指定作品所属项目、作品类型和作品 ID。";
const MISSING_BOARD: &str = "本机目录未返回白板摘要。";
const MISSING_WORK: &str = "本机目录未返回作品摘要。";
const MAX_RESPONSE_BYTES: usize = 16 * 1024;
const MAX_PURPOSES: usize = MAX_RESPONSE_BYTES / 32;
const PREVIEW_PURPOSES: usize = 5;
const LIST_FIELDS: &[&str] = &[
    "query",
    "trashed",
    "pinned",
    "includeHtmlPages",
    "projectId",
    "unassignedOnly",
    "purposeIds",
    "tagFilter",
    "kinds",
    "sort",
    "cursor",
    "offset",
    "limit",
    "pageSize",
];

pub(super) fn call(name: &str, args: &Value, ctx: &mut Context) -> ToolResult {
    if name == "artifact_tag_list" {
        return artifact_tags(args, ctx).map(reply);
    }
    let result = list_artifacts(args, ctx);
    match result {
        Ok(data) => Ok(reply(data)),
        Err(error) => Ok(json!({
            "isError": true,
            "content": [],
            "structuredContent": { "ok": false, "error": { "code": error.code, "message": error.message } },
        })),
    }
}

pub(super) fn describe_html_page(page: &Value, trashed: Option<&Value>) -> ToolResult {
    describe_artifact(page, trashed, "pageId", "html-page")
}

fn describe_artifact(
    source: &Value,
    trashed: Option<&Value>,
    id_key: &str,
    kind: &str,
) -> ToolResult {
    let mut summary = select(
        source,
        &[
            "title",
            "pinned",
            "canManage",
            "entryVersion",
            "folderId",
            "projectId",
            "projectName",
        ],
    );
    summary["type"] = json!(kind);
    summary["id"] = source[id_key].clone();
    if let Some(revision) = source.get("previewRevision") {
        summary["revision"] = revision.clone();
    }
    if source["projectId"]
        .as_str()
        .is_some_and(|id| !id.is_empty())
    {
        let purposes = rows(source, "purposes");
        let purpose_items: Vec<_> = purposes.iter().map(describe_purpose).collect();
        let tags: Vec<_> = purposes.iter().map(describe_tag).collect();
        summary["purposes"] = json!(purpose_items);
        summary["tags"] = json!(tags);
        copy_fields(&mut summary, source, &["nextTagOffset"]);
    }
    if let Some(updated) = source.get("updatedAtMillis") {
        summary["updatedAt"] = super::iso_date(updated)?;
    }
    if let Some(trashed) = trashed {
        summary["trashedAt"] = super::iso_date(trashed)?;
    }
    Ok(summary)
}

enum ArtifactRoute {
    Boards,
    TrashedBoards,
    Mixed,
}

impl ArtifactRoute {
    fn rpc_route(&self) -> &'static str {
        match self {
            Self::Boards => "BoardCatalogService/ListBoards",
            Self::TrashedBoards => "BoardCatalogService/ListTrashedBoards",
            Self::Mixed => "BoardCatalogService/ListWorks",
        }
    }

    fn work_items<'a>(&self, response: &'a Value) -> &'a [Value] {
        let key = if matches!(self, Self::Mixed) {
            "items"
        } else {
            "boards"
        };
        rows(response, key)
    }

    fn describe(&self, item: &Value) -> ToolResult {
        let deleted = item.get("trashedAtMillis");
        match self {
            Self::Boards => describe_artifact(item, None, "boardId", "whiteboard"),
            Self::TrashedBoards => {
                let board = item
                    .get("board")
                    .ok_or_else(|| unavailable(MISSING_BOARD))?;
                describe_artifact(board, deleted, "boardId", "whiteboard")
            }
            Self::Mixed => describe_mixed(item, deleted),
        }
    }
}

fn describe_mixed(item: &Value, deleted: Option<&Value>) -> ToolResult {
    if let Some(board) = item.get("board") {
        return describe_artifact(board, deleted, "boardId", "whiteboard");
    }
    if let Some(page) = item.get("htmlPage") {
        return describe_html_page(page, deleted);
    }
    Err(unavailable(MISSING_WORK))
}

struct ArtifactSearch {
    route: ArtifactRoute,
    request: Value,
    page_size: u64,
    offset: Option<u64>,
    uses_cursor: bool,
}

impl ArtifactSearch {
    fn parse(args: &Value) -> Result<Self, ToolError> {
        let input = Input::new(args, LIST_ARGUMENT)?;
        input.fields(&[], LIST_FIELDS)?;
        let scope = ArtifactScope::parse(&input)?;
        let paging = Paging::parse(&input)?;
        let order = sort_order(&input)?;
        let query = input.optional_bounded_text("query", 0, 512)?.unwrap_or("");
        let pinned = input.optional_flag("pinned")?.unwrap_or(false);
        let recycled = input.optional_flag("trashed")?.unwrap_or(false);
        let mut request = json!({
            "query": query, "pinnedOnly": pinned, "order": order, "cursor": paging.cursor, "offset": paging.offset,
        });

        let route = scope.route(recycled);
        if matches!(route, ArtifactRoute::Mixed) {
            scope.append_options(&mut request, recycled);
        }

        Ok(Self {
            route,
            request,
            page_size: paging.size,
            offset: paging.offset,
            uses_cursor: paging.cursor.is_some(),
        })
    }

    fn page(&self, ctx: &mut Context, size: u64, purpose_limit: usize) -> ToolResult {
        let mut request = self.request.clone();
        request["pageSize"] = json!(size);
        request["maxPurposesPerWork"] = json!(purpose_limit);
        let response = ctx.rpc_bounded(self.route.rpc_route(), request, MAX_RESPONSE_BYTES)?;
        let items: Result<Vec<_>, _> = self
            .route
            .work_items(&response)
            .iter()
            .map(|item| self.route.describe(item))
            .collect();
        let items = items?;
        let mut data = json!({ "artifacts": items });
        copy_fields(&mut data, &response, &["nextCursor"]);
        if !self.uses_cursor {
            let start = self.offset.unwrap_or(0);
            data["offset"] = json!(start);
            if response.get("nextCursor").is_some() {
                data["nextOffset"] = json!(start + items.len() as u64);
            }
        }
        Ok(data)
    }

    fn fitting_page(&self, ctx: &mut Context) -> ToolResult {
        let mut size = self.page_size;
        loop {
            match self.page(ctx, size, MAX_PURPOSES) {
                Err(error) if error.code == "TOO_LARGE" => {
                    if size == 1 {
                        return self.page(ctx, size, PREVIEW_PURPOSES);
                    }
                    size = size.div_ceil(2);
                }
                result => return result,
            }
        }
    }
}

struct Paging<'a> {
    cursor: Option<&'a str>,
    offset: Option<u64>,
    size: u64,
}

impl<'a> Paging<'a> {
    fn parse(input: &Input<'a>) -> Result<Self, ToolError> {
        let cursor = input.cursor()?;
        let offset = input.offset()?;
        let page_size = input.optional_integer("pageSize", 1, 20)?;
        let limit = input.optional_integer("limit", 1, 20)?;
        if cursor.is_some() && offset.is_some() {
            return Err(invalid("游标 cursor 和偏移 offset 只能使用其中一个。"));
        }
        if limit.is_some() && page_size.is_some_and(|page_size| Some(page_size) != limit) {
            return Err(invalid("pageSize 与 limit 同时提供时必须相等。"));
        }
        Ok(Self {
            cursor,
            offset,
            size: page_size.or(limit).unwrap_or(10),
        })
    }
}

type WorkKinds = Vec<&'static str>;

struct ArtifactScope<'a> {
    project_id: Option<&'a str>,
    unassigned: Option<bool>,
    include_html: Option<bool>,
    purposes: Option<Vec<String>>,
    tag_filter: Option<Value>,
    kinds: Option<WorkKinds>,
}

impl<'a> ArtifactScope<'a> {
    fn parse(input: &Input<'a>) -> Result<Self, ToolError> {
        let scope = Self {
            project_id: input.optional_id("projectId")?,
            unassigned: input.optional_flag("unassignedOnly")?,
            include_html: input.optional_flag("includeHtmlPages")?,
            purposes: input.optional_ids("purposeIds", 1)?,
            tag_filter: input.value("tagFilter").map(parse_tag_filter).transpose()?,
            kinds: parse_kinds(input)?,
        };
        scope.validate()?;
        Ok(scope)
    }

    fn validate(&self) -> Result<(), ToolError> {
        let project = self.project_id.is_some();
        let purposes = self.purposes.is_some();
        let tags = self.tag_filter.is_some();
        if purposes && !project {
            return Err(invalid("按用途筛选时请指定用途所属的项目。"));
        }
        if tags && (!project || purposes) {
            return Err(invalid(
                "按标签筛选时须指定 projectId，并只使用 tagFilter。",
            ));
        }
        if project && self.unassigned == Some(true) {
            return Err(invalid("已指定项目和未归属范围不能同时使用。"));
        }
        let has_html = self
            .kinds
            .as_ref()
            .is_some_and(|kinds| kinds.contains(&"CATALOG_WORK_KIND_HTML_PAGE"));
        if has_html && self.include_html == Some(false) {
            return Err(invalid("作品形式与 includeHtmlPages 不一致。"));
        }
        Ok(())
    }

    fn route(&self, recycled: bool) -> ArtifactRoute {
        let scoped = self.project_id.is_some() || self.unassigned == Some(true);
        let requested_mixed = self.include_html == Some(true) || self.kinds.is_some();
        if requested_mixed || scoped {
            return ArtifactRoute::Mixed;
        }
        if recycled {
            return ArtifactRoute::TrashedBoards;
        }
        ArtifactRoute::Boards
    }

    fn append_options(&self, request: &mut Value, recycled: bool) {
        request["trashed"] = json!(recycled);
        request["projectId"] = json!(self.project_id);
        request["unassignedOnly"] = json!(self.unassigned);
        request["purposeIds"] = json!(self.purposes);
        request["tagFilter"] = json!(self.tag_filter);
        request["kinds"] = match &self.kinds {
            Some(kinds) => json!(kinds),
            None if self.include_html == Some(false) => json!(["CATALOG_WORK_KIND_WHITEBOARD"]),
            None => json!([]),
        };
    }
}

fn sort_order(input: &Input<'_>) -> Result<&'static str, ToolError> {
    match input.optional_text("sort")? {
        None | Some("recent") => Ok("BOARD_SORT_ORDER_RECENT"),
        Some("title") => Ok("BOARD_SORT_ORDER_TITLE"),
        _ => Err(input.invalid()),
    }
}

fn parse_kinds(input: &Input<'_>) -> Result<Option<WorkKinds>, ToolError> {
    let Some(kinds) = input.value("kinds") else {
        return Ok(None);
    };
    let kinds = kinds
        .as_array()
        .filter(|kinds| !kinds.is_empty())
        .ok_or_else(|| input.invalid())?;
    let kinds: Result<Vec<_>, _> = kinds
        .iter()
        .map(|kind| {
            kind.as_str()
                .and_then(work_kind)
                .ok_or_else(|| input.invalid())
        })
        .collect();
    kinds.map(Some)
}

fn parse_tag_filter(value: &Value) -> ToolResult {
    let filter = Input::new(value, LIST_ARGUMENT)?;
    if filter.value("untaggedOnly").is_some() {
        filter.fields(&["untaggedOnly"], &[])?;
        if !filter.flag("untaggedOnly")? {
            return Err(filter.invalid());
        }
        return Ok(json!({ "untaggedOnly": true }));
    }
    filter.fields(&["ids", "match"], &[])?;
    let mode = match filter.text("match")? {
        "all" => "CATALOG_TAG_MATCH_ALL",
        "any" => "CATALOG_TAG_MATCH_ANY",
        _ => return Err(filter.invalid()),
    };
    Ok(json!({ "ids": filter.optional_ids("ids", 1)?, "match": mode }))
}

fn list_artifacts(args: &Value, ctx: &mut Context) -> ToolResult {
    ArtifactSearch::parse(args)?.fitting_page(ctx)
}

fn artifact_tags(args: &Value, ctx: &mut Context) -> ToolResult {
    let input = Input::new(args, TAG_LIST_ARGUMENT)?;
    input.fields(
        &["projectId", "workKind", "workId"],
        &["pageSize", "offset"],
    )?;
    let kind = work_kind(input.text("workKind")?).ok_or_else(|| input.invalid())?;
    let response = ctx.rpc_bounded(
        "BoardCatalogService/ListWorkTags",
        json!({
            "projectId": input.id("projectId")?,
            "workKind": kind,
            "workId": input.id("workId")?,
            "pageSize": input.page_size()?,
            "offset": input.offset()?,
        }),
        MAX_RESPONSE_BYTES,
    )?;
    let list = rows(&response, "tags");
    let tags: Vec<_> = list.iter().map(describe_tag).collect();
    let purposes: Vec<_> = list.iter().map(describe_purpose).collect();
    let mut data = json!({ "tags": tags, "purposes": purposes });
    copy_fields(&mut data, &response, &["nextOffset"]);
    Ok(data)
}

#[cfg(test)]
mod tests;
