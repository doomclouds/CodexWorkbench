use crate::domain::CatalogFailure;

pub(crate) trait CatalogReader {
    fn read_catalog(&self) -> Result<Vec<String>, CatalogFailure>;
}

mod panel;

use crate::domain::ToolError;
use serde_json::Value;

#[derive(Clone, Copy)]
pub(crate) enum Credential<'a> {
    Owner,
    Agent,
    BoardCreator(&'a str),
    FeedbackAuthor(&'a str),
}

pub(crate) struct Rpc<'a> {
    pub(crate) route: &'a str,
    pub(crate) body: Value,
    pub(crate) identity: Credential<'a>,
    pub(crate) max_request: usize,
    pub(crate) max_response: usize,
    pub(crate) observation: bool,
}

pub(crate) trait Backend: panel::PanelPort {
    fn rpc(&self, request: Rpc<'_>) -> Result<Value, ToolError>;
    fn get_bytes(&self, path: &str, limit: usize) -> Result<(Vec<u8>, Option<String>), ToolError>;
    fn import_archive(&self, command_id: &str, bytes: &[u8]) -> Result<Value, ToolError>;
    fn read_archive(&self, path: &str) -> Result<Vec<u8>, ToolError>;
    fn read_asset(&self, path: &str) -> Result<Vec<u8>, ToolError>;
    fn write_export(&self, name: &str, bytes: &[u8]) -> Result<String, ToolError>;
    fn open_html(&self) -> ResourceReader;
    fn version(&self) -> &str;
    fn report_error(&self, error: &ToolError);
    fn background(&self, job: Box<dyn FnOnce() + Send>);
}

pub(crate) use panel::{
    Camera, PanelPort, PanelRequest, PanelResponse, PanelSpool, PanelView, PortResult, SpoolFile,
    ViewUpdate,
};

pub(crate) enum PanelBody<'a> {
    None,
    Inline(&'a [u8]),
    Uploaded(&'a mut dyn SpoolFile, u64),
}

pub(crate) type ResourceReader = Box<dyn std::io::Read + Send>;
