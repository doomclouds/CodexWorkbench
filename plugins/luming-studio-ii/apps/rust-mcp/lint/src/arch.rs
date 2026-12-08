mod errors;
mod paths;

use crate::{Diagnostic, Source};
use proc_macro2::Span;
use std::collections::HashSet;
use syn::ext::IdentExt;
use syn::visit::Visit;
use syn::{Item, Visibility};

#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub(super) enum Layer {
    Root,
    Binary,
    Bootstrap,
    Infrastructure,
    Transport,
    Application,
    Ports,
    Domain,
    Protocol,
    Registry,
}

impl Layer {
    fn from_name(name: &str) -> Option<Self> {
        match name.trim_end_matches(".rs") {
            "lib" => Some(Self::Root),
            "main" => Some(Self::Binary),
            "bootstrap" => Some(Self::Bootstrap),
            "infrastructure" => Some(Self::Infrastructure),
            "transport" => Some(Self::Transport),
            "application" => Some(Self::Application),
            "ports" => Some(Self::Ports),
            "domain" => Some(Self::Domain),
            "protocol" => Some(Self::Protocol),
            "registry" => Some(Self::Registry),
            _ => None,
        }
    }

    fn can_depend_on(self, target: Self) -> bool {
        if self == target {
            return true;
        }

        match self {
            Self::Root => true,
            Self::Binary => target == Self::Bootstrap,
            Self::Bootstrap => !matches!(target, Self::Root | Self::Binary),
            Self::Infrastructure => matches!(target, Self::Ports | Self::Domain | Self::Protocol),
            Self::Transport => {
                matches!(target, Self::Application | Self::Protocol | Self::Registry)
            }
            Self::Application => matches!(target, Self::Ports | Self::Domain),
            Self::Ports => target == Self::Domain,
            Self::Registry => matches!(target, Self::Protocol | Self::Application),
            Self::Domain | Self::Protocol => false,
        }
    }

    fn owns_environment(self) -> bool {
        matches!(self, Self::Bootstrap | Self::Infrastructure)
    }
}

pub(super) struct Module<'a> {
    source: &'a Source,
    layer: Layer,
    segments: Vec<String>,
    stdio: bool,
}

impl<'a> Module<'a> {
    fn locate(source: &'a Source) -> Result<Option<Self>, Diagnostic> {
        let Ok(path) = source.path.strip_prefix(source.root.join("src")) else {
            return Ok(None);
        };
        let mut segments: Vec<_> = path
            .iter()
            .filter_map(|part| part.to_str())
            .map(str::to_owned)
            .collect();
        let Some(file) = segments.pop() else {
            return Ok(None);
        };
        if segments.is_empty() && file == "lib.rs" {
            return Ok(Some(Self {
                source,
                layer: Layer::Root,
                segments,
                stdio: false,
            }));
        }
        if file != "mod.rs" {
            segments.push(file.trim_end_matches(".rs").to_owned());
        }
        let Some(layer) = segments.first().and_then(|name| Layer::from_name(name)) else {
            return Err(Diagnostic::new(
                source,
                Span::call_site(),
                "rust/layer-dependency",
                "Declare the module under its owning Rust MCP layer.",
            ));
        };
        let stdio = segments == ["transport", "stdio"];
        Ok(Some(Self {
            source,
            layer,
            segments,
            stdio,
        }))
    }

    fn diagnostic(&self, span: Span, rule: &str, message: impl Into<String>) -> Diagnostic {
        Diagnostic::new(self.source, span, rule, message)
    }
}

pub(crate) fn check(sources: &[(Source, syn::File)]) -> Vec<Diagnostic> {
    let mut diagnostics = Vec::new();
    let mut modules = Vec::new();
    for (source, ast) in sources {
        match Module::locate(source) {
            Ok(Some(module)) => modules.push((module, ast)),
            Ok(None) => (),
            Err(error) => diagnostics.push(error),
        }
    }
    let protected = errors::protected_functions(&modules);
    let public_types: PublicTypes = modules
        .iter()
        .filter(|(module, _)| module.segments.len() == 1)
        .flat_map(|(module, ast)| {
            ast.items
                .iter()
                .filter_map(|item| public_type(module.layer, item))
        })
        .collect();
    for (module, ast) in modules {
        let mut architecture = paths::Checker::new(&module, &public_types, &mut diagnostics);
        architecture.visit_file(ast);
        errors::check(&module, ast, &protected, &mut diagnostics);
    }
    diagnostics
}

type PublicTypes = HashSet<(Layer, String)>;

fn public_type(layer: Layer, item: &Item) -> Option<(Layer, String)> {
    let (name, visibility) = match item {
        Item::Enum(item) => (&item.ident, &item.vis),
        Item::Struct(item) => (&item.ident, &item.vis),
        Item::Trait(item) => (&item.ident, &item.vis),
        Item::Type(item) => (&item.ident, &item.vis),
        _ => return None,
    };
    (!matches!(visibility, Visibility::Inherited)).then(|| (layer, name.unraw().to_string()))
}

fn last_name(path: &syn::Path) -> Option<String> {
    path.segments
        .last()
        .map(|segment| segment.ident.unraw().to_string())
}

fn path_names(path: &syn::Path) -> Vec<String> {
    path.segments
        .iter()
        .map(|segment| segment.ident.unraw().to_string())
        .collect()
}

fn protected_macro(name: &str) -> bool {
    matches!(
        name,
        "print" | "println" | "eprint" | "eprintln" | "dbg" | "include_str" | "include_bytes"
    )
}

pub(crate) fn is_database_dependency(name: &str) -> bool {
    let normalized = name.replace('-', "_");
    matches!(
        normalized.as_str(),
        "rusqlite"
            | "sqlite"
            | "sqlite3_sys"
            | "libsqlite3_sys"
            | "sqlx"
            | "sqlx_sqlite"
            | "diesel"
            | "diesel_async"
            | "deadpool_sqlite"
            | "r2d2_sqlite"
            | "libsql"
            | "turso"
    )
}
