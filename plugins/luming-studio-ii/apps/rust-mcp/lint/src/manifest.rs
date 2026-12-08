use crate::arch::is_database_dependency;
use crate::discovery::{self, Files};
use crate::{Diagnostic, Source};
use std::io;
use std::path::{Path, PathBuf};
use toml_edit::{Array, Document, Item, TableLike, Value};

type ManifestTable<'a> = &'a dyn TableLike;

fn paths(manifest: ManifestTable<'_>) -> Vec<&Item> {
    let mut paths = Vec::new();
    paths.extend(manifest.get("package").and_then(|value| value.get("build")));
    paths.extend(manifest.get("lib").and_then(|value| value.get("path")));
    for kind in ["bin", "test", "example", "bench"] {
        if let Some(targets) = manifest.get(kind) {
            paths.extend(target_paths(targets));
        }
    }

    paths
}

fn target_paths(targets: &Item) -> impl Iterator<Item = &Item> {
    let tables = targets
        .as_array_of_tables()
        .into_iter()
        .flat_map(|targets| targets.iter())
        .filter_map(|target| target.get("path"));
    let inline = targets
        .as_array()
        .into_iter()
        .flat_map(Array::iter)
        .filter_map(Value::as_inline_table)
        .filter_map(|target| TableLike::get(target, "path"));

    tables.chain(inline)
}

fn within_list(directory: &Path, path: &Path, allowed: &[PathBuf]) -> bool {
    if path.is_absolute() {
        return false;
    }

    directory
        .join(path)
        .canonicalize()
        .is_ok_and(|path| allowed.binary_search(&path).is_ok())
}

struct Dependency<'a> {
    name: &'a str,
    specification: &'a Item,
}

impl Dependency<'_> {
    fn package(&self) -> &str {
        self.specification
            .get("package")
            .and_then(Item::as_str)
            .unwrap_or(self.name)
    }

    fn package_item(&self) -> &Item {
        self.specification
            .get("package")
            .unwrap_or(self.specification)
    }
}

fn dependencies(manifest: ManifestTable<'_>) -> impl Iterator<Item = Dependency<'_>> {
    ["dependencies", "dev-dependencies", "build-dependencies"]
        .into_iter()
        .filter_map(move |group| manifest.get(group).and_then(Item::as_table_like))
        .flat_map(TableLike::iter)
        .map(|(name, specification)| Dependency {
            name,
            specification,
        })
}

fn dependency_tables(manifest: ManifestTable<'_>) -> impl Iterator<Item = ManifestTable<'_>> {
    let targets = manifest.get("target").and_then(Item::as_table_like);
    let target_tables = targets
        .into_iter()
        .flat_map(TableLike::iter)
        .filter_map(|(_, value)| value.as_table_like());
    let workspace = manifest.get("workspace").and_then(Item::as_table_like);

    std::iter::once(manifest)
        .chain(target_tables)
        .chain(workspace)
}

struct ManifestCheck<'a> {
    source: &'a Source,
    files: &'a Files,
    diagnostics: &'a mut Vec<Diagnostic>,
}

impl ManifestCheck<'_> {
    fn directory(&self) -> &Path {
        self.source.path.parent().unwrap_or(&self.source.root)
    }

    fn report(&mut self, item: &Item, rule: &str, message: String) {
        let offset = item.span().map_or(0, |span| span.start);
        self.diagnostics
            .push(Diagnostic::at_offset(self.source, offset, rule, message));
    }

    fn target(&mut self, item: &Item) {
        let Some(path) = item.as_str() else { return };
        if !within_list(self.directory(), Path::new(path), &self.files.rust) {
            self.report(
                item,
                "rust/source-boundary",
                format!(
                    "Cargo target {path:?} must refer to a checked .rs file inside the source tree."
                ),
            );
        }
    }

    fn local_dependency(&mut self, item: &Item) {
        let Some(path) = item.as_str() else { return };
        let manifest_path = Path::new(path).join("Cargo.toml");
        if !within_list(self.directory(), &manifest_path, &self.files.manifests) {
            self.report(
                item,
                "rust/source-boundary",
                format!(
                    "Local dependency {path:?} must refer to a checked crate in the source tree."
                ),
            );
        }
    }

    fn dependency(&mut self, dependency: Dependency<'_>) {
        let package = dependency.package();
        if is_database_dependency(package) || is_database_dependency(dependency.name) {
            self.report(
                dependency.package_item(),
                "rust/io-boundary",
                format!("Remove the {package:?} database dependency and use a service port."),
            );
        }
        if let Some(path) = dependency.specification.get("path") {
            self.local_dependency(path);
        }
    }

    fn document(&mut self, manifest: ManifestTable<'_>) {
        for path in paths(manifest) {
            self.target(path);
        }
        for dependency in dependency_tables(manifest).flat_map(dependencies) {
            self.dependency(dependency);
        }
    }
}

fn inspect_manifest(source: &Source, files: &Files, diagnostics: &mut Vec<Diagnostic>) -> bool {
    match Document::parse(source.text.as_str()) {
        Ok(manifest) => {
            ManifestCheck {
                source,
                files,
                diagnostics,
            }
            .document(manifest.as_table());
            source.path == source.root.join("Cargo.toml") && is_product(manifest.as_table())
        }
        Err(error) => {
            let offset = error.span().map_or(0, |span| span.start);
            diagnostics.push(Diagnostic::at_offset(
                source,
                offset,
                "rust/parse",
                format!("Invalid Cargo manifest: {error}"),
            ));
            false
        }
    }
}

fn is_product(manifest: ManifestTable<'_>) -> bool {
    manifest
        .get("package")
        .and_then(|package| package.get("name"))
        .and_then(Item::as_str)
        == Some("luming-studio-ii-rust-mcp")
}

pub(crate) fn check(
    root: &Path,
    files: &Files,
    diagnostics: &mut Vec<Diagnostic>,
) -> io::Result<bool> {
    let mut product = false;
    for path in &files.manifests {
        let source = discovery::source(root, path.to_owned())?;
        product |= inspect_manifest(&source, files, diagnostics);
    }

    Ok(product)
}
