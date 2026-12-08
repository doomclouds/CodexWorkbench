use super::PanelBody;
use crate::domain::ToolError;
use std::io::{Read, Seek, Write};

pub(crate) type PanelReader = Box<dyn Read + Send + Sync>;
pub(crate) type PanelSpool = Box<dyn SpoolFile>;
pub(crate) type PortResult<T> = Result<T, String>;

pub(crate) trait SpoolFile: Read + Seek + Write + Send {}

pub(crate) struct PanelResponse {
    pub(crate) status: u16,
    pub(crate) content_type: Option<String>,
    pub(crate) content_length: Option<String>,
    pub(crate) body: PanelReader,
}

pub(crate) struct PanelRequest<'a> {
    pub(crate) method: &'a str,
    pub(crate) path: &'a str,
    pub(crate) content_type: Option<&'a str>,
    pub(crate) command_id: Option<&'a str>,
    pub(crate) body: PanelBody<'a>,
}

#[derive(serde::Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Camera {
    pub(crate) x: f64,
    pub(crate) y: f64,
    pub(crate) zoom: f64,
}

#[derive(serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct PanelView {
    pub(crate) board_id: String,
    pub(crate) selected_ids: Vec<String>,
    pub(crate) selected_count: u32,
    pub(crate) viewport: Camera,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) focused_object_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) return_viewport: Option<Camera>,
}

pub(crate) struct ViewUpdate<'a> {
    pub(crate) session_id: &'a str,
    pub(crate) view_id: &'a str,
    pub(crate) sequence: u64,
    pub(crate) expires_at: u64,
    pub(crate) state: Option<PanelView>,
}

pub(crate) trait PanelPort: Send + Sync {
    fn now(&self) -> PortResult<u64>;
    fn allocate_id(&self) -> String;
    fn create_spool(&self) -> PortResult<PanelSpool>;
    fn open_lease(&self, id: &str, expires_at: u64) -> PortResult<()>;
    fn close_lease(&self, id: &str) -> PortResult<()>;
    fn update_view(&self, update: ViewUpdate<'_>) -> Result<(), ToolError>;
    fn request_panel(&self, request: PanelRequest<'_>) -> PortResult<PanelResponse>;
    fn validate_board(
        &self,
        service: &str,
        method: &str,
        board_id: &str,
        body: &mut PanelBody<'_>,
    ) -> PortResult<bool>;
}
