type Handler = fn(&[u8]) -> Result<Vec<u8>, prost::DecodeError>;

struct Binding {
    name: &'static str,
    handle: Handler,
}

macro_rules! bind_tools {
    ($($name:ident => $handler:path),+ $(,)?) => {
        $(
            fn $name(input: &[u8]) -> Result<Vec<u8>, prost::DecodeError> {
                $handler(input)
            }
        )+

        const TOOLS: &[Binding] = &[
            $(Binding { name: stringify!($name), handle: $name }),+
        ];
    };
}

bind_tools!(wire_fixture => crate::protocol::round_trip_access);

pub fn names() -> impl Iterator<Item = &'static str> {
    TOOLS.iter().map(|tool| tool.name)
}

#[derive(Debug)]
pub enum DispatchError {
    UnknownTool,
    Decode(prost::DecodeError),
}

pub fn dispatch(name: &str, bytes: &[u8]) -> Result<Vec<u8>, DispatchError> {
    let tool = TOOLS
        .iter()
        .find(|tool| tool.name == name)
        .ok_or(DispatchError::UnknownTool)?;
    (tool.handle)(bytes).map_err(DispatchError::Decode)
}

use crate::application::{self, Handlers};

pub(crate) const MCP_HANDLERS: Handlers = &[
    ("artifact_activity", application::agent),
    ("studio_open", application::panel_request),
    ("studio_app_request", application::panel_request),
    ("artifact_list", application::catalog),
    ("artifact_tag_list", application::catalog),
    ("project_catalog", application::catalog),
    ("project_sync", application::catalog),
    ("purpose_manage", application::catalog),
    ("tag_manage", application::catalog),
    ("folder_list", application::catalog),
    ("folder_manage", application::catalog),
    ("html_page_read", application::catalog),
    ("html_page_manage", application::catalog),
    ("artifact_suggest", application::agent),
    ("artifact_context", application::read),
    ("artifact_read", application::read),
    ("artifact_manage", application::manage),
    ("artifact_feedback", application::manage),
    ("artifact_share", application::manage),
    ("artifact_export", application::manage),
    ("artifact_apply", application::agent),
];
