use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};

static NEXT_FIXTURE: AtomicUsize = AtomicUsize::new(0);
const CONTRACT: &str = "contracts/mcp.json";
const REGISTRY: &str = "src/registry.rs";
const PUBLISHED: &str =
    r#"{"tools/list":{"tools":[{"name":"artifact_list"},{"name":"folder_list"}]}}"#;
const BINDINGS: &str = r#"
pub(crate) const MCP_HANDLERS: Handlers = &[
    ("artifact_list", application::catalog),
    ("folder_list", crate::application::catalog),
];
"#;
const HANDLER: &str = "pub(crate) fn catalog() {}";

struct Fixture(PathBuf);

impl Fixture {
    fn new(package_name: &str) -> Self {
        let id = NEXT_FIXTURE.fetch_add(1, Ordering::Relaxed);
        let root =
            std::env::temp_dir().join(format!("studio-mcp-registry-{}-{id}", std::process::id()));
        fs::create_dir(&root).expect("create isolated source tree");
        let fixture = Self(root);
        fixture.write("Cargo.toml", &format!("[package]\nname = {package_name:?}"));
        fixture.write("src/application.rs", HANDLER);
        fixture.write(REGISTRY, BINDINGS);
        fixture.write(CONTRACT, PUBLISHED);
        fixture
    }

    fn product() -> Self {
        Self::new("luming-studio-ii-rust-mcp")
    }

    fn write(&self, path: &str, content: &str) {
        let file = self.0.join(path);
        fs::create_dir_all(file.parent().expect("fixture directory"))
            .expect("create fixture directory");
        fs::write(file, content).expect("write fixture");
    }

    fn error(&self) -> String {
        studio_rust_lint::check(&self.0)
            .expect_err("expected the build-time registry contract to reject the fixture")
            .replace('\\', "/")
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        fs::remove_dir_all(&self.0).expect("remove isolated source tree");
    }
}

#[test]
fn accepts_shared_callback_and_skips_unrelated_fixture() {
    let product = Fixture::product();
    assert_eq!(studio_rust_lint::check(&product.0), Ok(()));
    let unrelated = Fixture::new("studio-style-test");
    unrelated.write(CONTRACT, "{}");
    assert_eq!(studio_rust_lint::check(&unrelated.0), Ok(()));
}

#[test]
fn rejects_a_missing_published_binding_and_points_to_both_files() {
    let fixture = Fixture::product();
    fixture.write(
        REGISTRY,
        &BINDINGS.replace("    (\"folder_list\", crate::application::catalog),\n", ""),
    );
    let error = fixture.error();
    assert!(error.contains("src/registry.rs:2:"), "{error}");
    assert!(
        error.contains(
            "Missing binding for \"folder_list\" at contracts/mcp.json#/tools~1list/tools/1/name"
        ),
        "{error}"
    );
}

#[test]
fn rejects_duplicate_and_unpublished_bindings_on_their_own_lines() {
    let fixture = Fixture::product();
    fixture.write(
        REGISTRY,
        &BINDINGS.replace(
            "    (\"folder_list\", crate::application::catalog),",
            concat!(
                "    (\"artifact_list\", crate::application::catalog),\n",
                "    (\"made_up_tool\", application::catalog),\n",
                "    (\"folder_list\", application::catalog),",
            ),
        ),
    );
    let error = fixture.error();
    assert!(error.contains("src/registry.rs:4:"), "{error}");
    assert!(
        error.contains("Duplicate binding for \"artifact_list\""),
        "{error}"
    );
    assert!(error.contains("src/registry.rs:5:"), "{error}");
    assert!(error.contains("Tool \"made_up_tool\" is absent"), "{error}");
}

#[test]
fn rejects_missing_or_conditional_callback_and_non_function_value() {
    let fixture = Fixture::product();
    fixture.write(
        REGISTRY,
        &BINDINGS.replace("application::catalog", "application::missing"),
    );
    let absent = fixture.error();
    assert!(
        absent.contains("Missing application handler for \"artifact_list\""),
        "{absent}"
    );
    assert!(
        absent.contains("Missing application handler for \"folder_list\""),
        "{absent}"
    );

    fixture.write(
        REGISTRY,
        &BINDINGS.replace("crate::application::catalog", "None"),
    );
    let placeholder = fixture.error();
    assert!(
        placeholder.contains("Missing application handler for \"folder_list\""),
        "{placeholder}"
    );

    fixture.write(REGISTRY, BINDINGS);
    fixture.write(
        "src/application.rs",
        "#[cfg(not(target_os = \"macos\"))]\npub(crate) fn catalog() {}",
    );
    let conditional = fixture.error();
    assert!(
        conditional.contains("Missing application handler for \"artifact_list\""),
        "{conditional}"
    );
}

#[test]
fn rejects_invalid_or_duplicate_published_descriptors() {
    let fixture = Fixture::product();
    fixture.write(
        CONTRACT,
        r#"{"tools/list":{"tools":[{"name":"artifact_list"},{"name":"artifact_list"},{}]}}"#,
    );
    let error = fixture.error();
    assert!(
        error.contains("Duplicate published tool \"artifact_list\""),
        "{error}"
    );
    assert!(
        error.contains("contracts/mcp.json#/tools~1list/tools/2/name"),
        "{error}"
    );

    fixture.write(CONTRACT, "{broken}");
    let error = fixture.error();
    assert!(
        error.contains("contracts/mcp.json:1:2: Fix the published MCP JSON"),
        "{error}"
    );
}

#[test]
fn rejects_missing_registry_or_missing_contract_only_for_the_product() {
    let fixture = Fixture::product();
    fs::remove_file(fixture.0.join(REGISTRY)).expect("remove isolated registry");
    let error = fixture.error();
    assert!(
        error.contains("src/registry.rs:1:1: Restore the product tool registry"),
        "{error}"
    );

    fixture.write(REGISTRY, BINDINGS);
    fs::remove_file(fixture.0.join(CONTRACT)).expect("remove isolated contract");
    let error = fixture.error();
    assert!(
        error.contains("contracts/mcp.json:1:1: Restore the published MCP tool contract"),
        "{error}"
    );
}
