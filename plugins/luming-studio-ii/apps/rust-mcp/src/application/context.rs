use super::{ToolError, ToolResult, agent_tools, panel};
use crate::ports::ResourceReader;
use crate::ports::{Backend, Credential, Rpc};
use serde::Deserialize;
use serde_json::Value;
use serde_json::value::RawValue;
use std::collections::BTreeMap;
use std::sync::{Arc, OnceLock};

pub(crate) type Handler = fn(&str, &Value, &mut Context) -> ToolResult;
type NamedHandler = (&'static str, Handler);
pub(crate) type Handlers = &'static [NamedHandler];
struct Tool {
    invoke: Handler,
    schema: &'static RawValue,
    validator: OnceLock<Result<jsonschema::Validator, String>>,
}

struct Session {
    backend: Arc<dyn Backend>,
    metadata: Metadata<'static>,
    tools: BTreeMap<String, Tool>,
    agent_id: String,
    activity: agent_tools::ActivityState,
    panel: panel::PanelState,
}

#[derive(Clone)]
pub(crate) struct Context(Arc<Session>);

impl Context {
    pub(crate) fn new(
        backend: Arc<dyn Backend>,
        source: &'static str,
        handlers: Handlers,
    ) -> Result<Self, String> {
        let metadata: Metadata = serde_json::from_str(source).map_err(|error| error.to_string())?;
        let tools = load_tools(metadata.tools, handlers)?;
        let agent_id = format!("agent-{}", backend.allocate_id());
        Ok(Self(Arc::new(Session {
            backend,
            metadata,
            tools,
            agent_id,
            activity: Default::default(),
            panel: Default::default(),
        })))
    }

    pub(crate) fn initialize_info(&self) -> Value {
        let mut info = self.0.metadata.initialize.clone();
        info["serverInfo"]["version"] = Value::from(self.runtime().version());
        info
    }
    pub(crate) fn tools_wire(&self) -> &'static str {
        self.0.metadata.tools.get()
    }
    pub(crate) fn resources(&self) -> Result<Vec<Value>, ToolError> {
        items(&self.0.metadata.resources["resources"])
    }
    pub(crate) fn open_resource(&self, uri: &str) -> Result<(Value, ResourceReader), ToolError> {
        let result = &self.0.metadata.resource;
        if result["contents"][0]["uri"].as_str() != Some(uri) {
            return Err(ToolError::new("NOT_FOUND", "未找到面板资源。"));
        }
        Ok((result.clone(), self.runtime().open_html()))
    }
    pub(crate) fn runtime(&self) -> &dyn Backend {
        self.0.backend.as_ref()
    }
    pub(crate) fn activity_state(&self) -> &agent_tools::ActivityState {
        &self.0.activity
    }
    pub(crate) fn panel_state(&self) -> &panel::PanelState {
        &self.0.panel
    }

    pub(crate) fn agent_id(&self) -> &str {
        &self.0.agent_id
    }
    pub(crate) fn allocate_id(&self) -> String {
        self.runtime().allocate_id()
    }
    pub(crate) fn background(&self, job: impl FnOnce() + Send + 'static) {
        self.runtime().background(Box::new(job));
    }
    pub(crate) fn report_error(&self, error: &ToolError) {
        self.runtime().report_error(error);
    }
    pub(crate) fn close_panels(&self) {
        if let Err(error) = self.panel_state().close(self.runtime()) {
            self.report_error(&error);
        }
        agent_tools::disconnect(&mut self.clone());
    }

    pub(crate) fn call_with_cancel(
        &mut self,
        name: &str,
        args: &Value,
        cancelled: &dyn Fn() -> bool,
    ) -> ToolResult {
        let tool = self
            .0
            .tools
            .get(name)
            .ok_or_else(|| ToolError::new("UNKNOWN_TOOL", format!("Unknown tool {name}")))?;
        let normalized = super::catalog_tools::normalize_for_schema(name, args);
        if let Err(error) = tool
            .validator()?
            .validate(normalized.as_ref().unwrap_or(args))
        {
            return Err(ToolError::new("INVALID_PARAMS", error.to_string()));
        }
        if matches!(name, "studio_open" | "studio_app_request") {
            return panel::call(name, args, self.runtime(), self.panel_state(), cancelled);
        }
        (tool.invoke)(name, args, self)
    }

    pub(crate) fn rpc(&self, route: &str, body: Value) -> ToolResult {
        self.rpc_bounded(route, body, 4 * 1024 * 1024)
    }
    pub(crate) fn rpc_bounded(&self, route: &str, body: Value, limit: usize) -> ToolResult {
        self.send(route, body, Credential::Owner, usize::MAX, limit, false)
    }
    pub(crate) fn agent_rpc_bounded(&self, route: &str, body: Value, limit: usize) -> ToolResult {
        let maximum = if route.ends_with("/SubmitBoardSuggestion") {
            128 * 1024
        } else {
            usize::MAX
        };
        self.agent_rpc_budgeted(route, body, maximum, limit)
    }
    pub(crate) fn agent_rpc_budgeted(
        &self,
        route: &str,
        body: Value,
        max_request: usize,
        limit: usize,
    ) -> ToolResult {
        self.send(route, body, Credential::Agent, max_request, limit, false)
    }
    pub(crate) fn agent_rpc_observation(
        &self,
        route: &str,
        body: Value,
        limit: usize,
    ) -> ToolResult {
        self.send(route, body, Credential::Agent, usize::MAX, limit, true)
    }
    pub(crate) fn create_board_rpc(&self, route: &str, body: Value, limit: usize) -> ToolResult {
        self.send(
            route,
            body,
            Credential::BoardCreator(self.agent_id()),
            usize::MAX,
            limit,
            false,
        )
    }
    pub(crate) fn feedback_rpc(&self, route: &str, body: Value, limit: usize) -> ToolResult {
        self.send(
            route,
            body,
            Credential::FeedbackAuthor(self.agent_id()),
            usize::MAX,
            limit,
            false,
        )
    }
    fn send(
        &self,
        route: &str,
        body: Value,
        identity: Credential<'_>,
        max_request: usize,
        max_response: usize,
        observation: bool,
    ) -> ToolResult {
        self.runtime().rpc(Rpc {
            route,
            body,
            identity,
            max_request,
            max_response,
            observation,
        })
    }

    pub(crate) fn get(
        &self,
        path: &str,
        limit: usize,
    ) -> Result<(Vec<u8>, Option<String>), ToolError> {
        self.runtime().get_bytes(path, limit)
    }
    pub(crate) fn import_archive(&self, command: &str, bytes: &[u8]) -> ToolResult {
        self.runtime().import_archive(command, bytes)
    }
    pub(crate) fn read_archive(&self, path: &str) -> Result<Vec<u8>, ToolError> {
        self.runtime().read_archive(path)
    }
    pub(crate) fn read_asset(&self, path: &str) -> Result<Vec<u8>, ToolError> {
        self.runtime().read_asset(path)
    }
    pub(crate) fn write_export(&self, name: &str, bytes: &[u8]) -> Result<String, ToolError> {
        self.runtime().write_export(name, bytes)
    }
}

fn items(value: &Value) -> Result<Vec<Value>, ToolError> {
    value
        .as_array()
        .cloned()
        .ok_or_else(|| ToolError::unavailable("Invalid Studio MCP metadata"))
}

#[derive(Deserialize)]
struct Metadata<'a> {
    initialize: Value,
    #[serde(rename = "tools/list", borrow)]
    tools: &'a RawValue,
    #[serde(rename = "resources/list")]
    resources: Value,
    #[serde(rename = "resources/read")]
    resource: Value,
}

#[derive(Deserialize)]
struct PublishedTool<'a> {
    name: &'a str,
    #[serde(rename = "inputSchema", borrow)]
    schema: &'a RawValue,
}

#[derive(Deserialize)]
struct PublishedTools<'a> {
    #[serde(borrow)]
    tools: Vec<PublishedTool<'a>>,
}

impl Tool {
    fn validator(&self) -> Result<&jsonschema::Validator, ToolError> {
        self.validator
            .get_or_init(|| {
                let schema: Value =
                    serde_json::from_str(self.schema.get()).map_err(|err| err.to_string())?;
                jsonschema::validator_for(&schema).map_err(|err| err.to_string())
            })
            .as_ref()
            .map_err(ToolError::unavailable)
    }
}

fn load_tools(
    raw: &'static RawValue,
    handlers: Handlers,
) -> Result<BTreeMap<String, Tool>, String> {
    let descriptions: PublishedTools =
        serde_json::from_str(raw.get()).map_err(|err| err.to_string())?;
    let mut result = BTreeMap::new();
    for item in descriptions.tools {
        let name = item.name;
        let (_, invoke) = handlers
            .iter()
            .find(|(registered, _)| *registered == name)
            .ok_or_else(|| format!("Missing Rust handler for {name}"))?;
        let tool = Tool {
            schema: item.schema,
            validator: OnceLock::new(),
            invoke: *invoke,
        };
        if result.insert(name.to_owned(), tool).is_some() {
            return Err(format!("Duplicate descriptor for {name}"));
        }
    }
    if result.len() != handlers.len() {
        return Err("Tool handlers differ from published schemas".to_owned());
    }
    Ok(result)
}
