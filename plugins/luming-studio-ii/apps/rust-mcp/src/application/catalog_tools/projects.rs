use super::{Context, Input, ToolResult, copy_fields, invalid, reply, rows, select};
use serde_json::{Value, json};

const MAX_RESPONSE_BYTES: usize = 4 * 1024 * 1024;
const PROJECT_ARGUMENT: &str = "查询项目时请指定 Studio 项目 ID 或已确认的宿主项目。";
const PURPOSE_ARGUMENT: &str = "请按用途操作填写作品、用途和版本参数，写入时须提供 commandId。";
const TAG_ARGUMENT: &str = "请按标签操作填写标签、作品和版本参数。写入须提供 commandId。";

pub(super) fn call(name: &str, args: &Value, ctx: &mut Context) -> ToolResult {
    let data = match name {
        "project_catalog" => project_catalog(Input::new(args, PROJECT_ARGUMENT)?, ctx)?,
        "project_sync" => project_sync(Input::new(args, PROJECT_ARGUMENT)?, ctx)?,
        "purpose_manage" => update_purpose(Input::new(args, PURPOSE_ARGUMENT)?, ctx, false)?,
        "tag_manage" => update_purpose(Input::new(args, TAG_ARGUMENT)?, ctx, true)?,
        _ => return Err(invalid(PROJECT_ARGUMENT)),
    };
    Ok(reply(data))
}

pub(super) fn describe_purpose(purpose: &Value) -> Value {
    select(purpose, &["purposeId", "name", "retired", "version"])
}

pub(super) fn describe_tag(purpose: &Value) -> Value {
    let mut tag = select(
        purpose,
        &["name", "retired", "version", "color", "affectedWorks"],
    );
    tag["tagId"] = purpose["purposeId"].clone();
    tag
}

fn describe_project(project: &Value) -> Value {
    let mut result = select(project, &["projectId", "name", "archived"]);
    if let Some(host) = project.get("hostRef") {
        result["hostRef"] = select(host, &["hostId", "projectId", "label", "path"]);
    }
    result
}

pub(super) fn work_kind(kind: &str) -> Option<&'static str> {
    match kind {
        "whiteboard" => Some("CATALOG_WORK_KIND_WHITEBOARD"),
        "html-page" => Some("CATALOG_WORK_KIND_HTML_PAGE"),
        _ => None,
    }
}

fn project_catalog(input: Input<'_>, ctx: &mut Context) -> ToolResult {
    match input.text("action")? {
        "list" => list_projects(input, ctx),
        "resolve" => resolve_project(input, ctx),
        _ => Err(input.invalid()),
    }
}

fn list_projects(input: Input<'_>, ctx: &mut Context) -> ToolResult {
    input.fields(&["action"], &["includeArchived", "pageSize", "offset"])?;
    let response = ctx.rpc_bounded(
        "BoardCatalogService/ListProjects",
        json!({
            "includeArchived": input.optional_flag("includeArchived")?,
            "pageSize": input.page_size()?,
            "offset": input.offset()?,
        }),
        MAX_RESPONSE_BYTES,
    )?;
    let projects: Vec<_> = rows(&response, "projects")
        .iter()
        .map(describe_project)
        .collect();
    let mut data = json!({ "projects": projects });
    copy_fields(&mut data, &response, &["nextOffset"]);
    Ok(data)
}

fn resolve_project(input: Input<'_>, ctx: &mut Context) -> ToolResult {
    input.fields(&["action"], &["projectId", "hostRef"])?;
    let project_id = input.optional_id("projectId")?;
    let host = input.optional_host_ref("hostRef")?;
    if project_id.is_some() == host.is_some() {
        return Err(input.invalid());
    }

    let response = ctx.rpc_bounded(
        "BoardCatalogService/ResolveProject",
        json!({
            "projectId": project_id, "hostRef": host,
        }),
        MAX_RESPONSE_BYTES,
    )?;
    let purposes: Vec<_> = rows(&response, "purposes")
        .iter()
        .map(describe_purpose)
        .collect();
    let mut data = json!({ "status": "unbound", "purposes": purposes });
    if let Some(project) = response.get("project") {
        let status = if project["archived"] == true {
            "archived"
        } else {
            "bound"
        };
        data["status"] = json!(status);
        data["project"] = describe_project(project);
    }
    copy_fields(&mut data, &response, &["hostMetadataChanged"]);
    Ok(data)
}

fn project_sync(input: Input<'_>, ctx: &mut Context) -> ToolResult {
    input.fields(&["hostRef"], &[])?;
    let response = ctx.rpc_bounded(
        "BoardCatalogService/SyncProject",
        json!({ "hostRef": input.optional_host_ref("hostRef")? }),
        MAX_RESPONSE_BYTES,
    )?;
    let mut data = json!({});
    if let Some(project) = response.get("project") {
        data["project"] = describe_project(project);
    }
    Ok(data)
}

struct PurposeAction {
    action: &'static str,
    required: &'static [&'static str],
    optional: &'static [&'static str],
}

impl PurposeAction {
    fn new(
        action: &'static str,
        required: &'static [&'static str],
        optional: &'static [&'static str],
    ) -> Self {
        Self {
            action,
            required,
            optional,
        }
    }

    fn parse(name: &str, tag: bool) -> Option<Self> {
        const BASIC: &[&str] = &["action", "projectId"];
        const PURPOSE_VERSIONED: &[&str] = &[
            "action",
            "projectId",
            "purposeId",
            "commandId",
            "expectedVersion",
        ];
        const TAG_VERSIONED: &[&str] = &[
            "action",
            "projectId",
            "tagId",
            "commandId",
            "expectedVersion",
        ];
        let versioned = if tag {
            TAG_VERSIONED
        } else {
            PURPOSE_VERSIONED
        };
        let identity = if tag {
            &["action", "projectId", "tagId"]
        } else {
            &["action", "projectId", "purposeId"]
        };
        match name {
            "list" => Some(Self::new("LIST", BASIC, &[])),
            "enable" if !tag => Some(Self::new(
                "ENABLE",
                &["action", "projectId", "commandId", "name"],
                &[],
            )),
            "create" if tag => Some(Self::new(
                "CREATE",
                &["action", "projectId", "commandId", "name"],
                &["workId", "workKind", "color"],
            )),
            "update" if tag => Some(Self::new("UPDATE", TAG_VERSIONED, &["name", "color"])),
            "attach" | "detach" => Some(Self::assignment(name, tag)),
            "preview_retire" => Some(Self::new("PREVIEW_RETIRE", identity, &[])),
            "retire" => Some(Self::new("RETIRE", versioned, &[])),
            "undo_retire" => Some(Self::new("UNDO_RETIRE", versioned, &[])),
            _ => None,
        }
    }

    fn assignment(name: &str, tag: bool) -> Self {
        let required = if tag {
            &[
                "action",
                "projectId",
                "tagId",
                "workId",
                "workKind",
                "commandId",
            ]
        } else {
            &[
                "action",
                "projectId",
                "purposeId",
                "workId",
                "workKind",
                "commandId",
            ]
        };
        let action = if name == "attach" { "ATTACH" } else { "DETACH" };
        Self::new(action, required, &[])
    }

    fn request(&self, input: &Input<'_>, tag: bool) -> ToolResult {
        input.fields(self.required, self.optional)?;
        let purpose_id = input.optional_id(if tag { "tagId" } else { "purposeId" })?;
        let work_id = input.optional_id("workId")?;
        let work = input.optional_text("workKind")?;
        let work = work
            .map(|kind| work_kind(kind).ok_or_else(|| input.invalid()))
            .transpose()?;
        let name = input.optional_purpose_name("name")?;
        let color = color(input)?;
        if work_id.is_some() != work.is_some() {
            return Err(input.invalid());
        }
        let missing_edits = name.is_none() && color.is_none();
        if self.action == "UPDATE" && missing_edits {
            return Err(input.invalid());
        }

        Ok(json!({
            "action": format!("CATALOG_PURPOSE_ACTION_{}", self.action),
            "projectId": input.id("projectId")?, "commandId": input.optional_id("commandId")?,
            "purposeId": purpose_id, "name": name, "color": color, "workKind": work,
            "workId": work_id, "expectedVersion": input.optional_version("expectedVersion")?,
        }))
    }
}

fn color<'a>(input: &Input<'a>) -> Result<Option<&'a str>, super::ToolError> {
    let color = input.optional_bounded_text("color", 7, 7)?;
    if color.is_some_and(|value| {
        !value
            .strip_prefix('#')
            .is_some_and(|hex| hex.bytes().all(|byte| byte.is_ascii_hexdigit()))
    }) {
        return Err(input.invalid());
    }
    Ok(color)
}

fn update_purpose(input: Input<'_>, ctx: &mut Context, tag: bool) -> ToolResult {
    let operation =
        PurposeAction::parse(input.text("action")?, tag).ok_or_else(|| input.invalid())?;
    let request = operation.request(&input, tag)?;
    let response = ctx.rpc_bounded(
        "BoardCatalogService/ManagePurpose",
        request,
        MAX_RESPONSE_BYTES,
    )?;
    let mut data = json!({ "projectId": input.id("projectId")? });
    copy_fields(&mut data, &response, &["affectedWorks"]);
    let list = rows(&response, "purposes");
    if tag {
        let list: Vec<_> = list.iter().map(describe_tag).collect();
        data["tags"] = json!(list);
        if let Some(purpose) = response.get("purpose") {
            data["tag"] = describe_tag(purpose);
        }
        copy_fields(&mut data, &response, &["created"]);
        if let Some(work_id) = input.optional_id("workId")? {
            data["workId"] = json!(work_id);
        }
        if let Some(work) = input.optional_text("workKind")? {
            data["workKind"] = json!(work);
        }
    } else {
        let list: Vec<_> = list.iter().map(describe_purpose).collect();
        data["purposes"] = json!(list);
        if let Some(purpose) = response.get("purpose") {
            data["purpose"] = describe_purpose(purpose);
        }
    }
    Ok(data)
}

#[cfg(test)]
mod tests;
