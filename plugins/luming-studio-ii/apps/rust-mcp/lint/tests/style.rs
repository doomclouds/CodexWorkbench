use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};
use std::sync::atomic::{AtomicUsize, Ordering};

static NEXT_FIXTURE: AtomicUsize = AtomicUsize::new(0);

struct Sandbox(PathBuf);

impl Sandbox {
    fn new() -> Self {
        let id = NEXT_FIXTURE.fetch_add(1, Ordering::Relaxed);
        let path = std::env::temp_dir().join(format!(
            "studio-rust-lint-style-{}-{id}",
            std::process::id()
        ));
        fs::create_dir(&path).expect("create fixture root");

        Self(path)
    }

    fn write(&self, relative: impl AsRef<Path>, source: &str) {
        let path = self.0.join(relative);
        let directory = path.parent().expect("fixture parent");
        fs::create_dir_all(directory).expect("create fixture directory");
        fs::write(path, source).expect("write fixture source");
    }

    fn run(&self) -> Output {
        Command::new(env!("CARGO_BIN_EXE_studio-rust-lint"))
            .arg(&self.0)
            .output()
            .expect("run checker")
    }
}

impl Drop for Sandbox {
    fn drop(&mut self) {
        fs::remove_dir_all(&self.0).expect("remove fixture root");
    }
}

fn accept(path: &str, source: &str) {
    let sandbox = Sandbox::new();
    sandbox.write(path, source);
    let output = sandbox.run();

    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
}

fn reject(path: &str, source: &str, rule: &str) -> String {
    let sandbox = Sandbox::new();
    sandbox.write(path, source);
    let output = sandbox.run();
    let diagnostics = String::from_utf8(output.stderr).expect("UTF-8 diagnostics");
    let normalized = diagnostics.replace('\\', "/");

    assert!(!output.status.success());
    assert!(normalized.contains(path), "{diagnostics}");
    assert!(diagnostics.contains(rule), "{diagnostics}");
    diagnostics
}

const LITERALS: &str = include_str!("fixtures/literals.txt");
const COMMENTS: &str = include_str!("fixtures/comments.txt");
const SUPPRESSION: &str = include_str!("fixtures/suppression.txt");
const SOURCE_ESCAPE: &str = include_str!("fixtures/source-escape.txt");
const INCLUDE_ALIAS: &str = include_str!("fixtures/include-alias.txt");
const GENERATED: &str = include_str!("fixtures/generated-include.txt");
const FLOW_PASS: &str = include_str!("fixtures/flow-pass.txt");
const DEPTH: &str = include_str!("fixtures/depth.txt");
const COMPLEXITY: &str = include_str!("fixtures/complexity.txt");
const CONDITION: &str = include_str!("fixtures/condition.txt");
const CALLBACKS: &str = include_str!("fixtures/callbacks.txt");
const TEST_CALLBACKS: &str = include_str!("fixtures/test-callbacks.txt");
const TYPES: &str = include_str!("fixtures/types.txt");

#[test]
fn lexical_comments_and_literals() {
    accept("src/application/main.rs", LITERALS);
    let stderr = reject(
        "src/application/main.rs",
        COMMENTS,
        "rust/no-source-comments",
    );

    assert!(stderr.contains("main.rs:1:1"), "{stderr}");
    assert!(stderr.contains("main.rs:3:1"), "{stderr}");
    assert!(stderr.contains("main.rs:5:1"), "{stderr}");
    assert!(stderr.contains("main.rs:7:3"), "{stderr}");
    assert_eq!(
        stderr.matches("[rust/no-source-comments]").count(),
        4,
        "{stderr}"
    );
}

#[test]
fn all_source_locations_are_checked() {
    for path in [
        "build.rs",
        "tests/cases.rs",
        "examples/client.rs",
        "benches/bench.rs",
        "lint/src/lib.rs",
        "src/internal.generated.rs",
        "custom/helpers.rs",
    ] {
        reject(path, COMMENTS, "rust/no-source-comments");
    }
}

#[test]
fn inline_and_macro_lint_suppression_are_rejected() {
    let stderr = reject("src/main.rs", SUPPRESSION, "rust/no-lint-exceptions");

    assert_eq!(
        stderr.matches("[rust/no-lint-exceptions]").count(),
        4,
        "{stderr}"
    );
}

#[test]
fn only_the_managed_module_can_textually_include_rust() {
    accept("src/protocol.rs", GENERATED);
    reject("src/elsewhere.rs", GENERATED, "rust/source-boundary");
    reject(
        "src/protocol.rs",
        &GENERATED.repeat(2),
        "rust/source-boundary",
    );
    let stderr = reject("src/main.rs", SOURCE_ESCAPE, "rust/source-boundary");

    assert_eq!(
        stderr.matches("[rust/source-boundary]").count(),
        3,
        "{stderr}"
    );
}

#[test]
fn raw_and_grouped_macro_aliases_are_rejected() {
    let stderr = reject("src/main.rs", INCLUDE_ALIAS, "rust/source-boundary");

    assert_eq!(
        stderr.matches("[rust/source-boundary]").count(),
        2,
        "{stderr}"
    );
}

#[test]
fn cargo_targets_must_stay_in_checked_rust_sources() {
    let sandbox = Sandbox::new();
    sandbox.write(
        "Cargo.toml",
        include_str!("fixtures/cargo-targets-pass.txt"),
    );
    sandbox.write("tests/catalog.rs", LITERALS);
    sandbox.write("notes/catalog.txt", COMMENTS);
    sandbox.write("target/catalog.rs", COMMENTS);
    assert!(sandbox.run().status.success());

    sandbox.write(
        "Cargo.toml",
        include_str!("fixtures/cargo-targets-fail.txt"),
    );
    let output = sandbox.run();
    let stderr = String::from_utf8(output.stderr).expect("UTF-8 diagnostics");

    assert!(!output.status.success());
    assert_eq!(
        stderr.matches("[rust/source-boundary]").count(),
        3,
        "{stderr}"
    );
    assert!(stderr.contains("Cargo.toml:1:39"), "{stderr}");
    assert!(stderr.contains("Cargo.toml:6:9"), "{stderr}");
    assert!(stderr.contains("Cargo.toml:10:8"), "{stderr}");
}

#[test]
fn cargo_dependencies_cannot_hide_database_packages_with_aliases() {
    let stderr = reject(
        "Cargo.toml",
        include_str!("fixtures/cargo-database-aliases.txt"),
        "rust/io-boundary",
    );

    assert_eq!(stderr.matches("[rust/io-boundary]").count(), 2, "{stderr}");
    assert!(stderr.contains("Cargo.toml:6:"), "{stderr}");
    assert!(stderr.contains("Cargo.toml:9:"), "{stderr}");
}

#[test]
fn readability_limits_allow_boundary_cases_and_reject_violations() {
    accept("src/application/readable.rs", FLOW_PASS);
    reject("src/application/flow.rs", DEPTH, "rust/max-depth");
    reject("src/application/flow.rs", COMPLEXITY, "rust/complexity");
    let stderr = reject(
        "src/application/flow.rs",
        CONDITION,
        "rust/readable-condition",
    );
    assert_eq!(
        stderr.matches("[rust/readable-condition]").count(),
        3,
        "{stderr}"
    );
    reject(
        "src/application/flow.rs",
        CALLBACKS,
        "rust/max-nested-callbacks",
    );
    reject("src/application/types.rs", TYPES, "rust/type-complexity");
}

#[test]
fn test_closures_have_a_separate_limit() {
    accept("tests/catalog.rs", CALLBACKS);
    reject(
        "tests/catalog.rs",
        TEST_CALLBACKS,
        "rust/max-nested-callbacks",
    );
}
