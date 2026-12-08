use super::BlockingJob;
use crate::application::{Context, ToolResult};
use rmcp::model::{
    CallToolRequestParams, CallToolResponse, CallToolResult, ClientNotification, ClientRequest,
    CustomResult, ListResourcesResult, ListToolsResult, PaginatedRequestParams, ProtocolVersion,
    ReadResourceRequestParams, ReadResourceResponse, ReadResourceResult, RequestId, ServerConfig,
    ServerResult,
};
use rmcp::service::{NotificationContext, RequestContext, RxJsonRpcMessage, TxJsonRpcMessage};
use rmcp::transport::{Transport, async_rw::AsyncRwTransport};
use rmcp::{ErrorData, RoleServer, ServerHandler, Service, ServiceExt};
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use std::borrow::Cow;
use std::future::Future;
use std::io::{self, BufWriter, Read, Write};
use std::sync::Arc;

type Response<T> = Result<T, ErrorData>;
type Request = RequestContext<RoleServer>;
type Incoming = RxJsonRpcMessage<RoleServer>;
type Outgoing = TxJsonRpcMessage<RoleServer>;
type IncomingTransport = AsyncRwTransport<RoleServer, tokio::io::Stdin, tokio::io::Stdout>;
const FRAME_BUFFER_BYTES: usize = 16 * 1024;
const RESOURCE_URI_KEY: &str = "studio-ii-resource-read";
const TOOL_LIST_KEY: &str = "studio-ii-tool-list";
const SUPPORTED_VERSIONS: &[ProtocolVersion] = &[
    ProtocolVersion::V_2025_11_25,
    ProtocolVersion::V_2025_06_18,
    ProtocolVersion::V_2025_03_26,
    ProtocolVersion::V_2024_11_05,
];

struct Compatibility<F>(Studio<F>);

struct Studio<F> {
    context: Context,
    info: ServerConfig,
    start: Arc<F>,
}

struct StdioFrames<F> {
    incoming: IncomingTransport,
    start: Arc<F>,
    context: Context,
}

impl<F> StdioFrames<F> {
    fn new(start: Arc<F>, context: Context) -> Self {
        let (input, output) = rmcp::transport::stdio();
        Self {
            incoming: AsyncRwTransport::new(input, output),
            start,
            context,
        }
    }
}

impl<F> Transport<RoleServer> for StdioFrames<F>
where
    F: Fn(BlockingJob) + Send + Sync + 'static,
{
    type Error = io::Error;

    fn send(&mut self, item: Outgoing) -> impl Future<Output = io::Result<()>> + Send + 'static {
        let start = self.start.clone();
        let context = self.context.clone();
        async move {
            let (sent, completion) = tokio::sync::oneshot::channel();
            start(Box::new(move || {
                drop(sent.send(write_frame(&context, &item)));
            }));
            completion.await.map_err(io::Error::other)?
        }
    }

    async fn receive(&mut self) -> Option<Incoming> {
        self.incoming.receive().await
    }

    async fn close(&mut self) -> io::Result<()> {
        self.incoming.close().await
    }
}

fn write_frame(context: &Context, item: &Outgoing) -> io::Result<()> {
    let output = io::stdout();
    let mut frame = BufWriter::with_capacity(FRAME_BUFFER_BYTES, output.lock());
    match deferred_result(item) {
        Some(StudioResult::Tools(id)) => {
            response_header(&mut frame, id)?;
            write_compact_json(context.tools_wire(), &mut frame)?;
            frame.write_all(b"}")?;
        }
        Some(StudioResult::Resource(id, uri)) => write_resource(context, id, uri, &mut frame)?,
        None => serialize(&mut frame, item)?,
    }
    frame.write_all(b"\n")?;
    frame.flush()
}

fn serialize(output: &mut dyn Write, value: &impl serde::Serialize) -> io::Result<()> {
    serde_json::to_writer(output, value).map_err(io::Error::other)
}

enum StudioResult<'a> {
    Tools(&'a RequestId),
    Resource(&'a RequestId, &'a str),
}

fn deferred_result(item: &Outgoing) -> Option<StudioResult<'_>> {
    let Outgoing::Response(response) = item else {
        return None;
    };
    let ServerResult::CustomResult(CustomResult(raw)) = &response.result else {
        return None;
    };
    if raw.get(TOOL_LIST_KEY).and_then(Value::as_bool) == Some(true) {
        return Some(StudioResult::Tools(&response.id));
    }
    raw.get(RESOURCE_URI_KEY)?
        .as_str()
        .map(|uri| StudioResult::Resource(&response.id, uri))
}

fn response_header(output: &mut dyn Write, id: &RequestId) -> io::Result<()> {
    output.write_all(b"{\"jsonrpc\":\"2.0\",\"id\":")?;
    serialize(output, id)?;
    output.write_all(b",\"result\":")
}

fn write_compact_json(input: &str, output: &mut dyn Write) -> io::Result<()> {
    let bytes = input.as_bytes();
    let mut quoted = false;
    let mut escaped = false;
    let mut start = 0;
    for (index, &byte) in bytes.iter().enumerate() {
        if !quoted && byte.is_ascii_whitespace() {
            output.write_all(&bytes[start..index])?;
            start = index + 1;
        } else if escaped {
            escaped = false;
        } else if quoted && byte == b'\\' {
            escaped = true;
        } else if byte == b'"' {
            quoted = !quoted;
        }
    }
    output.write_all(&bytes[start..])
}

fn write_resource(
    context: &Context,
    id: &RequestId,
    uri: &str,
    output: &mut dyn Write,
) -> io::Result<()> {
    let (metadata, mut reader) = match context.open_resource(uri) {
        Ok(resource) => resource,
        Err(error) => {
            let failure = if error.code == "NOT_FOUND" {
                let message = format!("MCP error -32602: Resource {uri} not found");
                ErrorData::invalid_params(message, None)
            } else {
                internal(error)
            };
            return serialize(output, &Outgoing::error(failure, Some(id.clone())));
        }
    };
    let Value::Object(mut fields) = metadata else {
        return Err(invalid_resource());
    };
    let contents = fields.remove("contents").ok_or_else(invalid_resource)?;
    let content = contents
        .as_array()
        .filter(|items| items.len() == 1)
        .and_then(|items| items[0].as_object())
        .filter(|content| !content.contains_key("text"))
        .ok_or_else(invalid_resource)?;
    response_header(output, id)?;
    output.write_all(b"{\"contents\":[{\"text\":\"")?;
    write_html(reader.as_mut(), output)?;
    output.write_all(b"\"")?;
    write_fields(output, content)?;
    output.write_all(b"}]")?;
    write_fields(output, &fields)?;
    output.write_all(b"}}")
}

fn invalid_resource() -> io::Error {
    io::Error::new(
        io::ErrorKind::InvalidData,
        "Invalid Studio panel resource metadata.",
    )
}

fn write_fields(output: &mut dyn Write, map: &serde_json::Map<String, Value>) -> io::Result<()> {
    for (key, value) in map {
        output.write_all(b",")?;
        serialize(output, key)?;
        output.write_all(b":")?;
        serialize(output, value)?;
    }
    Ok(())
}

fn write_html(input: &mut dyn Read, output: &mut dyn Write) -> io::Result<()> {
    let mut buffer = [0; FRAME_BUFFER_BYTES + 3];
    let mut tail = 0;
    loop {
        let count = input.read(&mut buffer[tail..])?;
        if count == 0 {
            return if tail > 0 {
                output.write_all("�".as_bytes())
            } else {
                Ok(())
            };
        }
        let end = tail + count;
        tail = write_utf8(&buffer[..end], output)?;
        buffer.copy_within(end - tail..end, 0);
    }
}

fn write_utf8(mut data: &[u8], output: &mut dyn Write) -> io::Result<usize> {
    loop {
        match std::str::from_utf8(data) {
            Ok(valid) => {
                escape_json(valid.as_bytes(), output)?;
                return Ok(0);
            }
            Err(error) => {
                let prefix = error.valid_up_to();
                escape_json(&data[..prefix], output)?;
                let Some(invalid) = error.error_len() else {
                    return Ok(data.len() - prefix);
                };
                output.write_all("�".as_bytes())?;
                data = &data[prefix + invalid..];
            }
        }
    }
}

fn escape_json(bytes: &[u8], output: &mut dyn Write) -> io::Result<()> {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut start = 0;
    for (index, &byte) in bytes.iter().enumerate() {
        if !matches!(byte, 0..=31 | b'"' | b'\\') {
            continue;
        }
        output.write_all(&bytes[start..index])?;
        match byte {
            b'"' => output.write_all(b"\\\"")?,
            b'\\' => output.write_all(b"\\\\")?,
            b'\n' => output.write_all(b"\\n")?,
            b'\r' => output.write_all(b"\\r")?,
            b'\t' => output.write_all(b"\\t")?,
            b'\x08' => output.write_all(b"\\b")?,
            b'\x0c' => output.write_all(b"\\f")?,
            _ => output.write_all(&[
                b'\\',
                b'u',
                b'0',
                b'0',
                HEX[(byte >> 4) as usize],
                HEX[(byte & 15) as usize],
            ])?,
        }
        start = index + 1;
    }
    output.write_all(&bytes[start..])
}

pub(crate) async fn serve<F>(context: Context, start: F) -> Result<(), String>
where
    F: Fn(BlockingJob) + Send + Sync + 'static,
{
    let info = serde_json::from_value(context.initialize_info())
        .map_err(|error| format!("Invalid Studio MCP server information: {error}"))?;
    let start = Arc::new(start);
    let frames = StdioFrames::new(start.clone(), context.clone());
    let studio = Studio {
        context,
        info,
        start,
    };
    let service = Compatibility(studio)
        .serve(frames)
        .await
        .map_err(|error| error.to_string())?;
    service.waiting().await.map_err(|error| error.to_string())?;
    Ok(())
}

impl<F> Service<RoleServer> for Compatibility<F>
where
    F: Fn(BlockingJob) + Send + Sync + 'static,
{
    async fn handle_request(
        &self,
        request: ClientRequest,
        context: Request,
    ) -> Response<ServerResult> {
        let resource = match &request {
            ClientRequest::ReadResourceRequest(request) => Some(request.params.uri.clone()),
            _ => None,
        };
        let response = self.0.handle_request(request, context).await?;
        if let Some(uri) = resource
            && matches!(response, ServerResult::ReadResourceResult(_))
        {
            return Ok(ServerResult::CustomResult(CustomResult(
                json!({ RESOURCE_URI_KEY: uri }),
            )));
        }
        if matches!(response, ServerResult::ListToolsResult(_)) {
            return Ok(ServerResult::CustomResult(CustomResult(
                json!({ TOOL_LIST_KEY: true }),
            )));
        }
        Ok(response)
    }

    async fn handle_notification(
        &self,
        notification: ClientNotification,
        context: NotificationContext<RoleServer>,
    ) -> Response<()> {
        self.0.handle_notification(notification, context).await
    }

    fn get_info(&self) -> ServerConfig {
        ServerHandler::get_info(&self.0)
    }

    fn supported_protocol_versions(&self) -> Cow<'static, [ProtocolVersion]> {
        ServerHandler::supported_protocol_versions(&self.0)
    }
}

impl<F> ServerHandler for Studio<F>
where
    F: Fn(BlockingJob) + Send + Sync + 'static,
{
    fn get_info(&self) -> ServerConfig {
        self.info.clone()
    }

    fn supported_protocol_versions(&self) -> Cow<'static, [ProtocolVersion]> {
        Cow::Borrowed(SUPPORTED_VERSIONS)
    }

    async fn list_tools(
        &self,
        _request: Option<PaginatedRequestParams>,
        _context: Request,
    ) -> Response<ListToolsResult> {
        Ok(ListToolsResult::with_all_items(Vec::new()))
    }

    async fn list_resources(
        &self,
        _request: Option<PaginatedRequestParams>,
        _context: Request,
    ) -> Response<ListResourcesResult> {
        let values = self.context.resources().map_err(internal)?;
        items(values).map(ListResourcesResult::with_all_items)
    }

    async fn read_resource(
        &self,
        _request: ReadResourceRequestParams,
        _context: Request,
    ) -> Response<ReadResourceResponse> {
        Ok(ReadResourceResult::new(Vec::new()).into())
    }

    async fn call_tool(
        &self,
        request: CallToolRequestParams,
        context: Request,
    ) -> Response<CallToolResponse> {
        let mut studio = self.context.clone();
        let arguments = Value::Object(request.arguments.unwrap_or_default());
        let name = request.name;
        let cancelled = context.ct.clone();
        let (reply, work) = tokio::sync::oneshot::channel();
        let name_in_job = name.clone();
        (self.start)(Box::new(move || {
            if !cancelled.is_cancelled() {
                let result =
                    studio.call_with_cancel(&name_in_job, &arguments, &|| cancelled.is_cancelled());
                drop(reply.send(result));
            }
        }));
        let result = work.await.map_err(internal)?;
        decode::<CallToolResult>(tool_value(result, &name)).map(Into::into)
    }
}

fn tool_value(result: ToolResult, name: &str) -> Value {
    let error = match result {
        Ok(value) => return value,
        Err(error) => error,
    };
    let message = match error.code.as_str() {
        "UNKNOWN_TOOL" => Some(format!("MCP error -32602: Tool {name} not found")),
        "INVALID_PARAMS" => Some(format!(
            "MCP error -32602: Input validation error: Invalid arguments for tool {name}: {}",
            error.message
        )),
        _ => None,
    };
    if let Some(message) = message {
        return json!({ "isError": true, "content": [{ "type": "text", "text": message }] });
    }

    let app_error = [
        "studio_open",
        "studio_app_request",
        "artifact_list",
        "artifact_suggest",
        "artifact_activity",
        "artifact_apply",
    ]
    .contains(&name);
    let content = if app_error {
        json!([])
    } else {
        json!([{ "type": "text", "text": error.message }])
    };
    json!({
        "isError": true,
        "content": content,
        "structuredContent": {
            "ok": false,
            "error": { "code": error.code, "message": error.message },
        },
    })
}

fn items<T: DeserializeOwned>(values: Vec<Value>) -> Response<Vec<T>> {
    values.into_iter().map(decode).collect()
}

fn decode<T: DeserializeOwned>(value: Value) -> Response<T> {
    serde_json::from_value(value).map_err(internal)
}

fn internal(error: impl std::fmt::Display) -> ErrorData {
    ErrorData::internal_error(error.to_string(), None)
}

#[cfg(test)]
mod tests;

#[cfg(windows)]
pub(crate) fn host_pipes() -> (io::Stdin, io::Stdout, io::Stderr) {
    (io::stdin(), io::stdout(), io::stderr())
}
