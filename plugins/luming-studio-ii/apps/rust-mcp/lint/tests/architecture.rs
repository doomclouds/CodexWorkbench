use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicUsize, Ordering};

static NEXT_FIXTURE: AtomicUsize = AtomicUsize::new(0);

type Sources<'a> = [(&'a str, &'a str)];

fn check(sources: &Sources<'_>) -> Result<(), String> {
    let id = NEXT_FIXTURE.fetch_add(1, Ordering::Relaxed);
    let root =
        std::env::temp_dir().join(format!("studio-architecture-{}-{id}", std::process::id()));
    fs::create_dir(&root).expect("create isolated fixture");
    for (path, content) in sources {
        write_source(&root, path, content);
    }
    let result = studio_rust_lint::check(&root);
    fs::remove_dir_all(&root).expect("remove isolated fixture");
    result
}

fn write_source(root: &Path, path: &str, content: &str) {
    let target = root.join(path);
    fs::create_dir_all(target.parent().expect("fixture parent")).expect("create fixture directory");
    fs::write(target, content).expect("write fixture");
}

fn accept(sources: &Sources<'_>) {
    assert_eq!(check(sources), Ok(()));
}

fn reject(sources: &Sources<'_>, rule: &str, location: &str) {
    let error = check(sources).expect_err("expected a rejected architecture");
    let normalized = error.replace('\\', "/");
    assert!(normalized.contains(location), "{error}");
    assert!(normalized.contains(rule), "{error}");
}

#[test]
fn public_associated_items_are_visible_through_the_facade() {
    accept(&[
        ("src/application.rs", "pub struct CatalogService;"),
        (
            "src/transport/catalog.rs",
            "fn handler() { crate::application::CatalogService::new(); }",
        ),
    ]);

    reject(
        &[(
            "src/transport/catalog.rs",
            "fn handler() { crate::application::private::open(); }",
        )],
        "rust/layer-dependency",
        "src/transport/catalog.rs",
    );
}

#[test]
fn dependency_direction_also_rejects_indirect_reexports() {
    reject(
        &[(
            "src/application/mod.rs",
            "pub use crate::infrastructure::load_service_record;",
        )],
        "rust/layer-dependency",
        "src/application/mod.rs",
    );

    reject(
        &[(
            "src/transport/catalog.rs",
            "use super::super::infrastructure as platform;",
        )],
        "rust/layer-dependency",
        "src/transport/catalog.rs",
    );
}

#[test]
fn stdout_is_owned_by_protocol_transport_and_stderr_can_report_platform_errors() {
    accept(&[
        (
            "src/transport/stdio.rs",
            "fn write_protocol() { println!(\"json\"); }",
        ),
        (
            "src/infrastructure/log.rs",
            "fn diagnose() { eprintln!(\"detail\"); }",
        ),
    ]);

    for code in [
        "use std as os; fn handler() { let out = os::io::stdout(); }",
        "use std::io::{self as streams}; fn handler() { let out = streams::stdout(); }",
        "use std::println as emit; fn handler() { emit!(\"data\"); }",
        "fn handler() { let out = ::std::io::stdout(); }",
    ] {
        reject(
            &[("src/transport/catalog.rs", code)],
            "rust/stdio-boundary",
            "src/transport/catalog.rs",
        );
    }
}

#[test]
fn operating_system_io_requires_a_platform_owner() {
    accept(&[(
        "src/infrastructure/record.rs",
        "fn read() { let data = std::fs::read(\"service.json\"); }",
    )]);
    for code in [
        "fn handler() { let data = ::std::fs::read(\"service.json\"); }",
        "fn handler() { let data = std::include_str!(\"service.json\"); }",
        "use std::include_bytes as asset; fn handler() { let data = asset!(\"service.json\"); }",
        "use std::path::Path; fn handler() { let exists = Path::new(\"service.json\").exists(); }",
        "use std::path::Path; fn handler() { let path = Path::new(\"service.json\"); let exists = path.exists(); }",
        "use std::path::Path as Record; fn handler(record: &Record) -> bool { record.exists() }",
        "fn handler(path: &std::path::PathBuf) -> bool { let record = path; record.exists() }",
        "fn handler() { let db = rusqlite::Connection::open(\"fixture.db\"); }",
    ] {
        reject(
            &[("src/transport/catalog.rs", code)],
            "rust/io-boundary",
            "src/transport/catalog.rs",
        );
    }

    accept(&[(
        "src/transport/catalog.rs",
        r#"
fn handler(board: &Board) -> bool {
    let path = std::path::Path::new("service.json");
    let extension = path.extension();
    let path = board;
    path.exists() || extension.is_some()
}
"#,
    )]);

    reject(
        &[(
            "src/transport/catalog.rs",
            "fn handler() { std::thread::spawn(|| {}); }",
        )],
        "rust/async-boundary",
        "src/transport/catalog.rs",
    );
}

#[test]
fn conditional_and_aliased_wire_derives_use_the_source_proto() {
    let code = "use prost::Message as Codec; #[cfg_attr(all(), derive(Codec))] struct HandWritten;";
    reject(
        &[("src/transport/catalog.rs", code)],
        "rust/protobuf-source",
        "src/transport/catalog.rs",
    );
}

#[test]
fn catalog_results_allow_propagation_and_real_option_defaults() {
    accept(&[(
        "src/transport/catalog.rs",
        r#"
fn handler() -> Result<Vec<String>, Error> {
    let pending = crate::application::read_catalog();
    let names = pending?;
    let read_catalog: Option<String> = None;
    let prefix = read_catalog.unwrap_or_default();
    Ok(names.into_iter().filter(|name| name.starts_with(&prefix)).collect())
}
fn propagate() -> Result<Vec<String>, Error> {
    match crate::application::read_catalog() {
        Ok(names) => Ok(names),
        Err(error) => Err(error),
    }
}
"#,
    )]);
}

#[test]
fn protected_errors_cannot_be_hidden_behind_fallbacks_or_wrappers() {
    let transport = "src/transport/catalog.rs";
    for code in [
        "fn handler() -> Result<Vec<String>, Error> { Ok(read_catalog().unwrap_or_default()) }",
        "fn handler() -> Result<Vec<String>, Error> { let result = read_catalog(); Ok(result.unwrap_or_default()) }",
        "fn handler() -> Result<Vec<Vec<String>>, Error> { Ok(vec![read_catalog().unwrap_or_default()]) }",
        "fn handler() -> Result<Vec<String>, Error> { match read_catalog() { Ok(names) => Ok(names), Err(error) => Ok(Vec::new()) } }",
    ] {
        reject(&[(transport, code)], "rust/error-propagation", transport);
    }

    let wrapper = "pub fn from_catalog() -> Result<Vec<String>, Error> { read_catalog() }";
    let code = "use crate::application::from_catalog as read; fn handle() { let names = read().unwrap_or_default(); }";
    reject(
        &[("src/application.rs", wrapper), (transport, code)],
        "rust/error-propagation",
        transport,
    );
}

#[test]
fn native_entry_can_compose_the_server_but_cannot_access_files() {
    accept(&[(
        "src/main.rs",
        "fn main() { luming_studio_ii_rust_mcp::bootstrap::run(); }",
    )]);
    reject(
        &[("src/main.rs", r#"fn main() { std::fs::read("record"); }"#)],
        "rust/io-boundary",
        "src/main.rs",
    );
}

#[test]
fn protocol_reflection_uses_only_the_generated_descriptor_bytes() {
    accept(&[(
        "src/protocol.rs",
        r#"const BYTES: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/studio-descriptor.bin"));"#,
    )]);
    reject(
        &[(
            "src/protocol.rs",
            r#"const BYTES: &[u8] = include_bytes!("local-record");"#,
        )],
        "rust/io-boundary",
        "src/protocol.rs",
    );
}

#[test]
fn process_liveness_is_a_platform_capability() {
    for call in [
        "rustix::process::test_kill_process(pid)",
        "sysinfo::System::new()",
    ] {
        let source = format!("fn probe() {{ {call}; }}");
        reject(
            &[("src/transport/catalog.rs", &source)],
            "rust/io-boundary",
            "src/transport/catalog.rs",
        );
        accept(&[("src/infrastructure/lifecycle.rs", &source)]);
    }
}
