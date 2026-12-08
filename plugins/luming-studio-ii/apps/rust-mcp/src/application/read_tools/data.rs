use super::{Context, ToolError, ToolResult, error, invalid, rows, selected_fields, text};
use serde_json::{Value, json};

const GET_SCENE: &str = "WhiteboardService/GetBoardScene";
const GET_VERSION: &str = "BoardHistoryService/GetBoardVersionScene";
const GET_PAYLOADS: &str = "WhiteboardService/GetObjectPayloads";
const GET_VERSION_PAYLOADS: &str = "BoardHistoryService/GetBoardVersionPayloads";

pub(super) const BODIES: &[&str] = &[
    "text",
    "document",
    "embed",
    "todo",
    "table",
    "image",
    "video",
    "link",
    "sticker",
    "ink",
    "extension",
    "svg",
];

pub(super) struct Snapshot {
    board: String,
    pub(super) revision: String,
    pub(super) scene: Value,
}

impl Snapshot {
    pub(super) fn objects(&self) -> &[Value] {
        rows(&self.scene, "objects")
    }

    pub(super) fn object(&self, id: &str) -> Option<&Value> {
        self.objects()
            .iter()
            .find(|object| text(object, "objectId") == id)
    }

    pub(super) fn summary(&self) -> Value {
        let access = &self.scene["access"];
        json!({
            "id": self.board, "title": text(&self.scene, "title"), "revision": self.revision,
            "canEdit": access["canEdit"] == true, "trashed": access["trashed"] == true,
        })
    }
}

pub(super) fn snapshot(
    ctx: &mut Context,
    board: &str,
    revision: Option<&str>,
    precise: bool,
) -> Result<Snapshot, ToolError> {
    let response = if let Some(version) = revision {
        ctx.rpc_bounded(
            GET_VERSION,
            json!({"boardId": board, "revision": version}),
            8 * 1024 * 1024,
        )
    } else {
        ctx.rpc_bounded(GET_SCENE, json!({"boardId": board}), 8 * 1024 * 1024)
    }?;
    let scene = response["scene"].clone();
    if scene.is_null() {
        return Err(no_scene(revision.is_some(), precise));
    }

    let actual = text(&scene, "boardRevision");
    if text(&scene, "boardId") != board || actual.is_empty() {
        return Err(if precise {
            unusable()
        } else {
            no_scene(false, false)
        });
    }
    if revision.is_some_and(|expected| actual != expected) {
        return Err(if precise {
            unusable()
        } else {
            error("CONFLICT", "返回的保存版次与请求不一致。")
        });
    }

    Ok(Snapshot {
        board: board.to_owned(),
        revision: actual.to_owned(),
        scene,
    })
}

fn no_scene(historical: bool, precise: bool) -> ToolError {
    match (historical, precise) {
        (_, false) => error("NOT_FOUND", "这块白板或指定的保存版次已不可读取。"),
        (false, true) => error("NOT_FOUND", "白板不可读取。"),
        (true, true) => error(
            "VERSION_NOT_FOUND",
            "此白板修订已不可读取，请确认保留版本。",
        ),
    }
}

pub(super) fn unusable() -> ToolError {
    error("UNAVAILABLE", "服务返回的白板、对象或版本无法核对。")
}

fn request_payloads(
    ctx: &mut Context,
    snapshot: &Snapshot,
    ids: &[&str],
    version: Option<&str>,
    bytes: usize,
) -> ToolResult {
    if let Some(version) = version {
        return ctx.rpc_bounded(
            GET_VERSION_PAYLOADS,
            json!({
                "boardId": snapshot.board, "objectIds": ids, "revision": version,
            }),
            bytes,
        );
    }

    ctx.rpc_bounded(
        GET_PAYLOADS,
        json!({"boardId": snapshot.board, "objectIds": ids}),
        bytes,
    )
}

pub(super) struct Payloads {
    pub(super) values: Vec<(String, Value)>,
    pub(super) missing: Vec<String>,
}

impl Payloads {
    pub(super) fn get(&self, id: &str) -> Option<&Value> {
        self.values
            .iter()
            .find(|(key, _)| key == id)
            .map(|(_, value)| value)
    }
}

pub(super) fn stored_payloads(
    ctx: &mut Context,
    snapshot: &Snapshot,
    objects: &[&Value],
    version: Option<&str>,
    precise: bool,
) -> Result<Payloads, ToolError> {
    let requested: Vec<_> = objects
        .iter()
        .filter(|item| item.get("payloadVersion").is_some())
        .map(|item| text(item, "objectId"))
        .collect();
    let mut values = Payloads {
        values: Vec::new(),
        missing: Vec::new(),
    };
    if requested.is_empty() {
        return Ok(values);
    }

    let cap = if precise {
        24 * 1024 * 1024
    } else {
        4 * 1024 * 1024
    };
    let response = request_payloads(ctx, snapshot, &requested, version, cap)?;
    validate_payload_reply(&response, &snapshot.board, version, precise)?;
    for item in rows(&response, "results") {
        let id = text(item, "objectId");
        let expected = objects.iter().find(|object| text(object, "objectId") == id);
        let Some(selected) = expected else { continue };
        if let Some(payload) = item.get("payload")
            && validate_payload(payload, selected, precise)?
        {
            values.values.push((id.to_owned(), payload.clone()));
        }
    }
    values.missing = requested
        .into_iter()
        .filter(|id| values.get(id).is_none())
        .map(str::to_owned)
        .collect();
    if precise && !values.missing.is_empty() {
        return Err(error(
            "PAYLOAD_UNAVAILABLE",
            "无法读取目标对象在此修订的正文。",
        ));
    }

    Ok(values)
}

fn validate_payload(payload: &Value, object: &Value, precise: bool) -> Result<bool, ToolError> {
    let expected = object.get("payloadVersion");
    let matches = expected.is_some() && payload.get("payloadVersion") == expected;
    if precise && !matches {
        return Err(unusable());
    }
    if precise && !BODIES.iter().any(|body| payload.get(body).is_some()) {
        return Err(unusable());
    }

    Ok(matches)
}

fn validate_payload_reply(
    response: &Value,
    board: &str,
    version: Option<&str>,
    precise: bool,
) -> Result<(), ToolError> {
    let correct = text(response, "boardId") == board
        && version.is_none_or(|expected| text(response, "revision") == expected);
    if !correct {
        return Err(if precise {
            unusable()
        } else {
            error("CONFLICT", "正文返回的白板或保存版次与请求不一致。")
        });
    }
    if precise && response["unavailable"] == true {
        return Err(no_scene(true, true));
    }

    Ok(())
}

pub(super) fn frozen(ctx: &mut Context, board: &str, id: &str, precise: bool) -> ToolResult {
    let response = ctx.rpc_bounded(
        "FeedbackService/GetThread",
        json!({
            "boardId": board, "threadId": id, "pageSize": 1,
        }),
        if precise { 128 * 1024 } else { 4 * 1024 * 1024 },
    )?;
    let thread = &response["thread"];
    if text(thread, "threadId") == id
        && let Some(anchor) = thread.get("anchor")
    {
        return Ok(anchor.clone());
    }

    Err(error(
        "NOT_FOUND",
        if precise {
            "当前白板上的反馈引用不可读取。"
        } else {
            "当前无法取得这条备注的冻结来源。"
        },
    ))
}

pub(super) fn frozen_revision(
    anchor: &Value,
    revision: Option<String>,
) -> Result<Option<String>, ToolError> {
    if anchor.is_null() {
        return Ok(revision);
    }
    let frozen = anchor["sourceBoardRevision"].as_str().unwrap_or("0");
    if revision.as_deref().is_some_and(|value| value != frozen) {
        return Err(invalid("请求修订与反馈冻结修订不同。"));
    }

    Ok(Some(frozen.to_owned()))
}

pub(super) fn frozen_target<'a>(
    anchor: &'a Value,
    object: &Value,
) -> Result<Option<&'a Value>, ToolError> {
    if anchor.is_null() {
        return Ok(None);
    }

    let target = &anchor["target"];
    if let Some(selection) = target.get("selection") {
        let reference = rows(selection, "objects")
            .iter()
            .find(|reference| reference["objectId"] == object["objectId"])
            .ok_or_else(out_of_scope)?;
        return verify_frozen_versions(reference, object, true).map(|()| None);
    }
    if let Some(point) = target.get("objectPoint") {
        return verify_frozen_versions(point, object, false).map(|()| None);
    }
    if let Some(point) = target.get("contentPoint") {
        return verify_frozen_versions(point, object, true).map(|()| Some(point));
    }

    Err(error("OUT_OF_SCOPE", "该反馈未绑定可读取的对象。"))
}

fn out_of_scope() -> ToolError {
    error("OUT_OF_SCOPE", "对象不属于该反馈的冻结范围。")
}

fn verify_frozen_versions(
    reference: &Value,
    object: &Value,
    payload: bool,
) -> Result<(), ToolError> {
    if reference["objectId"] != object["objectId"] {
        return Err(out_of_scope());
    }
    let fields: &[&str] = if payload {
        &["geometryVersion", "payloadVersion"]
    } else {
        &["geometryVersion"]
    };
    if fields.iter().any(|field| {
        reference
            .get(field)
            .is_some_and(|expected| Some(expected) != object.get(field))
    }) {
        return Err(error("VERSION_NOT_FOUND", "反馈冻结的对象版本已无法核对。"));
    }

    Ok(())
}

pub(super) fn versions(
    ctx: &mut Context,
    board: &str,
    before: Option<&str>,
    limit: usize,
) -> ToolResult {
    let mut request = json!({"boardId": board, "limit": limit});
    if let Some(before) = before {
        request["beforeRevision"] = json!(before);
    }
    let response = ctx.rpc_bounded("BoardHistoryService/ListBoardVersions", request, 128 * 1024)?;
    if response["currentRevision"].is_null() {
        return Err(unusable());
    }

    Ok(response)
}

pub(super) fn version_json(version: &Value) -> Value {
    let mut data = selected_fields(
        version,
        &[
            "revision",
            "title",
            "savedAtMillis",
            "actorId",
            "changedObjectCount",
            "sourceRevision",
        ],
    );
    let revision = version["revision"].as_str().unwrap_or("undefined");
    let version_kind = text(version, "kind");
    let kind = version_kind
        .strip_prefix("BOARD_VERSION_KIND_")
        .unwrap_or(version_kind);
    data.insert("id".to_owned(), json!(format!("revision-{revision}")));
    data.insert(
        "kind".to_owned(),
        json!(if kind.is_empty() { "UNSPECIFIED" } else { kind }),
    );
    if version["actorKind"] == "BOARD_VERSION_ACTOR_KIND_AGENT" || version["actorKind"] == 1 {
        data.insert("actorKind".to_owned(), json!("agent"));
    }
    let actor = text(version, "actorName");
    if !actor.is_empty() {
        data.insert("actorName".to_owned(), json!(actor));
    }

    Value::Object(data)
}
