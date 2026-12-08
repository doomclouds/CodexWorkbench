mod arch;
mod discovery;
mod manifest;
mod mcp_registry;
mod style;

use proc_macro2::Span;
use std::error::Error;
use std::path::{Path, PathBuf};

pub(crate) struct Source {
    pub(crate) root: PathBuf,
    pub(crate) path: PathBuf,
    pub(crate) text: String,
}

struct Diagnostic {
    path: PathBuf,
    line: usize,
    column: usize,
    rule: String,
    message: String,
}

impl Diagnostic {
    fn new(source: &Source, span: Span, rule: &str, message: impl Into<String>) -> Self {
        let start = span.start();

        Self::at(source, start.line, start.column + 1, rule, message)
    }

    fn at(
        source: &Source,
        line: usize,
        column: usize,
        rule: &str,
        message: impl Into<String>,
    ) -> Self {
        let path = source
            .path
            .strip_prefix(&source.root)
            .unwrap_or(&source.path);

        Self {
            path: path.into(),
            line,
            column,
            rule: rule.into(),
            message: message.into(),
        }
    }

    fn render(&self) -> String {
        format!(
            "{}:{}:{}: {} [{}]",
            self.path.display(),
            self.line,
            self.column,
            self.message,
            self.rule,
        )
    }

    fn at_offset(source: &Source, offset: usize, rule: &str, message: impl Into<String>) -> Self {
        let prefix = source.text.get(..offset).unwrap_or_default();
        let line = prefix.bytes().filter(|&byte| byte == b'\n').count() + 1;
        let column = prefix
            .rsplit('\n')
            .next()
            .unwrap_or_default()
            .chars()
            .count()
            + 1;

        Self::at(source, line, column, rule, message)
    }
}

fn parse(source: Source, diagnostics: &mut Vec<Diagnostic>) -> Option<(Source, syn::File)> {
    style::check_comments(&source, diagnostics);
    match syn::parse_file(&source.text) {
        Ok(ast) => Some((source, ast)),
        Err(error) => {
            diagnostics.push(Diagnostic::new(
                &source,
                error.span(),
                "rust/parse",
                error.to_string(),
            ));
            None
        }
    }
}

fn diagnostics(root: &Path) -> Result<Vec<Diagnostic>, Box<dyn Error>> {
    let mut diagnostics = Vec::new();
    let files = discovery::discover(root)?;
    let product = manifest::check(root, &files, &mut diagnostics)?;
    let files: Vec<_> = files
        .rust
        .into_iter()
        .map(|path| discovery::source(root, path))
        .collect::<Result<Vec<_>, _>>()?
        .into_iter()
        .filter_map(|source| parse(source, &mut diagnostics))
        .collect();

    for (source, ast) in &files {
        style::check(source, ast, &mut diagnostics);
    }

    diagnostics.extend(arch::check(&files));
    if product {
        mcp_registry::check(root, &files, &mut diagnostics)?;
    }
    Ok(diagnostics)
}

pub fn check(root: &Path) -> Result<(), String> {
    let root = root.canonicalize().map_err(|error| error.to_string())?;
    let found = diagnostics(&root).map_err(|error| error.to_string())?;
    if found.is_empty() {
        return Ok(());
    }

    Err(found
        .iter()
        .map(Diagnostic::render)
        .collect::<Vec<_>>()
        .join("\n"))
}

pub fn rust_sources(root: &Path) -> Result<Vec<PathBuf>, String> {
    let root = root.canonicalize().map_err(|error| error.to_string())?;
    discovery::discover(&root)
        .map(|files| files.rust)
        .map_err(|error| error.to_string())
}
