use crate::application::Context;
use crate::transport;
use std::time::Duration;

const MAX_BLOCKING_THREADS: usize = 68;
const SHUTDOWN_GRACE: Duration = Duration::from_secs(2);

pub(super) fn run(context: Context) -> Result<(), String> {
    #[cfg(windows)]
    isolate_stdio().map_err(|error| format!("Unable to isolate Studio MCP stdio: {error}"))?;
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_io()
        .enable_time()
        .max_blocking_threads(MAX_BLOCKING_THREADS)
        .build()
        .map_err(|error| error.to_string())?;
    let result = runtime.block_on(run_transport(context));
    runtime.shutdown_timeout(SHUTDOWN_GRACE);
    result
}

async fn run_transport(context: Context) -> Result<(), String> {
    let service = transport::serve(context.clone(), |job| {
        drop(tokio::task::spawn_blocking(job));
    });
    let result = tokio::select! {
        biased;
        signal = shutdown_signal() => signal,
        result = service => result,
    };
    let cleanup = tokio::task::spawn_blocking(move || context.close_panels());
    match tokio::time::timeout(SHUTDOWN_GRACE, cleanup).await {
        Ok(Err(error)) if result.is_ok() => Err(error.to_string()),
        _ => result,
    }
}

#[cfg(unix)]
async fn shutdown_signal() -> Result<(), String> {
    use tokio::signal::unix::{SignalKind, signal};

    let mut terminate = signal(SignalKind::terminate()).map_err(|error| error.to_string())?;
    let mut interrupt = signal(SignalKind::interrupt()).map_err(|error| error.to_string())?;
    tokio::select! {
        _ = terminate.recv() => Ok(()),
        _ = interrupt.recv() => Ok(()),
    }
}

#[cfg(windows)]
async fn shutdown_signal() -> Result<(), String> {
    tokio::signal::ctrl_c()
        .await
        .map_err(|error| error.to_string())
}

#[cfg(windows)]
fn isolate_stdio() -> std::io::Result<()> {
    let (input, output, diagnostics) = transport::host_pipes();
    clear_inheritance(&input)?;
    clear_inheritance(&output)?;
    clear_inheritance(&diagnostics)
}

#[cfg(windows)]
fn clear_inheritance(
    handle: &(impl std::os::windows::io::AsHandle + std::os::windows::io::AsRawHandle),
) -> std::io::Result<()> {
    use win_handles_sys::{HandleFlags, get_handle_information, set_handle_information};

    let raw = handle.as_raw_handle();
    if raw.is_null() || raw as isize == -1 {
        return Ok(());
    }
    let flags = get_handle_information(handle.as_handle())?;
    if flags.contains(HandleFlags::INHERIT) {
        set_handle_information(handle.as_handle(), HandleFlags::INHERIT, HandleFlags::NONE)?;
    }
    Ok(())
}
