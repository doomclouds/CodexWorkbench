mod source;
#[cfg(test)]
mod tests;

use super::{
    Context, Input, ToolError, ToolResult, describe_html_page, iso_date, reply, required, select,
};
use serde_json::{Value, json};

const READ_PARAMETERS: &str = "请按 HTML 读取方式填写页 ID、备注或版本参数。";
const WRITE_PARAMETERS: &str = "请按 HTML 写入动作填写内容、目标或版本参数。";
const MISSING_PAGE: &str = "本机服务未返回 HTML 页面及其修订。";
const MISSING_ENTRY: &str = "本机服务未返回 HTML 页面条目。";
const SERVICE_UNAVAILABLE: &str = "本机白板服务暂时不可用，请重新连接。";
const MAX_SOURCE_LENGTH: usize = 900 * 1024;
const MODEL_RESPONSE_BYTES: usize = 4 * 1024 * 1024;

pub(super) fn call(name: &str, args: &Value, ctx: &mut Context) -> ToolResult {
    let data = match name {
        "html_page_read" => read(&Input::new(args, READ_PARAMETERS)?, ctx),
        "html_page_manage" => write(&Input::new(args, WRITE_PARAMETERS)?, ctx),
        _ => Err(ToolError::new("INVALID_ARGUMENT", READ_PARAMETERS)),
    }?;
    Ok(reply(data))
}

fn read(input: &Input<'_>, ctx: &mut Context) -> ToolResult {
    let page_id = input.id("pageId")?;
    match input.text("action")? {
        "note" => read_note(input, ctx, page_id),
        "source" => read_source(input, ctx, page_id),
        "versions" => read_versions(input, ctx, page_id),
        _ => Err(ToolError::new("INVALID_ARGUMENT", READ_PARAMETERS)),
    }
}

fn read_note(input: &Input<'_>, ctx: &mut Context, page_id: &str) -> ToolResult {
    input.fields(&["action", "pageId", "noteId"], &[])?;
    let request = json!({ "pageId": page_id, "noteId": input.id("noteId")? });
    let result = ctx.rpc_bounded(
        "HtmlPageService/GetHtmlPageNote",
        request,
        MODEL_RESPONSE_BYTES,
    )?;
    let note = required(&result, "note", SERVICE_UNAVAILABLE)?;
    note_data(note)
}

fn note_data(note: &Value) -> ToolResult {
    let revision = required(note, "revision", SERVICE_UNAVAILABLE)?;
    let mut result = select(
        note,
        &[
            "pageId",
            "noteId",
            "text",
            "steps",
            "viewportWidth",
            "viewportHeight",
            "x",
            "y",
            "width",
            "height",
            "resolved",
        ],
    );
    result["revision"] = revision.clone();
    if let Some(scroll) = note.get("scroll").filter(|scroll| scroll.is_object()) {
        result["scroll"] = select(scroll, &["x", "y"]);
    }

    let targets = note["targets"].as_array().into_iter().flatten();
    result["targets"] = Value::Array(
        targets
            .map(|target| select(target, &["nodeId", "selector", "tag", "excerpt"]))
            .collect(),
    );
    Ok(result)
}

fn read_versions(input: &Input<'_>, ctx: &mut Context, page_id: &str) -> ToolResult {
    input.fields(&["action", "pageId"], &["beforeRevision", "pageSize"])?;
    let mut request = json!({ "pageId": page_id, "pageSize": input.page_size()? });
    optional(
        &mut request,
        "beforeRevision",
        input.optional_version("beforeRevision")?,
    );

    let result = ctx.rpc_bounded(
        "HtmlPageService/ListHtmlPageRevisions",
        request,
        MODEL_RESPONSE_BYTES,
    )?;
    let revisions = result["revisions"].as_array().into_iter().flatten();
    let mut response = select(&result, &["nextBeforeRevision"]);
    response["revisions"] = Value::Array(
        revisions
            .map(revision_data)
            .collect::<Result<Vec<_>, _>>()?,
    );
    Ok(response)
}

fn revision_data(row: &Value) -> ToolResult {
    let mut result = select(row, &["revision"]);
    result["updatedAt"] = iso_date(&row["updatedAtMillis"])?;
    Ok(result)
}

fn read_source(input: &Input<'_>, ctx: &mut Context, page_id: &str) -> ToolResult {
    input.fields(&["action", "pageId"], &["revision", "cursor"])?;
    let mut request = json!({ "pageId": page_id });
    optional(
        &mut request,
        "revision",
        input.optional_version("revision")?,
    );

    let cursor = input.cursor()?;
    let result = ctx.rpc_bounded("HtmlPageService/GetHtmlPage", request, MODEL_RESPONSE_BYTES)?;
    let page = PageRecord::parse(&result)?;
    source::page(
        page.source,
        page.data(),
        &format!("html-page:{page_id}"),
        page.revision,
        cursor,
    )
}

struct PageRecord<'a> {
    entry: Value,
    revision: &'a str,
    source: &'a str,
}

impl<'a> PageRecord<'a> {
    fn parse(result: &'a Value) -> Result<Self, ToolError> {
        let message = required(result, "page", MISSING_PAGE)?;
        let entry = required(message, "entry", MISSING_PAGE)?;
        let revision = message["revision"]
            .as_str()
            .ok_or_else(|| ToolError::new("UNAVAILABLE", MISSING_PAGE))?;
        let source = message["source"].as_str().unwrap_or_default();
        Ok(Self {
            entry: describe_html_page(entry, None)?,
            revision,
            source,
        })
    }

    fn data(&self) -> Value {
        json!({ "page": self.entry, "revision": self.revision })
    }
}

fn write(input: &Input<'_>, ctx: &mut Context) -> ToolResult {
    let command_id = input.id("commandId")?;
    match input.text("action")? {
        "create" => create(input, ctx, command_id),
        "save" => save(input, ctx, command_id),
        action => manage(input, ctx, action, command_id),
    }
}

fn create(input: &Input<'_>, ctx: &mut Context, command_id: &str) -> ToolResult {
    let result = ctx.rpc_bounded(
        "HtmlPageService/CreateHtmlPage",
        create_request(input, command_id)?,
        MODEL_RESPONSE_BYTES,
    )?;
    Ok(PageRecord::parse(&result)?.data())
}

fn create_request(input: &Input<'_>, command_id: &str) -> ToolResult {
    input.fields(
        &["action", "commandId", "title", "source"],
        &["folderId", "projectId", "hostRef", "purposeNames", "tagIds"],
    )?;
    let mut request = json!({
        "commandId": command_id,
        "title": input.title("title")?,
        "source": input.bounded_text("source", 1, MAX_SOURCE_LENGTH)?,
    });
    optional(&mut request, "folderId", input.optional_folder("folderId")?);
    optional(&mut request, "projectId", input.optional_id("projectId")?);
    optional(&mut request, "hostRef", input.optional_host_ref("hostRef")?);
    optional(
        &mut request,
        "purposeNames",
        input.optional_purpose_names("purposeNames")?,
    );
    optional(&mut request, "tagIds", input.optional_ids("tagIds", 0)?);

    Ok(request)
}

fn save(input: &Input<'_>, ctx: &mut Context, command_id: &str) -> ToolResult {
    input.fields(
        &[
            "action",
            "commandId",
            "pageId",
            "expectedRevision",
            "source",
        ],
        &[],
    )?;
    let request = json!({
        "commandId": command_id,
        "pageId": input.id("pageId")?,
        "expectedRevision": input.version("expectedRevision")?,
        "source": input.bounded_text("source", 1, MAX_SOURCE_LENGTH)?,
    });
    let result = ctx.rpc_bounded(
        "HtmlPageService/SaveHtmlPage",
        request,
        MODEL_RESPONSE_BYTES,
    )?;
    Ok(PageRecord::parse(&result)?.data())
}

fn manage(input: &Input<'_>, ctx: &mut Context, action: &str, command_id: &str) -> ToolResult {
    let result = ctx.rpc_bounded(
        "HtmlPageService/ManageHtmlPage",
        manage_request(input, action, command_id)?,
        MODEL_RESPONSE_BYTES,
    )?;
    let entry = required(&result, "entry", MISSING_ENTRY)?;
    Ok(json!({ "page": describe_html_page(entry, None)? }))
}

fn manage_request(input: &Input<'_>, action: &str, command_id: &str) -> ToolResult {
    validate_manage(input, action)?;
    let mut request = json!({
        "commandId": command_id,
        "pageId": input.id("pageId")?,
        "expectedEntryVersion": input.version("expectedEntryVersion")?,
    });
    match action {
        "rename" => request["title"] = Value::from(input.title("title")?),
        "pin" => request["pinned"] = Value::from(input.flag("pinned")?),
        "move" => request["move"] = move_target(input)?,
        "trash" => request["lifecycle"] = json!("HTML_PAGE_LIFECYCLE_ACTION_TRASH"),
        "restore" => request["lifecycle"] = json!("HTML_PAGE_LIFECYCLE_ACTION_RESTORE"),
        "purge" => request["lifecycle"] = json!("HTML_PAGE_LIFECYCLE_ACTION_PURGE"),
        _ => return Err(ToolError::new("INVALID_ARGUMENT", WRITE_PARAMETERS)),
    }
    Ok(request)
}

fn validate_manage(input: &Input<'_>, action: &str) -> Result<(), ToolError> {
    let target = &["action", "commandId", "pageId", "expectedEntryVersion"];
    match action {
        "rename" => input.fields(&[target.as_slice(), &["title"]].concat(), &[]),
        "pin" => input.fields(&[target.as_slice(), &["pinned"]].concat(), &[]),
        "move" => input.fields(target, &["projectId", "folderId"]),
        "trash" | "restore" | "purge" => input.fields(target, &[]),
        _ => Err(ToolError::new("INVALID_ARGUMENT", WRITE_PARAMETERS)),
    }
}

fn move_target(input: &Input<'_>) -> ToolResult {
    let mut target = json!({});
    optional(&mut target, "projectId", input.optional_id("projectId")?);
    optional(&mut target, "folderId", input.optional_folder("folderId")?);
    Ok(target)
}

fn optional(target: &mut Value, key: &str, value: Option<impl Into<Value>>) {
    if let Some(value) = value {
        target[key] = value.into();
    }
}
