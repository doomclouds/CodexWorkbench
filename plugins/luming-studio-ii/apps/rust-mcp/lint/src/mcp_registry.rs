use crate::{Diagnostic, Source, discovery};
use proc_macro2::Span;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::io::{self, ErrorKind};
use std::path::Path;
use syn::spanned::Spanned;
use syn::{Attribute, Expr, ExprArray, Item, ItemConst, Lit, LitStr, Visibility};

const RULE: &str = "rust/mcp-registry";
const REGISTRY_FILE: &str = "src/registry.rs";
const CONTRACT_FILE: &str = "contracts/mcp.json";
const TOOLS_POINTER: &str = "/tools~1list/tools";
const REGISTRY: &str = "MCP_HANDLERS";

type Sources = [(Source, syn::File)];

pub(crate) fn check(
    root: &Path,
    sources: &Sources,
    diagnostics: &mut Vec<Diagnostic>,
) -> io::Result<()> {
    let registry = root.join(REGISTRY_FILE);
    let Some((source, ast)) = sources.iter().find(|(source, _)| source.path == registry) else {
        if !registry.is_file() {
            diagnostics.push(file_error(
                root,
                REGISTRY_FILE,
                "Restore the product tool registry.",
            ));
        }
        return Ok(());
    };
    let Some(table) = registration(source, ast, diagnostics) else {
        return Ok(());
    };
    let Some(contract) = read_contract(root, diagnostics)? else {
        return Ok(());
    };
    let Some(published) = published_tools(&contract, diagnostics) else {
        return Ok(());
    };
    let handlers = application_handlers(root, sources);
    check_bindings(source, table, &published, &handlers, diagnostics);
    Ok(())
}

fn registration<'a>(
    source: &Source,
    ast: &'a syn::File,
    diagnostics: &mut Vec<Diagnostic>,
) -> Option<&'a ExprArray> {
    let tables: Vec<_> = ast
        .items
        .iter()
        .filter_map(|item| match item {
            Item::Const(item) if item.ident == REGISTRY => Some(item),
            _ => None,
        })
        .collect();

    let [table] = tables.as_slice() else {
        let first = tables
            .last()
            .map_or(Span::call_site(), |item| item.ident.span());
        diagnostics.push(Diagnostic::new(
            source,
            first,
            RULE,
            format!("Declare exactly one {REGISTRY} constant for {CONTRACT_FILE}#{TOOLS_POINTER}."),
        ));
        return None;
    };

    let bindings = registry_array(table);
    if bindings.is_none() {
        diagnostics.push(Diagnostic::new(
            source, table.ident.span(), RULE,
            format!("{REGISTRY} must be an unconditional &[...]; list the bindings for {CONTRACT_FILE}#{TOOLS_POINTER} in that array."),
        ));
    }
    bindings
}

fn registry_array(table: &ItemConst) -> Option<&ExprArray> {
    let Expr::Reference(reference) = table.expr.as_ref() else {
        return None;
    };
    let Expr::Array(array) = reference.expr.as_ref() else {
        return None;
    };
    let conditional = has_conditions(&table.attrs) || has_conditions(&reference.attrs);
    if conditional || has_conditions(&array.attrs) {
        return None;
    }
    Some(array)
}

fn has_conditions(attributes: &[Attribute]) -> bool {
    attributes.iter().any(|attribute| {
        let path = attribute.path();
        path.is_ident("cfg") || path.is_ident("cfg_attr")
    })
}

fn file_error(root: &Path, relative: &str, message: &str) -> Diagnostic {
    let source = Source {
        root: root.into(),
        path: root.join(relative),
        text: String::new(),
    };
    Diagnostic::at_offset(&source, 0, RULE, message)
}

fn read_contract(root: &Path, diagnostics: &mut Vec<Diagnostic>) -> io::Result<Option<Source>> {
    match discovery::source(root, root.join(CONTRACT_FILE)) {
        Ok(source) => Ok(Some(source)),
        Err(error) if error.kind() == ErrorKind::NotFound => {
            diagnostics.push(file_error(
                root,
                CONTRACT_FILE,
                "Restore the published MCP tool contract used by src/registry.rs.",
            ));
            Ok(None)
        }
        Err(error) => Err(error),
    }
}

fn contract_position(index: usize) -> String {
    format!("{CONTRACT_FILE}#{TOOLS_POINTER}/{index}/name")
}

fn published_tools(
    source: &Source,
    diagnostics: &mut Vec<Diagnostic>,
) -> Option<HashMap<String, usize>> {
    let value = match serde_json::from_str::<Value>(&source.text) {
        Ok(value) => value,
        Err(error) => {
            diagnostics.push(Diagnostic::at(
                source,
                error.line(),
                error.column().max(1),
                RULE,
                format!("Fix the published MCP JSON: {error}"),
            ));
            return None;
        }
    };
    let Some(tools) = value.pointer(TOOLS_POINTER).and_then(Value::as_array) else {
        diagnostics.push(Diagnostic::at_offset(
            source,
            0,
            RULE,
            format!("Restore the published array at {CONTRACT_FILE}#{TOOLS_POINTER}."),
        ));
        return None;
    };

    Some(tool_names(source, tools, diagnostics))
}

fn tool_names(
    source: &Source,
    tools: &[Value],
    diagnostics: &mut Vec<Diagnostic>,
) -> HashMap<String, usize> {
    let mut names = HashMap::new();
    for (index, tool) in tools.iter().enumerate() {
        let name = tool
            .get("name")
            .and_then(Value::as_str)
            .filter(|name| !name.is_empty());
        let Some(name) = name else {
            diagnostics.push(Diagnostic::at_offset(
                source,
                0,
                RULE,
                format!("Add a nonempty tool name at {}.", contract_position(index)),
            ));
            continue;
        };
        if let Some(first) = names.insert(name.to_owned(), index) {
            diagnostics.push(Diagnostic::at_offset(
                source,
                0,
                RULE,
                format!(
                    "Duplicate published tool {name:?} at {} and {}; keep one descriptor.",
                    contract_position(first),
                    contract_position(index),
                ),
            ));
        }
    }
    names
}

fn application_handlers(root: &Path, sources: &Sources) -> HashSet<String> {
    let application = root.join("src/application.rs");
    let module = root.join("src/application/mod.rs");
    sources
        .iter()
        .filter(|(source, _)| source.path == application || source.path == module)
        .flat_map(|(_, ast)| ast.items.iter())
        .filter_map(|item| match item {
            Item::Fn(function) if !matches!(function.vis, Visibility::Inherited) => {
                (!has_conditions(&function.attrs)).then(|| function.sig.ident.to_string())
            }
            _ => None,
        })
        .collect()
}

fn tuple(expression: &Expr) -> Option<(&LitStr, &Expr)> {
    let Expr::Tuple(entry) = expression else {
        return None;
    };
    if entry.elems.len() != 2 || has_conditions(&entry.attrs) {
        return None;
    }
    let Expr::Lit(name) = entry.elems.first()? else {
        return None;
    };
    let Lit::Str(name) = &name.lit else {
        return None;
    };
    Some((name, entry.elems.last()?))
}

fn handler_name(expression: &Expr) -> Option<String> {
    let Expr::Path(callback) = expression else {
        return None;
    };
    if callback.qself.is_some() || has_conditions(&callback.attrs) {
        return None;
    }

    let parts: Vec<_> = callback
        .path
        .segments
        .iter()
        .map(|part| part.ident.to_string())
        .collect();
    match parts.as_slice() {
        [application, name] | [_, application, name] if application == "application" => {
            let leftmost = parts.len() == 2 || parts[0] == "crate";
            leftmost.then(|| name.clone())
        }
        _ => None,
    }
}

struct Bindings<'a> {
    source: &'a Source,
    published: &'a HashMap<String, usize>,
    handlers: &'a HashSet<String>,
    seen: HashMap<String, Span>,
    diagnostics: &'a mut Vec<Diagnostic>,
}

impl Bindings<'_> {
    fn report(&mut self, span: Span, message: impl Into<String>) {
        self.diagnostics
            .push(Diagnostic::new(self.source, span, RULE, message));
    }

    fn visit(&mut self, expression: &Expr) {
        let Some((name, callback)) = tuple(expression) else {
            self.report(expression.span(), format!("Use an unconditional (\"tool_name\", application::handler) pair from {CONTRACT_FILE}#{TOOLS_POINTER}."));
            return;
        };
        let tool = name.value();
        let Some(index) = self.published.get(&tool).copied() else {
            self.report(name.span(), format!("Tool {tool:?} is absent from {CONTRACT_FILE}#{TOOLS_POINTER}; remove the extra binding or add the published descriptor."));
            return;
        };
        if let Some(previous) = self.seen.insert(tool.clone(), name.span()) {
            self.report(name.span(), format!(
                "Duplicate binding for {tool:?} at {} (first binding on line {}); register it once.",
                contract_position(index), previous.start().line,
            ));
        }
        let exists = handler_name(callback).is_some_and(|name| self.handlers.contains(&name));
        if !exists {
            self.report(callback.span(), format!(
                "Missing application handler for {tool:?} at {}; bind an existing public application function.",
                contract_position(index),
            ));
        }
    }

    fn missing(&mut self, array: &ExprArray) {
        let mut absent: Vec<_> = self
            .published
            .iter()
            .filter(|(name, _)| !self.seen.contains_key(*name))
            .collect();
        absent.sort_unstable_by_key(|(_, index)| **index);
        for (name, index) in absent {
            self.report(array.span(), format!(
                "Missing binding for {name:?} at {}; add its tool and application handler to {REGISTRY}.",
                contract_position(*index),
            ));
        }
    }
}

fn check_bindings(
    source: &Source,
    array: &ExprArray,
    published: &HashMap<String, usize>,
    handlers: &HashSet<String>,
    diagnostics: &mut Vec<Diagnostic>,
) {
    let mut bindings = Bindings {
        source,
        published,
        handlers,
        seen: HashMap::new(),
        diagnostics,
    };
    for expression in &array.elems {
        bindings.visit(expression);
    }
    bindings.missing(array);
}
