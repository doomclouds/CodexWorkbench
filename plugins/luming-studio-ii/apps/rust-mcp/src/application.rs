use crate::domain::CatalogFailure;
use crate::ports::CatalogReader;

pub(crate) type CatalogList = Result<Vec<String>, CatalogFailure>;

pub(crate) struct CatalogService<'a> {
    reader: &'a dyn CatalogReader,
}

impl<'a> CatalogService<'a> {
    pub(crate) fn new(reader: &'a dyn CatalogReader) -> Self {
        Self { reader }
    }

    pub(crate) fn list_catalog(&self) -> CatalogList {
        self.reader.read_catalog()
    }
}

pub(crate) mod panel;

mod agent_tools;
mod catalog_tools;
mod context;
mod manage_tools;
mod read_tools;
pub(crate) type ToolError = crate::domain::ToolError;
pub(crate) use context::Handlers;
pub(crate) type Context = context::Context;
use serde_json::{Value, json};

pub(crate) type ToolResult = Result<Value, ToolError>;

pub(crate) fn reply(data: Value) -> Value {
    json!({"content":[],"structuredContent":{"ok":true,"data":data}})
}

pub(crate) fn agent(name: &str, args: &Value, ctx: &mut Context) -> ToolResult {
    agent_tools::call(name, args, ctx)
}
pub(crate) fn catalog(name: &str, args: &Value, ctx: &mut Context) -> ToolResult {
    catalog_tools::call(name, args, ctx)
}
pub(crate) fn manage(name: &str, args: &Value, ctx: &mut Context) -> ToolResult {
    manage_tools::call(name, args, ctx)
}
pub(crate) fn read(name: &str, args: &Value, ctx: &mut Context) -> ToolResult {
    read_tools::call(name, args, ctx)
}
pub(crate) fn panel_request(name: &str, args: &Value, ctx: &mut Context) -> ToolResult {
    panel::call(name, args, ctx.runtime(), ctx.panel_state(), &|| false)
}
