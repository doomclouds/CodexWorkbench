use crate::domain::ToolError;
use crate::ports::{
    PanelBody, PanelPort, PanelRequest, PanelResponse, PanelSpool, PortResult, SpoolFile,
    ViewUpdate,
};
use crate::protocol;
use prost_reflect::DynamicMessage;
use serde_json::json;
use std::borrow::Cow;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use super::runtime::{RequestBody, RequestIdentity, Runtime, StreamRequest};

const VIEW_ROUTE: &str = "/luming.studio.v1.McpPanelViewService/UpdatePanelView";

impl SpoolFile for File {}

impl PanelPort for Runtime {
    fn now(&self) -> PortResult<u64> {
        let elapsed = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(message)?;
        u64::try_from(elapsed.as_millis()).map_err(message)
    }

    fn allocate_id(&self) -> String {
        uuid::Uuid::new_v4().to_string()
    }

    fn create_spool(&self) -> PortResult<PanelSpool> {
        let file = tempfile::tempfile().map_err(message)?;
        Ok(Box::new(file))
    }

    fn open_lease(&self, id: &str, expires_at: u64) -> PortResult<()> {
        self.open_panel_session(id, expires_at)
    }

    fn close_lease(&self, id: &str) -> PortResult<()> {
        self.close_panel_session(id)
    }

    fn update_view(&self, update: ViewUpdate<'_>) -> Result<(), ToolError> {
        let timeout = if update.state.is_some() {
            Duration::from_secs(90)
        } else {
            Duration::from_secs(2)
        };
        let bytes = view_bytes(update).map_err(ToolError::unavailable)?;
        let response = self
            .request_with_timeout(
                "POST",
                VIEW_ROUTE,
                &bytes,
                Some("application/protobuf"),
                RequestIdentity::Owner,
                (16 * 1024, timeout),
            )
            .map_err(ToolError::unavailable)?;
        if !(200..300).contains(&response.status) {
            return Err(ToolError::http(response.status));
        }
        Ok(())
    }

    fn request_panel(&self, request: PanelRequest<'_>) -> PortResult<PanelResponse> {
        let body = match request.body {
            PanelBody::None => RequestBody::Empty,
            PanelBody::Inline(bytes) => RequestBody::Bytes(bytes),
            PanelBody::Uploaded(file, len) => RequestBody::Reader { reader: file, len },
        };
        let response = self.stream(StreamRequest {
            method: request.method,
            path: request.path,
            body,
            content_type: request.content_type,
            identity: RequestIdentity::Owner,
            command_id: request.command_id,
        })?;
        let content_type = response.header("content-type").map(str::to_owned);
        let content_length = response.header("content-length").map(str::to_owned);
        Ok(PanelResponse {
            status: response.status,
            content_type,
            content_length,
            body: response.body,
        })
    }

    fn validate_board(
        &self,
        service: &str,
        method: &str,
        board_id: &str,
        body: &mut PanelBody<'_>,
    ) -> PortResult<bool> {
        let descriptor = protocol::descriptor(&format!("/{service}/{method}"))?.input();
        let field = descriptor
            .get_field_by_name("board_id")
            .ok_or_else(|| format!("Missing board_id on {service}/{method}"))?;
        let bytes = board_bytes(body)?;
        let message = DynamicMessage::decode(descriptor, bytes.as_ref()).map_err(message)?;
        Ok(message.get_field(&field).as_str() == Some(board_id))
    }
}

type BoardBytes<'a> = Cow<'a, [u8]>;

fn board_bytes<'a>(body: &'a mut PanelBody<'_>) -> PortResult<BoardBytes<'a>> {
    match body {
        PanelBody::None => Ok(Cow::Borrowed(&[])),
        PanelBody::Inline(bytes) => Ok(Cow::Borrowed(bytes)),
        PanelBody::Uploaded(file, len) => {
            let capacity = usize::try_from(*len).map_err(message)?;
            let mut bytes = Vec::with_capacity(capacity);
            Read::take(&mut **file, *len)
                .read_to_end(&mut bytes)
                .map_err(message)?;
            file.seek(SeekFrom::Start(0)).map_err(message)?;
            if bytes.len() != capacity {
                return Err("Studio 上传内容未完成。".to_owned());
            }
            Ok(Cow::Owned(bytes))
        }
    }
}

fn view_bytes(update: ViewUpdate<'_>) -> PortResult<Vec<u8>> {
    let mut body = json!({
        "sessionId": update.session_id,
        "viewId": update.view_id,
        "sequence": update.sequence.to_string(),
        "sessionExpiresAtMillis": update.expires_at.to_string(),
    });
    match update.state {
        Some(view) => body["state"] = serde_json::to_value(view).map_err(message)?,
        None => body["clear"] = json!(true),
    }
    protocol::encode(&protocol::descriptor(VIEW_ROUTE)?, body)
}

fn message(error: impl std::fmt::Display) -> String {
    error.to_string()
}
