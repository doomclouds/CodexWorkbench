use crate::application::{CatalogList, CatalogService};

pub(crate) fn handle_catalog(catalog: &CatalogService<'_>, prefix: Option<&str>) -> CatalogList {
    let names = catalog.list_catalog()?;
    let prefix = prefix.unwrap_or_default();
    Ok(names
        .into_iter()
        .filter(|name| name.starts_with(prefix))
        .collect())
}

mod stdio;

#[cfg(windows)]
pub(crate) use stdio::host_pipes;
pub(crate) use stdio::serve;
pub(crate) type BlockingJob = Box<dyn FnOnce() + Send>;
