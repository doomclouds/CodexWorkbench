use crate::application::CatalogService;
use crate::domain::CatalogFailure;
use crate::ports::CatalogReader;
use crate::transport::handle_catalog;

struct CatalogFixture {
    failing: bool,
}

impl CatalogReader for CatalogFixture {
    fn read_catalog(&self) -> Result<Vec<String>, CatalogFailure> {
        if self.failing {
            return Err(CatalogFailure::ReadUnavailable);
        }

        Ok(vec![String::from("Whiteboard"), String::from("HTML page")])
    }
}

pub fn catalog_fixture(failing: bool, prefix: Option<&str>) -> Result<Vec<String>, CatalogFailure> {
    let fixture = CatalogFixture { failing };
    handle_catalog(&CatalogService::new(&fixture), prefix)
}

mod stdio;

use crate::application::Context;
use crate::infrastructure::Runtime;
use crate::registry::MCP_HANDLERS;
use std::env;
use std::path::PathBuf;
use std::sync::Arc;

pub fn run() -> Result<(), String> {
    let mut args = env::args_os().skip(1);
    let configured = env::var_os("LUMING_STUDIO_II_DATA_ROOT").map(PathBuf::from);
    let data_root = match (args.next(), args.next(), args.next()) {
        (None, None, None) => configured
            .or_else(|| std::env::home_dir().map(|p| p.join(".codexworkbench/luming-studio-ii")))
            .ok_or("Missing Studio data root")?,
        (Some(flag), Some(path), None) if flag == "--data-root" => PathBuf::from(path),
        _ => return Err("Studio MCP accepts only --data-root <directory>.".to_owned()),
    };
    let actor = env::var("LUMING_STUDIO_II_ACTOR").unwrap_or_else(|_| "local".to_owned());
    let executable = env::current_exe().map_err(|error| error.to_string())?;
    let runtime_dir = env::var_os("LUMING_STUDIO_II_RUNTIME_DIR")
        .map(PathBuf::from)
        .or_else(|| executable.parent().map(PathBuf::from))
        .ok_or("Missing Studio runtime directory")?;
    let backend = Runtime::new(runtime_dir, data_root, actor)?;
    let metadata = include_str!("../contracts/mcp.json");
    stdio::run(Context::new(Arc::new(backend), metadata, MCP_HANDLERS)?)
}
