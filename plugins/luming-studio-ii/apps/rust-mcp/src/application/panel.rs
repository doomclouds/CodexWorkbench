mod input;
mod operations;
mod transfers;

use crate::application::ToolResult;
use crate::domain::ToolError;
use crate::ports::{PanelBody, PanelPort, PanelRequest, PanelView, ViewUpdate};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard};

use self::input::{Action, Input, Request};
use self::operations::Operation;
use self::transfers::Transfers;

const CHUNK_BYTES: usize = 128 * 1024;
const MAX_UPLOAD: u64 = 128 * 1024 * 1024;
const MAX_REPLY: u64 = MAX_UPLOAD + 32 * 1024;
const MAX_SESSIONS: usize = 32;
const SESSION_LIFETIME: u64 = 30 * 60_000;
const PROTOBUF: &str = "application/protobuf";
const ARCHIVE: &str = "application/zip";

type PanelResult<T> = Result<T, ToolError>;
type Sessions = HashMap<String, Lease>;

#[derive(Default)]
pub(crate) struct PanelState {
    sessions: Mutex<Sessions>,
    stopped: AtomicBool,
    transfers: Transfers,
}

#[derive(Clone)]
struct Lease {
    id: String,
    expires_at: u64,
    board_id: Option<String>,
    view: Option<ViewBinding>,
}

#[derive(Clone)]
struct ViewBinding {
    id: String,
    sequence: u64,
}

fn invalid(message: impl Into<String>) -> ToolError {
    ToolError::new("INVALID_ARGUMENT", message)
}

fn schema_error(error: ToolError) -> ToolError {
    ToolError::new("INVALID_PARAMS", error.message)
}

fn too_large(message: impl Into<String>) -> ToolError {
    ToolError::new("TOO_LARGE", message)
}

fn unavailable(message: impl Into<String>) -> ToolError {
    ToolError::new("UNAVAILABLE", message)
}

fn expired() -> ToolError {
    ToolError::new("SESSION_EXPIRED", "Studio 面板会话已过期，请重新连接。")
}

fn check_cancel(cancelled: &dyn Fn() -> bool) -> PanelResult<()> {
    if cancelled() {
        return Err(unavailable("Studio 面板请求已取消。"));
    }
    Ok(())
}

pub(crate) fn call(
    name: &str,
    args: &Value,
    port: &dyn PanelPort,
    state: &PanelState,
    cancelled: &dyn Fn() -> bool,
) -> ToolResult {
    check_cancel(cancelled)?;
    if name == "studio_open" {
        let input = input::open(args).map_err(schema_error)?;
        let session = state.connect(input.board_id, port, cancelled)?;
        let mut reply = json!({ "content": [], "structuredContent": { "ok": true, "data": {} }, "_meta": {"session": session } });
        if let Some(board) = input.board_id {
            reply["structuredContent"]["data"]["boardId"] = json!(board);
        }
        if let Some(project) = input.project_id {
            reply["structuredContent"]["data"]["projectId"] = json!(project);
        }
        return Ok(reply);
    }

    let result = match input::bridge(args).map_err(schema_error)? {
        Input::Connect(board) => json!({ "session": state.connect(board, port, cancelled)? }),
        Input::Session(id, action) => state.action(id, action, port, cancelled)?,
    };
    Ok(json!({ "content": [], "structuredContent": { "ok": true }, "_meta": result }))
}

impl PanelState {
    fn lock(&self) -> PanelResult<MutexGuard<'_, Sessions>> {
        self.sessions
            .lock()
            .map_err(|_| unavailable("无法取得 Studio 面板状态。"))
    }

    fn connect(
        &self,
        board_id: Option<&str>,
        port: &dyn PanelPort,
        cancelled: &dyn Fn() -> bool,
    ) -> PanelResult<Value> {
        let now = port.now().map_err(unavailable)?;
        self.retire_expired(now, port)?;
        let session = Lease {
            id: port.allocate_id(),
            expires_at: now + SESSION_LIFETIME,
            board_id: board_id.map(str::to_owned),
            view: None,
        };
        self.insert(&session)?;
        match self.activate(&session, port, cancelled) {
            Ok(()) => Ok(json!({ "id": session.id, "expiresAtMillis": session.expires_at })),
            Err(error) => {
                let retired = self.close_session(&session.id, port);
                let closed = port.close_lease(&session.id).map_err(unavailable);
                retired.and(closed)?;
                Err(error)
            }
        }
    }

    fn retire_expired(&self, now: u64, port: &dyn PanelPort) -> PanelResult<()> {
        let ids: Vec<_> = self
            .lock()?
            .values()
            .filter(|session| session.expires_at <= now)
            .map(|session| session.id.clone())
            .collect();
        for id in ids {
            self.close_session(&id, port)?;
        }
        Ok(())
    }

    fn insert(&self, session: &Lease) -> PanelResult<()> {
        let mut sessions = self.lock()?;
        if self.stopped.load(Ordering::Acquire) {
            return Err(expired());
        }
        if sessions.len() >= MAX_SESSIONS {
            return Err(too_large("打开的 Studio 面板数已达到上限。"));
        }
        sessions.insert(session.id.clone(), session.clone());
        Ok(())
    }

    fn activate(
        &self,
        session: &Lease,
        port: &dyn PanelPort,
        cancelled: &dyn Fn() -> bool,
    ) -> PanelResult<()> {
        check_cancel(cancelled)?;
        port.open_lease(&session.id, session.expires_at)
            .map_err(unavailable)?;
        check_cancel(cancelled)?;
        self.read(&session.id, port).map(|_| ())
    }

    fn read(&self, id: &str, port: &dyn PanelPort) -> PanelResult<Lease> {
        let now = port.now().map_err(unavailable)?;
        let session = self.lock()?.get(id).cloned();
        match session {
            Some(session) if now < session.expires_at => Ok(session),
            _ => {
                self.close_session(id, port)?;
                Err(expired())
            }
        }
    }

    fn close_session(&self, id: &str, port: &dyn PanelPort) -> PanelResult<()> {
        let session = self.lock()?.remove(id);
        let transfer_result = self.transfers.close_session(id);
        let Some(session) = session else {
            return transfer_result;
        };
        let clear = session.view.map_or(Ok(()), |view| {
            port.update_view(ViewUpdate {
                session_id: id,
                view_id: &view.id,
                sequence: view.sequence,
                expires_at: session.expires_at,
                state: None,
            })
        });
        let closed = port.close_lease(id).map_err(unavailable);
        transfer_result.and(clear).and(closed)
    }

    pub(crate) fn close(&self, port: &dyn PanelPort) -> PanelResult<()> {
        self.stopped.store(true, Ordering::Release);
        let ids: Vec<_> = self.lock()?.keys().cloned().collect();
        let mut result = Ok(());
        for id in ids {
            result = result.and(self.close_session(&id, port));
        }
        result
    }

    fn action(
        &self,
        id: &str,
        action: Action<'_>,
        port: &dyn PanelPort,
        cancelled: &dyn Fn() -> bool,
    ) -> PanelResult<Value> {
        let session = self.read(id, port)?;
        match action {
            Action::Request(request) => self.request(&session, request, port, cancelled),
            Action::View {
                view_id,
                sequence,
                state,
            } => {
                self.update_view(&session, view_id, sequence, state, port)?;
                Ok(json!({}))
            }
            Action::Asset { board_id, asset_id } => {
                self.asset(&session, board_id, asset_id, port, cancelled)
            }
            Action::Upload(upload) => {
                let transfer = self.transfers.upload(id, upload, port)?;
                self.read(id, port)?;
                Ok(json!({ "transfer": transfer }))
            }
            Action::Download {
                transfer_id,
                offset,
            } => Ok(json!({ "chunk": self.transfers.download(id, transfer_id, offset)? })),
            Action::Release(transfer_id) => {
                self.transfers.release(id, transfer_id)?;
                Ok(json!({}))
            }
            Action::Close => {
                self.close_session(id, port)?;
                Ok(json!({}))
            }
        }
    }

    fn update_view(
        &self,
        session: &Lease,
        view_id: &str,
        sequence: u64,
        state: Option<PanelView>,
        port: &dyn PanelPort,
    ) -> PanelResult<()> {
        if let Some(ref state) = state {
            scope(session, &state.board_id)?;
        }
        if !self.bind_view(&session.id, view_id, sequence, state.is_some())? {
            return Ok(());
        }
        port.update_view(ViewUpdate {
            session_id: &session.id,
            view_id,
            sequence,
            expires_at: session.expires_at,
            state,
        })
    }

    fn bind_view(
        &self,
        session_id: &str,
        view_id: &str,
        sequence: u64,
        has_state: bool,
    ) -> PanelResult<bool> {
        let mut sessions = self.lock()?;
        let session = sessions.get_mut(session_id).ok_or_else(expired)?;
        if let Some(binding) = &session.view {
            if binding.id != view_id {
                return Err(invalid("请求视图不属于当前面板。"));
            }
            if sequence < binding.sequence {
                return Ok(false);
            }
        } else if !has_state {
            return Ok(false);
        }

        session.view = Some(ViewBinding {
            id: view_id.to_owned(),
            sequence,
        });
        Ok(true)
    }

    fn request(
        &self,
        session: &Lease,
        input: Request<'_>,
        port: &dyn PanelPort,
        cancelled: &dyn Fn() -> bool,
    ) -> PanelResult<Value> {
        let operation = operations::operation(input.service, input.method)?;
        validate_request(&input, &operation)?;
        let dispatch = Dispatch {
            session,
            input: &input,
            operation: &operation,
            port,
            cancelled,
        };
        if let Some(id) = input.upload_id {
            return self.transfers.with_upload(
                &session.id,
                id,
                operation.max_bytes,
                |file, size| self.dispatch(&dispatch, PanelBody::Uploaded(file, size)),
            );
        }
        let body = input.body.map(transfers::decode).transpose()?;
        self.dispatch(
            &dispatch,
            body.as_deref().map_or(PanelBody::None, PanelBody::Inline),
        )
    }

    fn dispatch<'a>(&self, call: &Dispatch<'a>, mut body: PanelBody<'a>) -> PanelResult<Value> {
        let operation = call.operation;
        if operation.board_scoped
            && let Some(board) = &call.session.board_id
        {
            let valid = call
                .port
                .validate_board(call.input.service, call.input.method, board, &mut body)
                .map_err(|_| invalid("面板请求包含无效的白板消息。"))?;
            if !valid {
                return Err(invalid("请求白板不属于当前面板。"));
            }
        }
        check_cancel(call.cancelled)?;
        self.read(&call.session.id, call.port)?;
        let media = if operation.archive { ARCHIVE } else { PROTOBUF };
        let request = PanelRequest {
            method: "POST",
            path: &operation.path,
            content_type: Some(media),
            command_id: call.input.command_id,
            body,
        };
        self.forward(&call.session.id, request, call.port, call.cancelled)
    }

    fn asset(
        &self,
        session: &Lease,
        board_id: &str,
        asset_id: &str,
        port: &dyn PanelPort,
        cancelled: &dyn Fn() -> bool,
    ) -> PanelResult<Value> {
        if scope(session, board_id).is_err() {
            return Err(invalid("素材不属于当前面板的白板。"));
        }
        let path = format!("/studio-archive-assets/{board_id}/{asset_id}");
        let request = PanelRequest {
            method: "GET",
            path: &path,
            content_type: None,
            command_id: None,
            body: PanelBody::None,
        };
        self.forward(&session.id, request, port, cancelled)
    }

    fn forward(
        &self,
        session: &str,
        request: PanelRequest<'_>,
        port: &dyn PanelPort,
        cancelled: &dyn Fn() -> bool,
    ) -> PanelResult<Value> {
        check_cancel(cancelled)?;
        let response = port.request_panel(request).map_err(unavailable)?;
        let result = self.transfers.receive(session, response, port, cancelled)?;
        self.read(session, port)?;
        Ok(json!({ "response": result }))
    }
}

struct Dispatch<'a> {
    session: &'a Lease,
    input: &'a Request<'a>,
    operation: &'a Operation,
    port: &'a dyn PanelPort,
    cancelled: &'a dyn Fn() -> bool,
}

fn validate_request(input: &Request<'_>, operation: &Operation) -> PanelResult<()> {
    if input.body.is_some() && input.upload_id.is_some() {
        return Err(invalid("内联内容和分块上传只能使用一种。"));
    }
    if operation.archive != input.command_id.is_some() {
        return Err(invalid("归档导入必须携带原命令 ID。"));
    }
    if operation.archive && input.body.is_none() && input.upload_id.is_none() {
        return Err(invalid("缺少需要导入的归档文件。"));
    }
    Ok(())
}

fn scope(session: &Lease, board_id: &str) -> PanelResult<()> {
    if session
        .board_id
        .as_deref()
        .is_some_and(|board| board != board_id)
    {
        return Err(invalid("请求白板不属于当前面板。"));
    }
    Ok(())
}

#[cfg(test)]
mod tests;
