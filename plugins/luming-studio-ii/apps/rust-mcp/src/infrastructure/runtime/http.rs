use super::{RequestBody, RequestIdentity, Response, StreamRequest, StreamResponse};
use crate::infrastructure::runtime::identity::Service;
use std::io::Read;
use std::time::Duration;

pub(super) const PANEL_ROUTE: &str = "/studio-private/runtime/panel";
const IDENTITY_ROUTE: &str = "/studio-private/runtime";
const HANDOFF_ROUTE: &str = "/studio-private/runtime/handoff";
const INSTANCE_HEADER: &str = "x-studio-runtime-instance";
const MANAGEMENT_TIMEOUT: Duration = Duration::from_secs(3);
pub(super) const REQUEST_TIMEOUT: Duration = Duration::from_secs(90);
const MANAGEMENT_LIMIT: usize = 4096;

type Header<'a> = (&'a str, &'a str);

pub(super) fn client() -> ureq::Agent {
    ureq::AgentBuilder::new()
        .redirects(0)
        .max_idle_connections(0)
        .timeout_connect(MANAGEMENT_TIMEOUT)
        .try_proxy_from_env(false)
        .build()
}

pub(super) fn forward(
    client: &ureq::Agent,
    service: &Service,
    message: StreamRequest<'_>,
    timeout: Duration,
) -> Result<StreamResponse, String> {
    let request = request_for(
        client,
        service,
        message.method,
        message.path,
        message.identity,
        timeout,
    )?;
    let request = with_request_headers(request, &message);
    match message.body {
        RequestBody::Empty => receive(request.call()),
        RequestBody::Bytes(bytes) => receive(request.send_bytes(bytes)),
        RequestBody::Reader { reader, len } => {
            let request = request.set("content-length", &len.to_string());
            receive(request.send(reader.take(len)))
        }
    }
}

fn with_request_headers(mut request: ureq::Request, message: &StreamRequest<'_>) -> ureq::Request {
    if let Some(content_type) = message.content_type {
        request = request.set("content-type", content_type);
    }
    if let Some(command_id) = message.command_id {
        request = request.set("x-studio-command-id", command_id);
    }
    if let Some((name, id)) = message.identity.author() {
        request = request.set(name, id);
    }
    request
}

fn request_for(
    client: &ureq::Agent,
    service: &Service,
    method: &str,
    path: &str,
    identity: RequestIdentity<'_>,
    timeout: Duration,
) -> Result<ureq::Request, String> {
    let credential = match identity {
        RequestIdentity::Owner => &service.token,
        _ => &service.agent_token,
    };
    let instance = service
        .instance_id
        .as_deref()
        .ok_or("Invalid Studio runtime instance.")?;
    let url = format!("{}{path}", service.origin);
    let request = client
        .request(method, &url)
        .timeout(timeout)
        .set("connection", "close")
        .set("authorization", &format!("Bearer {credential}"))
        .set(INSTANCE_HEADER, instance);
    Ok(request)
}

pub(super) fn validate_operation(
    method: &str,
    path: &str,
    identity: RequestIdentity<'_>,
) -> Result<(), String> {
    if valid_relative(path) && identity.allows(method, path) {
        Ok(())
    } else {
        Err(String::from("Invalid Studio loopback operation."))
    }
}

fn valid_relative(path: &str) -> bool {
    path.starts_with('/')
        && !path.starts_with("//")
        && !path
            .bytes()
            .any(|byte| byte.is_ascii_control() || byte == b'\\')
}

fn receive(result: Result<ureq::Response, ureq::Error>) -> Result<StreamResponse, String> {
    let response = match result {
        Ok(response) | Err(ureq::Error::Status(_, response)) => response,
        Err(ureq::Error::Transport(error)) => return Err(error.to_string()),
    };
    let status = response.status();
    if matches!(status, 301 | 302 | 303 | 307 | 308) && response.header("location").is_some() {
        return Err(String::from("Studio loopback requests cannot redirect."));
    }
    let mut headers = Vec::new();
    for name in response.headers_names() {
        if headers.iter().any(|(prior, _)| prior == &name) {
            continue;
        }
        for value in response.all(&name) {
            headers.push((name.clone(), value.to_owned()));
        }
    }
    Ok(StreamResponse {
        status,
        headers,
        body: response.into_reader(),
    })
}

pub(super) fn buffered(response: StreamResponse, limit: usize) -> Result<Response, String> {
    let mut body = Vec::new();
    let read_limit = (limit as u64).saturating_add(1);
    response
        .body
        .take(read_limit)
        .read_to_end(&mut body)
        .map_err(|error| error.to_string())?;
    if body.len() > limit {
        return Err(String::from(
            "Studio loopback response exceeds its size limit.",
        ));
    }
    Ok(Response {
        status: response.status,
        headers: response.headers,
        body,
    })
}

fn management(
    client: &ureq::Agent,
    service: &Service,
    method: &str,
    path: &str,
    headers: &[Header<'_>],
) -> Result<Response, String> {
    let mut request = request_for(
        client,
        service,
        method,
        path,
        RequestIdentity::Owner,
        MANAGEMENT_TIMEOUT,
    )?;
    for (name, value) in headers {
        request = request.set(name, value);
    }
    buffered(receive(request.call())?, MANAGEMENT_LIMIT)
}

pub(super) fn verify(client: &ureq::Agent, service: &Service) -> Result<(), String> {
    let response = management(client, service, "GET", IDENTITY_ROUTE, &[])?;
    if response.status != 200 {
        return Err(String::from(
            "The Studio service did not authenticate its instance.",
        ));
    }
    let actual = serde_json::from_slice(&response.body).map_err(|error| error.to_string())?;
    if Some(actual) != service.identity() {
        return Err(String::from(
            "The Studio service identity did not match its service record.",
        ));
    }
    Ok(())
}

pub(super) fn register_panel(
    client: &ureq::Agent,
    service: &Service,
    id: &str,
    expiry: u64,
) -> Result<(), String> {
    let response = management(
        client,
        service,
        "POST",
        PANEL_ROUTE,
        &[
            ("x-studio-panel-id", id),
            ("x-studio-panel-expires", &expiry.to_string()),
        ],
    )?;
    if response.status != 204 {
        return Err(String::from("无法打开 Studio 面板。后台正在切换，请重试。"));
    }
    Ok(())
}

pub(super) fn close_panel(client: &ureq::Agent, service: &Service, id: &str) -> Result<(), String> {
    management(
        client,
        service,
        "DELETE",
        PANEL_ROUTE,
        &[("x-studio-panel-id", id)],
    )?;
    Ok(())
}

pub(super) fn handoff(client: &ureq::Agent, service: &Service) -> Result<(), String> {
    let response = management(client, service, "POST", HANDOFF_ROUTE, &[])
        .map_err(|error| format!("无法联系现有 Studio 后台进行交接，请重试。 {error}"))?;
    match response.status {
        202 => Ok(()),
        409 => Err(handoff_conflict(&response.body)),
        _ => Err(String::from("现有 Studio 后台未接受交接，请重试。")),
    }
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct HandoffBlockers {
    panels: u64,
    requests: u64,
    recent_guest: bool,
}

fn handoff_conflict(body: &[u8]) -> String {
    let Ok(blockers) = serde_json::from_slice::<HandoffBlockers>(body) else {
        return String::from("现有 Studio 后台仍在使用。等待协作结束后再重试。");
    };
    let details = [
        (blockers.panels > 0, "有打开的 Studio 面板"),
        (blockers.requests > 0, "有正在处理的请求"),
        (blockers.recent_guest, "最近有访客活动"),
    ]
    .into_iter()
    .filter_map(|(present, description)| present.then_some(description))
    .collect::<Vec<_>>();
    if details.is_empty() {
        return String::from("现有 Studio 后台仍在使用。等待协作结束后再重试。");
    }
    format!(
        "现有 Studio 后台{}。关闭相关面板或等待协作结束后再重试。",
        details.join("、")
    )
}
