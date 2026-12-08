mod http;
mod identity;
mod lock;
mod process;
mod snapshot;

use self::identity::{Release, Service};
use self::lock::StartLock;
use self::process::Launch;
use std::collections::HashMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

#[derive(Clone)]
pub struct Runtime {
    inner: Arc<Inner>,
}

struct Inner {
    runtime_directory: PathBuf,
    data_root: PathBuf,
    actor: String,
    release: Release,
    client: ureq::Agent,
    state: Mutex<State>,
}

#[derive(Default)]
struct State {
    service: Option<Arc<Service>>,
    acquired: bool,
    panels: HashMap<String, Arc<PanelLease>>,
}

struct PanelLease {
    service: Arc<Service>,
    registration: Mutex<()>,
}

#[derive(Clone, Copy)]
pub enum RequestIdentity<'a> {
    Owner,
    Agent,
    AgentCreation(&'a str),
    AgentFeedback(&'a str),
}

pub enum RequestBody<'a> {
    Empty,
    Bytes(&'a [u8]),
    Reader {
        reader: &'a mut (dyn Read + Send),
        len: u64,
    },
}

pub struct StreamRequest<'a> {
    pub method: &'a str,
    pub path: &'a str,
    pub body: RequestBody<'a>,
    pub content_type: Option<&'a str>,
    pub identity: RequestIdentity<'a>,
    pub command_id: Option<&'a str>,
}

pub struct StreamResponse {
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub body: Box<dyn Read + Send + Sync>,
}

pub struct Response {
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

impl Response {
    pub fn header(&self, name: &str) -> Option<&str> {
        response_header(&self.headers, name)
    }
}

impl StreamResponse {
    pub fn header(&self, name: &str) -> Option<&str> {
        response_header(&self.headers, name)
    }
}

fn response_header<'a>(headers: &'a [(String, String)], name: &str) -> Option<&'a str> {
    headers
        .iter()
        .find(|(key, _)| key.eq_ignore_ascii_case(name))
        .map(|(_, value)| value.as_str())
}

impl<'a> RequestIdentity<'a> {
    fn allows(self, method: &str, path: &str) -> bool {
        if matches!(self, Self::Owner) {
            return matches!(method, "GET" | "POST");
        }
        if method != "POST" {
            return false;
        }
        match self {
            Self::Agent => matches!(
                path,
                "/luming.studio.v1.BoardSuggestionService/SubmitBoardSuggestion"
                    | "/luming.studio.v1.BoardSuggestionService/ChooseAgentBoardSuggestion"
                    | "/luming.studio.v1.BoardRoomService/ChangeAgentActivity"
                    | "/luming.studio.v1.BoardAgentWriteService/ApplyAgentBoardEdit"
                    | "/luming.studio.v1.BoardAgentWriteService/GetAgentBoardEditReceipt"
            ),
            Self::AgentCreation(_) => path == "/luming.studio.v1.BoardCatalogService/CreateBoard",
            Self::AgentFeedback(_) => matches!(
                path,
                "/luming.studio.v1.FeedbackService/ListThreads"
                    | "/luming.studio.v1.FeedbackService/GetThread"
                    | "/luming.studio.v1.FeedbackService/ApplyFeedback"
                    | "/luming.studio.v1.FeedbackService/GetFeedbackReceipt"
            ),
            Self::Owner => false,
        }
    }

    fn author(self) -> Option<(&'static str, &'a str)> {
        match self {
            Self::AgentCreation(id) => Some(("x-studio-agent-creator-id", id)),
            Self::AgentFeedback(id) => Some(("x-studio-feedback-agent-id", id)),
            _ => None,
        }
    }
}

impl Runtime {
    pub fn new(
        runtime_directory: PathBuf,
        data_root: PathBuf,
        actor: String,
    ) -> Result<Self, String> {
        let data_root = process::setup_data_root(&data_root).map_err(|error| error.to_string())?;
        let runtime_directory = runtime_directory
            .canonicalize()
            .map_err(|error| error.to_string())?;
        let release = Release::read(&runtime_directory)?;
        let inner = Inner {
            runtime_directory,
            data_root,
            actor,
            release,
            client: http::client(),
            state: Mutex::new(State::default()),
        };
        Ok(Self {
            inner: Arc::new(inner),
        })
    }

    pub fn open_html(&self) -> Box<dyn Read + Send> {
        self.inner.release.html.reader()
    }

    pub fn plugin_version(&self) -> &str {
        &self.inner.release.version
    }

    pub fn data_root(&self) -> &Path {
        &self.inner.data_root
    }

    fn state(&self) -> Result<MutexGuard<'_, State>, String> {
        self.inner
            .state
            .lock()
            .map_err(|_| String::from("Studio runtime state unavailable."))
    }

    fn service(&self) -> Result<Arc<Service>, String> {
        let mut state = self.state()?;
        if let Some(service) = &state.service {
            return Ok(service.clone());
        }
        let service = Arc::new(self.inner.acquire(!state.acquired)?);
        state.acquired = true;
        state.service = Some(service.clone());
        Ok(service)
    }

    fn invalidate(&self, service: &Arc<Service>) -> Result<(), String> {
        let mut state = self.state()?;
        if state
            .service
            .as_ref()
            .is_some_and(|cached| Arc::ptr_eq(cached, service))
        {
            state.service = None;
        }
        Ok(())
    }

    pub fn request(
        &self,
        method: &str,
        path: &str,
        body: &[u8],
        content_type: Option<&str>,
        identity: RequestIdentity<'_>,
        limit: usize,
    ) -> Result<Response, String> {
        let request = StreamRequest {
            method,
            path,
            body: request_body(method, body),
            content_type,
            identity,
            command_id: None,
        };
        self.stream(request)
            .and_then(|response| http::buffered(response, limit))
    }

    pub fn request_with_command(
        &self,
        method: &str,
        path: &str,
        body: &[u8],
        content_type: Option<&str>,
        identity: RequestIdentity<'_>,
        (limit, command_id): (usize, &str),
    ) -> Result<Response, String> {
        let request = StreamRequest {
            method,
            path,
            body: request_body(method, body),
            content_type,
            identity,
            command_id: Some(command_id),
        };
        self.stream(request)
            .and_then(|response| http::buffered(response, limit))
    }

    pub fn request_with_timeout(
        &self,
        method: &str,
        path: &str,
        body: &[u8],
        content_type: Option<&str>,
        identity: RequestIdentity<'_>,
        (limit, timeout): (usize, Duration),
    ) -> Result<Response, String> {
        let request = StreamRequest {
            method,
            path,
            body: request_body(method, body),
            content_type,
            identity,
            command_id: None,
        };
        self.forward(request, timeout)
            .and_then(|response| http::buffered(response, limit))
    }

    pub fn stream(&self, request: StreamRequest<'_>) -> Result<StreamResponse, String> {
        self.forward(request, http::REQUEST_TIMEOUT)
    }

    fn forward(
        &self,
        request: StreamRequest<'_>,
        timeout: Duration,
    ) -> Result<StreamResponse, String> {
        http::validate_operation(request.method, request.path, request.identity)?;
        let service = self.service()?;
        let response = http::forward(&self.inner.client, &service, request, timeout);
        if response
            .as_ref()
            .ok()
            .is_none_or(|response| response.status == 401)
        {
            self.invalidate(&service)?;
        }
        response
    }

    pub fn open_panel_session(&self, id: &str, expires_at_millis: u64) -> Result<(), String> {
        if !identity::valid_instance(id) {
            return Err(String::from("Invalid Studio panel identifier."));
        }
        let service = self.service()?;
        let lease = Arc::new(PanelLease {
            service,
            registration: Mutex::new(()),
        });
        let registration = lease
            .registration
            .lock()
            .map_err(|_| panel_lock_unavailable())?;
        self.state()?.panels.insert(id.to_owned(), lease.clone());
        let result =
            http::register_panel(&self.inner.client, &lease.service, id, expires_at_millis);
        drop(registration);
        if result.is_err() {
            self.invalidate(&lease.service)?;
        }
        result
    }

    pub fn close_panel_session(&self, id: &str) -> Result<(), String> {
        let lease = self.state()?.panels.remove(id);
        if let Some(lease) = lease {
            let _registration = lease
                .registration
                .lock()
                .map_err(|_| panel_lock_unavailable())?;
            http::close_panel(&self.inner.client, &lease.service, id)?;
        }
        Ok(())
    }
}

fn panel_lock_unavailable() -> String {
    String::from("Studio panel registration unavailable.")
}

fn request_body<'a>(method: &str, body: &'a [u8]) -> RequestBody<'a> {
    if body.is_empty() && method == "GET" {
        RequestBody::Empty
    } else {
        RequestBody::Bytes(body)
    }
}

impl Inner {
    fn acquire(&self, allow_handoff: bool) -> Result<Service, String> {
        let lock = StartLock::acquire(&self.data_root).map_err(|error| error.to_string())?;
        let result = self.acquire_locked(&lock, allow_handoff);
        let release = lock.release().map_err(|error| error.to_string());
        result.and_then(|service| release.map(|()| service))
    }

    fn acquire_locked(&self, lock: &StartLock, allow_handoff: bool) -> Result<Service, String> {
        let state = self.data_root.join("service.json");
        let existing = identity::read_service(&state).map_err(|error| {
            format!("无法读取 Studio 后台状态，无法确认该数据目录是否已在使用。 {error}")
        })?;
        if let Some(service) = existing.as_ref()
            && process::alive(service.pid)
            && self.reuse(service, allow_handoff)?
        {
            return Ok(service.clone());
        }
        let launch = Launch {
            runtime: &self.runtime_directory,
            data: &self.data_root,
            actor: &self.actor,
            release: &self.release,
            client: &self.client,
        };
        launch.start(existing.as_ref(), &state, lock)
    }

    fn reuse(&self, service: &Service, allow_handoff: bool) -> Result<bool, String> {
        if service.actor_id != self.actor {
            return Err(String::from("此数据目录正在由另一个 Studio 身份使用。"));
        }
        let Some(identity) = service.identity() else {
            return Err(String::from(
                "此数据目录中的旧版 Studio 后台不支持安全交接。保存并关闭协作后，退出旧后台再重试。",
            ));
        };
        http::verify(&self.client, service).map_err(|error| {
            format!("无法核实现有 Studio 后台的运行身份。请检查该后台后重试。 {error}")
        })?;
        if self.release.matches(&identity) {
            return Ok(true);
        }
        if !allow_handoff || service.superseded.contains(&self.release.key()) {
            return Err(String::from(
                "Studio 后台已切换到另一构建，请重新打开 Studio 插件。",
            ));
        }
        http::handoff(&self.client, service)?;
        process::wait_for_handoff(service.pid)?;
        Ok(false)
    }
}
