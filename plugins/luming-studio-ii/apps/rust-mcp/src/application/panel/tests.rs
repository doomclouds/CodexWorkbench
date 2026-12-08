use super::{CHUNK_BYTES, PanelState, call, transfers};
use crate::application::ToolResult;
use crate::domain::ToolError;
use crate::ports::{
    PanelBody, PanelPort, PanelRequest, PanelResponse, PanelSpool, PortResult, SpoolFile,
    ViewUpdate,
};
use serde_json::{Value, json};
use std::io::{Cursor, Read};
use std::sync::atomic::{AtomicU64, Ordering};

#[derive(Default)]
struct Backend {
    uid: AtomicU64,
    now: AtomicU64,
    view_calls: AtomicU64,
    lease_calls: AtomicU64,
}

impl SpoolFile for Cursor<Vec<u8>> {}

impl PanelPort for Backend {
    fn now(&self) -> PortResult<u64> {
        Ok(self.now.load(Ordering::SeqCst))
    }

    fn allocate_id(&self) -> String {
        let id = self.uid.fetch_add(1, Ordering::SeqCst) + 1;
        format!("00000000-0000-4000-8000-{id:012}")
    }

    fn create_spool(&self) -> PortResult<PanelSpool> {
        Ok(Box::new(Cursor::new(Vec::new())))
    }

    fn open_lease(&self, _id: &str, _expires_at: u64) -> PortResult<()> {
        self.lease_calls.fetch_add(1, Ordering::SeqCst);
        Ok(())
    }

    fn close_lease(&self, _id: &str) -> PortResult<()> {
        self.lease_calls.fetch_add(1, Ordering::SeqCst);
        Ok(())
    }

    fn update_view(&self, _update: ViewUpdate<'_>) -> Result<(), ToolError> {
        self.view_calls.fetch_add(1, Ordering::SeqCst);
        Ok(())
    }

    fn request_panel(&self, request: PanelRequest<'_>) -> PortResult<PanelResponse> {
        let mut bytes = Vec::new();
        match request.body {
            PanelBody::None if request.method == "GET" => bytes.resize(CHUNK_BYTES + 4, 7),
            PanelBody::None => (),
            PanelBody::Inline(data) => bytes.extend_from_slice(data),
            PanelBody::Uploaded(reader, len) => {
                Read::take(reader, len)
                    .read_to_end(&mut bytes)
                    .map_err(|error| error.to_string())?;
            }
        }
        Ok(PanelResponse {
            status: 200,
            content_type: Some("application/protobuf".to_owned()),
            content_length: Some(bytes.len().to_string()),
            body: Box::new(Cursor::new(bytes)),
        })
    }

    fn validate_board(
        &self,
        _service: &str,
        _method: &str,
        board_id: &str,
        body: &mut PanelBody<'_>,
    ) -> PortResult<bool> {
        Ok(matches!(body, PanelBody::Inline(bytes) if *bytes == board_id.as_bytes()))
    }
}

#[derive(Default)]
struct Harness {
    backend: Backend,
    state: PanelState,
}

impl Harness {
    fn open(&self, args: Value) -> Result<String, ToolError> {
        let result = call("studio_open", &args, &self.backend, &self.state, &|| false)?;
        assert_eq!(
            result["structuredContent"]["data"]["projectId"],
            args["projectId"]
        );
        Ok(field(&result["_meta"]["session"], "id"))
    }

    fn bridge(&self, id: &str, mut args: Value) -> ToolResult {
        args["version"] = json!(1);
        args["sessionId"] = json!(id);
        call(
            "studio_app_request",
            &args,
            &self.backend,
            &self.state,
            &|| false,
        )
        .map(|value| value["_meta"].clone())
    }

    fn expect_failure(&self, id: &str, args: Value, code: &str) {
        assert!(matches!(self.bridge(id, args), Err(error) if error.code == code));
    }
}

fn field(value: &Value, field: &str) -> String {
    value[field].as_str().unwrap_or_default().to_owned()
}

#[test]
fn scoped_requests_and_expiration_preserve_the_lease() -> Result<(), ToolError> {
    let actor = Harness::default();
    let id = actor.open(json!({"boardId":"b1","projectId":"p1"}))?;
    let request = |body| {
        json!({
            "action":"request", "service":"luming.studio.v1.WhiteboardService", "method":"GetBoardScene", "body": body
        })
    };
    let response = actor.bridge(&id, request("YjE="))?;
    assert_eq!(response["response"]["body"], "YjE=");
    actor.expect_failure(&id, request("YjI="), "INVALID_ARGUMENT");
    actor.expect_failure(&id, json!({
        "action":"request", "service":"luming.studio.v1.McpPanelViewService", "method":"ReadPanelView"
    }), "INVALID_ARGUMENT");
    actor.backend.now.store(30 * 60_000, Ordering::SeqCst);
    actor.expect_failure(&id, json!({"action":"close"}), "SESSION_EXPIRED");
    assert_eq!(actor.backend.lease_calls.load(Ordering::SeqCst), 2);
    Ok(())
}

#[test]
fn complete_upload_is_consumed_once_and_cannot_cross_panels() -> Result<(), ToolError> {
    let actor = Harness::default();
    let owner = actor.open(json!({}))?;
    let other = actor.open(json!({}))?;
    let start = actor.bridge(
        &owner,
        json!({"action":"upload","offset":0,"size":4,"data":"YWI="}),
    )?;
    let transfer = field(&start["transfer"], "transferId");
    let request = || {
        json!({
            "action":"request", "service":"luming.studio.v1.BoardArchiveService","method":"ImportBoardArchive",
            "uploadId":transfer, "commandId":"archive-example"
        })
    };
    actor.expect_failure(&owner, request(), "INVALID_ARGUMENT");
    actor.expect_failure(&other, request(), "INVALID_ARGUMENT");
    let next = actor.bridge(
        &owner,
        json!({"action":"upload","transferId":transfer,"offset":2,"size":4,"data":"Y2Q="}),
    )?;
    assert_eq!(next["transfer"]["nextOffset"], 4);
    assert_eq!(
        actor.bridge(&owner, request())?["response"]["body"],
        "YWJjZA=="
    );
    actor.expect_failure(&owner, request(), "INVALID_ARGUMENT");
    Ok(())
}

#[test]
fn large_asset_download_has_bounded_chunks_and_session_ownership() -> Result<(), ToolError> {
    let actor = Harness::default();
    let owner = actor.open(json!({"boardId":"b1"}))?;
    let other = actor.open(json!({}))?;
    let response = actor.bridge(
        &owner,
        json!({"action":"asset","boardId":"b1","assetId":"image"}),
    )?;
    let transfer = field(&response["response"], "downloadId");
    assert_eq!(response["response"]["size"], CHUNK_BYTES + 4);
    let read = |offset| json!({"action":"download","transferId":transfer,"offset":offset});
    actor.expect_failure(&other, read(0), "INVALID_ARGUMENT");
    let first = actor.bridge(&owner, read(0))?;
    let data = transfers::decode(&field(&first["chunk"], "data"))?;
    assert_eq!(data, vec![7; CHUNK_BYTES]);
    assert_eq!(first["chunk"]["nextOffset"], CHUNK_BYTES);
    assert_eq!(first["chunk"]["done"], false);
    let last = actor.bridge(&owner, read(CHUNK_BYTES))?;
    assert_eq!(
        transfers::decode(&field(&last["chunk"], "data"))?,
        vec![7; 4]
    );
    assert_eq!(last["chunk"]["done"], true);
    actor.bridge(&owner, json!({"action":"close"}))?;
    actor.expect_failure(&owner, read(0), "SESSION_EXPIRED");
    Ok(())
}

#[test]
fn view_updates_ignore_old_sequences_and_close_clears_binding() -> Result<(), ToolError> {
    let actor = Harness::default();
    let id = actor.open(json!({"boardId":"b1"}))?;
    let view = |name, sequence| {
        json!({
            "action":"view", "viewId":name, "sequence":sequence,
            "state":{"boardId":"b1","selectedIds":[],"selectedCount":0,"viewport":{"x":0,"y":0,"zoom":1}},
        })
    };
    actor.bridge(&id, view("first", 2))?;
    actor.bridge(&id, view("first", 1))?;
    actor.expect_failure(&id, view("other", 3), "INVALID_ARGUMENT");
    actor.bridge(&id, json!({"action":"close"}))?;
    assert_eq!(actor.backend.view_calls.load(Ordering::SeqCst), 2);
    Ok(())
}
