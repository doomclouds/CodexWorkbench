use crate::Diagnostic;
use crate::arch::{
    Layer, Module, PublicTypes, is_database_dependency, path_names, protected_macro,
};
use proc_macro2::{Span, TokenStream, TokenTree};
use std::collections::{HashMap, HashSet};
use syn::ext::IdentExt;
use syn::parse::Parser;
use syn::punctuated::Punctuated;
use syn::spanned::Spanned;
use syn::visit::{self, Visit};
use syn::{
    Attribute, Block, Expr, File, FnArg, Item, ItemImpl, ItemMod, ItemUse, Macro, Meta, Pat, Path,
    Signature, Stmt, Token, Type, UseTree, Visibility,
};

type Aliases = HashMap<String, Vec<String>>;

pub(super) struct Checker<'a, 'source> {
    module: &'a Module<'source>,
    public_types: &'a PublicTypes,
    diagnostics: &'a mut Vec<Diagnostic>,
    aliases: Aliases,
    file_paths: HashSet<String>,
}

impl<'a, 'source> Checker<'a, 'source> {
    pub(super) fn new(
        module: &'a Module<'source>,
        public_types: &'a PublicTypes,
        diagnostics: &'a mut Vec<Diagnostic>,
    ) -> Self {
        Self {
            module,
            public_types,
            diagnostics,
            aliases: Aliases::new(),
            file_paths: HashSet::new(),
        }
    }

    fn report(&mut self, span: Span, rule: &str, message: impl Into<String>) {
        self.diagnostics
            .push(self.module.diagnostic(span, rule, message));
    }

    fn path(&mut self, names: &[String], span: Span, reexport: bool) {
        let names = canonical_path(names, &self.aliases, &self.module.segments);
        let packages: Vec<_> = names.iter().map(String::as_str).collect();
        self.check_layer(&packages, span, reexport);
        self.check_capability(&packages, span, reexport);
    }

    fn check_layer(&mut self, names: &[&str], span: Span, reexport: bool) {
        let ["crate", name, ..] = names else { return };
        let Some(target) = Layer::from_name(name) else {
            return;
        };
        let origin = self.module.layer;
        let exposes_internals = reexport || !self.is_public_path(target, names);
        if !origin.can_depend_on(target) || (target != origin && exposes_internals) {
            self.report(
                span,
                "rust/layer-dependency",
                format!(
                    "{origin:?} must use a permitted public entry point; found {}.",
                    names.join("::")
                ),
            );
        }
    }

    fn is_public_path(&self, target: Layer, names: &[&str]) -> bool {
        match names {
            [_, _, name, _] => self.public_types.contains(&(target, (*name).to_owned())),
            _ => names.len() <= 3,
        }
    }

    fn check_capability(&mut self, names: &[&str], span: Span, reexport: bool) {
        let Some(root) = names.first().copied() else {
            return;
        };
        if is_database_dependency(root) {
            self.report(
                span,
                "rust/io-boundary",
                "This Rust MCP stage cannot access SQLite; use the application port.",
            );
            return;
        }
        match capability(names) {
            Some(Capability::Stdio) if !self.module.stdio || reexport => {
                self.report(
                    span,
                    "rust/stdio-boundary",
                    "Only transport/stdio.rs may own the protocol streams and stdout macros.",
                );
            }
            Some(Capability::Diagnostics) if !self.can_write_diagnostics() || reexport => {
                self.report(
                    span,
                    "rust/io-boundary",
                    "Write diagnostics from the platform adapter or protocol transport.",
                );
            }
            Some(Capability::Environment) if !self.module.layer.owns_environment() || reexport => {
                self.report(
                    span,
                    "rust/io-boundary",
                    "Only bootstrap and infrastructure may access operating-system I/O.",
                );
            }
            Some(Capability::Task) if !self.module.layer.owns_environment() || reexport => {
                self.report(
                    span,
                    "rust/async-boundary",
                    "Only bootstrap and infrastructure may spawn or manage runtime tasks.",
                );
            }
            _ => {}
        }
    }

    fn macro_path(&mut self, path: &Path) {
        let names = path_names(path);
        if names.len() == 1 && protected_macro(&names[0]) {
            self.path(&[String::from("std"), names[0].clone()], path.span(), false);
            return;
        }
        self.path(&names, path.span(), false);
    }

    fn can_write_diagnostics(&self) -> bool {
        self.module.stdio || self.module.layer.owns_environment()
    }

    fn reject_manual_message(&mut self, path: &Path) {
        let names = canonical_path(&path_names(path), &self.aliases, &self.module.segments);
        let parts: Vec<_> = names.iter().map(String::as_str).collect();
        if matches!(
            parts.as_slice(),
            ["prost", "Message" | "Oneof" | "Enumeration"]
        ) {
            self.report(
                path.span(),
                "rust/protobuf-source",
                "Generate wire messages from the existing Studio II Protobuf schema.",
            );
        }
    }

    fn macro_tokens(&mut self, stream: TokenStream) {
        let tokens: Vec<_> = stream.into_iter().collect();
        let mut index = 0;
        while let Some(token) = tokens.get(index) {
            match token {
                TokenTree::Group(group) => self.macro_tokens(group.stream()),
                TokenTree::Ident(ident) => {
                    let (names, next) = token_path(&tokens, index);
                    self.path(&names, ident.span(), false);
                    if names.len() == 1 && punctuation(tokens.get(next), '!') {
                        self.macro_identifier(ident);
                    }
                    index = next;
                    continue;
                }
                _ => {}
            }
            index += 1;
        }
    }

    fn macro_identifier(&mut self, ident: &syn::Ident) {
        let name = ident.unraw().to_string();
        if protected_macro(&name) {
            self.path(&[String::from("std"), name], ident.span(), false);
        }
    }

    fn check_attribute(&mut self, meta: &Meta) {
        let Meta::List(list) = meta else { return };
        if list.path.is_ident("derive") {
            let paths = Punctuated::<Path, Token![,]>::parse_terminated.parse2(list.tokens.clone());
            if let Ok(paths) = paths {
                paths
                    .iter()
                    .for_each(|path| self.reject_manual_message(path));
            }
        }
        if list.path.is_ident("cfg_attr") {
            let attributes =
                Punctuated::<Meta, Token![,]>::parse_terminated.parse2(list.tokens.clone());
            if let Ok(attributes) = attributes {
                attributes
                    .iter()
                    .skip(1)
                    .for_each(|attribute| self.check_attribute(attribute));
            }
        }
    }

    fn path_value(&self, expr: &Expr) -> bool {
        match expr {
            Expr::Call(call) => self.path_constructor(&call.func),
            Expr::Path(path) => path
                .path
                .get_ident()
                .is_some_and(|ident| self.file_paths.contains(&ident.unraw().to_string())),
            Expr::MethodCall(call) => self.path_value(&call.receiver),
            Expr::Paren(paren) => self.path_value(&paren.expr),
            Expr::Reference(reference) => self.path_value(&reference.expr),
            _ => false,
        }
    }

    fn path_constructor(&self, expr: &Expr) -> bool {
        let Expr::Path(path) = expr else { return false };
        self.platform_path(&path.path)
    }

    fn platform_path(&self, path: &Path) -> bool {
        let names = canonical_path(&path_names(path), &self.aliases, &self.module.segments);
        let names: Vec<_> = names.iter().map(String::as_str).collect();
        matches!(names.as_slice(), ["std", "path", "Path" | "PathBuf", ..])
    }

    fn path_type(&self, ty: &Type) -> bool {
        match ty {
            Type::Path(path) => self.platform_path(&path.path),
            Type::Reference(reference) => self.path_type(&reference.elem),
            Type::Paren(paren) => self.path_type(&paren.elem),
            Type::Group(group) => self.path_type(&group.elem),
            _ => false,
        }
    }

    fn path_binding(&mut self, pattern: &Pat, inferred: bool) {
        match pattern {
            Pat::Ident(binding) => {
                let name = binding.ident.unraw().to_string();
                if inferred {
                    self.file_paths.insert(name);
                } else {
                    self.file_paths.remove(&name);
                }
            }
            Pat::Type(typed) => self.path_binding(&typed.pat, self.path_type(&typed.ty)),
            _ => {}
        }
    }

    fn function_block(&mut self, signature: &Signature, block: &Block) {
        let previous = std::mem::take(&mut self.file_paths);
        for input in &signature.inputs {
            if let FnArg::Typed(typed) = input {
                self.path_binding(&typed.pat, self.path_type(&typed.ty));
            }
        }
        self.visit_block(block);
        self.file_paths = previous;
    }
}

impl<'ast> Visit<'ast> for Checker<'_, '_> {
    fn visit_file(&mut self, node: &'ast File) {
        self.aliases.extend(imports(node.items.iter()));
        for item in &node.items {
            if self.module.layer == Layer::Root && !matches!(item, Item::Mod(_)) {
                self.report(
                    item.span(),
                    "rust/layer-dependency",
                    "lib.rs may only declare the top-level layers.",
                );
            }
        }
        visit::visit_file(self, node);
    }

    fn visit_block(&mut self, node: &'ast Block) {
        let previous = self.aliases.clone();
        let previous_paths = self.file_paths.clone();
        self.aliases
            .extend(imports(node.stmts.iter().filter_map(|stmt| match stmt {
                Stmt::Item(item) => Some(item),
                _ => None,
            })));
        visit::visit_block(self, node);
        self.aliases = previous;
        self.file_paths = previous_paths;
    }

    fn visit_item_mod(&mut self, node: &'ast ItemMod) {
        let name = node.ident.unraw().to_string();
        let inline_wire = self.module.layer == Layer::Protocol && name == "wire";
        if node.content.is_some() && !inline_wire {
            self.report(
                node.ident.span(),
                "rust/layer-dependency",
                "Put each module in its owning source directory.",
            );
        }
        visit::visit_item_mod(self, node);
    }

    fn visit_item_extern_crate(&mut self, node: &'ast syn::ItemExternCrate) {
        self.report(
            node.span(),
            "rust/layer-dependency",
            "Import approved dependencies with explicit use paths.",
        );
    }

    fn visit_item_use(&mut self, node: &'ast ItemUse) {
        let public = !matches!(node.vis, Visibility::Inherited);
        for (names, _, span) in use_paths(&node.tree, Vec::new()) {
            self.path(&names, span, public);
        }
    }

    fn visit_path(&mut self, node: &'ast Path) {
        self.path(&path_names(node), node.span(), false);
        visit::visit_path(self, node);
    }

    fn visit_item_impl(&mut self, node: &'ast ItemImpl) {
        if let Some((_, path, _)) = &node.trait_ {
            self.reject_manual_message(path);
        }
        visit::visit_item_impl(self, node);
    }

    fn visit_item_fn(&mut self, node: &'ast syn::ItemFn) {
        node.attrs
            .iter()
            .for_each(|attr| self.visit_attribute(attr));
        self.visit_signature(&node.sig);
        self.function_block(&node.sig, &node.block);
    }

    fn visit_impl_item_fn(&mut self, node: &'ast syn::ImplItemFn) {
        node.attrs
            .iter()
            .for_each(|attr| self.visit_attribute(attr));
        self.visit_visibility(&node.vis);
        self.visit_signature(&node.sig);
        self.function_block(&node.sig, &node.block);
    }

    fn visit_local(&mut self, node: &'ast syn::Local) {
        visit::visit_local(self, node);
        let inferred = node
            .init
            .as_ref()
            .is_some_and(|init| self.path_value(&init.expr));
        self.path_binding(&node.pat, inferred);
    }

    fn visit_attribute(&mut self, node: &'ast Attribute) {
        self.check_attribute(&node.meta);
        visit::visit_attribute(self, node);
    }

    fn visit_expr_method_call(&mut self, node: &'ast syn::ExprMethodCall) {
        let method = node.method.unraw().to_string();
        let filesystem = path_io_method(&method) && self.path_value(&node.receiver);
        if filesystem && !self.module.layer.owns_environment() {
            self.report(
                node.method.span(),
                "rust/io-boundary",
                "Read filesystem state through the platform adapter.",
            );
        }
        visit::visit_expr_method_call(self, node);
    }

    fn visit_item_macro(&mut self, node: &'ast syn::ItemMacro) {
        if node.mac.path.is_ident("macro_rules") {
            let managed = self.module.layer == Layer::Registry
                && node
                    .ident
                    .as_ref()
                    .is_some_and(|ident| ident.unraw() == "bind_tools");
            if !managed {
                self.report(
                    node.mac.path.span(),
                    "rust/layer-dependency",
                    "Declare capability use in an ordinary Rust item that the boundary can check.",
                );
            }
        }
        visit::visit_item_macro(self, node);
    }

    fn visit_macro(&mut self, node: &'ast Macro) {
        if self.module.layer == Layer::Protocol && generated_descriptors(node) {
            return;
        }
        self.macro_path(&node.path);
        self.macro_tokens(node.tokens.clone());
    }
}

enum Capability {
    Stdio,
    Diagnostics,
    Environment,
    Task,
}

fn capability(path: &[&str]) -> Option<Capability> {
    match path {
        [
            "std" | "tokio",
            "io",
            "stdin" | "stdout" | "Stdin" | "Stdout" | "*",
            ..,
        ]
        | ["std", "print" | "println", ..] => Some(Capability::Stdio),
        ["std" | "tokio", "io", "stderr" | "Stderr", ..]
        | ["std", "eprint" | "eprintln" | "dbg", ..] => Some(Capability::Diagnostics),
        ["std", "path", "Path" | "PathBuf", method, ..] if path_io_method(method) => {
            Some(Capability::Environment)
        }
        ["std" | "core", "include_str" | "include_bytes", ..]
        | [
            "std" | "tokio" | "async_std",
            "fs" | "net" | "process" | "env",
            ..,
        ]
        | ["std", "os", ..]
        | ["std", "time", "SystemTime" | "Instant" | "*", ..]
        | ["tokio", "time", ..]
        | [
            "reqwest" | "hyper" | "ureq" | "async_process" | "tempfile" | "rand" | "getrandom"
            | "nix" | "libc" | "rustix" | "sysinfo",
            ..,
        ] => Some(Capability::Environment),
        ["tokio" | "async_std", "spawn" | "task" | "runtime", ..]
        | ["std", "thread", ..]
        | ["futures", "executor", ..] => Some(Capability::Task),
        _ => None,
    }
}

fn path_io_method(name: &str) -> bool {
    matches!(
        name,
        "canonicalize"
            | "read_link"
            | "read_dir"
            | "metadata"
            | "symlink_metadata"
            | "exists"
            | "try_exists"
            | "is_file"
            | "is_dir"
            | "is_symlink"
    )
}

fn imports<'a>(items: impl Iterator<Item = &'a Item>) -> Aliases {
    items
        .filter_map(|item| match item {
            Item::Use(item) => Some(use_paths(&item.tree, Vec::new())),
            _ => None,
        })
        .flatten()
        .filter_map(|(names, alias, _)| alias.map(|alias| (alias, names)))
        .collect()
}

pub(super) fn use_paths(
    tree: &UseTree,
    mut prefix: Vec<String>,
) -> Vec<(Vec<String>, Option<String>, Span)> {
    match tree {
        UseTree::Path(path) => {
            prefix.push(path.ident.unraw().to_string());
            use_paths(&path.tree, prefix)
        }
        UseTree::Group(group) => group
            .items
            .iter()
            .flat_map(|item| use_paths(item, prefix.clone()))
            .collect(),
        UseTree::Name(name) => {
            let name = name.ident.unraw().to_string();
            let span = tree.span();
            if name == "self" && !prefix.is_empty() {
                let alias = prefix.last().cloned();
                return vec![(prefix, alias, span)];
            }
            prefix.push(name.clone());
            vec![(prefix, Some(name), span)]
        }
        UseTree::Rename(rename) => {
            if rename.ident != "self" {
                prefix.push(rename.ident.unraw().to_string());
            }
            vec![(prefix, Some(rename.rename.unraw().to_string()), tree.span())]
        }
        UseTree::Glob(glob) => {
            prefix.push(String::from("*"));
            vec![(prefix, None, glob.span())]
        }
    }
}

fn canonical_path(path: &[String], aliases: &Aliases, module: &[String]) -> Vec<String> {
    let mut path = path.to_vec();
    let mut expanded = HashSet::new();
    while let Some(head) = path.first() {
        if !expanded.insert(head.clone()) {
            break;
        }
        let Some(import) = aliases.get(head) else {
            break;
        };
        path = import.iter().chain(path.iter().skip(1)).cloned().collect();
    }
    module_path(path, module)
}

fn module_path(path: Vec<String>, module: &[String]) -> Vec<String> {
    let supers = path
        .iter()
        .take_while(|name| name.as_str() == "super")
        .count();
    let explicit_self = path.first().is_some_and(|name| name == "self");
    if supers == 0 && !explicit_self {
        return path;
    }
    let depth = module.len().saturating_sub(supers);
    let skip = supers + usize::from(explicit_self);
    std::iter::once(String::from("crate"))
        .chain(module[..depth].iter().cloned())
        .chain(path.into_iter().skip(skip))
        .collect()
}

fn punctuation(token: Option<&TokenTree>, symbol: char) -> bool {
    matches!(token, Some(TokenTree::Punct(punctuation)) if punctuation.as_char() == symbol)
}

fn token_path(tokens: &[TokenTree], mut index: usize) -> (Vec<String>, usize) {
    let mut result = Vec::new();
    while let Some(TokenTree::Ident(ident)) = tokens.get(index) {
        result.push(ident.unraw().to_string());
        index += 1;
        if !punctuation(tokens.get(index), ':') || !punctuation(tokens.get(index + 1), ':') {
            break;
        }
        index += 2;
    }
    (result, index)
}

fn generated_descriptors(node: &Macro) -> bool {
    node.path.is_ident("include_bytes")
        && node.tokens.to_string() == r#"concat ! (env ! ("OUT_DIR") , "/studio-descriptor.bin")"#
}
