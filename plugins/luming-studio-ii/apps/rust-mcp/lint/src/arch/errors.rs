use crate::Diagnostic;
use crate::arch::{Module, last_name};
use std::collections::{HashMap, HashSet};
use syn::spanned::Spanned;
use syn::visit::{self, Visit};
use syn::{Block, Expr, File, FnArg, ImplItemFn, ItemFn, Pat, Signature, Stmt};

type ModuleFile<'ast, 'source> = (Module<'source>, &'ast File);
type Functions = HashMap<String, HashSet<String>>;
type Aliases = HashMap<String, String>;

pub(super) fn protected_functions(modules: &[ModuleFile<'_, '_>]) -> HashSet<String> {
    let mut functions = Functions::new();
    for (_, ast) in modules {
        let mut dependencies = Dependencies {
            functions: &mut functions,
            aliases: file_aliases(ast),
        };
        dependencies.visit_file(ast);
    }
    let mut protected = HashSet::from([String::from("read_catalog")]);
    while extend_protected(&functions, &mut protected) {}
    protected
}

fn extend_protected(functions: &Functions, protected: &mut HashSet<String>) -> bool {
    let before = protected.len();
    let next: Vec<_> = functions
        .iter()
        .filter(|(_, calls)| !calls.is_disjoint(protected))
        .map(|(name, _)| name.clone())
        .collect();
    protected.extend(next);
    protected.len() != before
}

struct Dependencies<'a> {
    functions: &'a mut Functions,
    aliases: Aliases,
}

impl Dependencies<'_> {
    fn function(&mut self, name: String, body: &Block) {
        let mut references = References {
            calls: HashSet::new(),
            aliases: self.aliases.clone(),
        };
        references.visit_block(body);
        self.functions
            .entry(name)
            .or_default()
            .extend(references.calls);
        self.visit_block(body);
    }
}

impl<'ast> Visit<'ast> for Dependencies<'_> {
    fn visit_item_fn(&mut self, node: &'ast ItemFn) {
        self.function(node.sig.ident.to_string(), &node.block);
    }

    fn visit_impl_item_fn(&mut self, node: &'ast ImplItemFn) {
        self.function(node.sig.ident.to_string(), &node.block);
    }
}

struct References {
    calls: HashSet<String>,
    aliases: Aliases,
}

impl<'ast> Visit<'ast> for References {
    fn visit_expr_path(&mut self, node: &'ast syn::ExprPath) {
        if node.path.segments.len() > 1 {
            self.record_path(&node.path);
        }
        visit::visit_expr_path(self, node);
    }

    fn visit_expr_call(&mut self, node: &'ast syn::ExprCall) {
        if let Expr::Path(path) = node.func.as_ref() {
            self.record_path(&path.path);
        }
        visit::visit_expr_call(self, node);
    }

    fn visit_expr_method_call(&mut self, node: &'ast syn::ExprMethodCall) {
        self.calls.insert(node.method.to_string());
        visit::visit_expr_method_call(self, node);
    }

    fn visit_block(&mut self, node: &'ast Block) {
        let saved = self.aliases.clone();
        self.aliases.extend(block_aliases(node));
        visit::visit_block(self, node);
        self.aliases = saved;
    }

    fn visit_item_fn(&mut self, _node: &'ast ItemFn) {}

    fn visit_macro(&mut self, node: &'ast syn::Macro) {
        crate::style::macro_expressions(node)
            .iter()
            .for_each(|expr| self.visit_expr(expr));
    }
}

impl References {
    fn record_path(&mut self, path: &syn::Path) {
        if let Some(name) = referenced_name(path, &self.aliases) {
            self.calls.insert(name);
        }
    }
}

struct Checker<'a, 'source> {
    module: &'a Module<'source>,
    protected: &'a HashSet<String>,
    diagnostics: &'a mut Vec<Diagnostic>,
    aliases: Aliases,
    bindings: HashSet<String>,
    propagate: bool,
    nested_result: bool,
}

impl Checker<'_, '_> {
    fn expression(&mut self, expr: &Expr, propagate: bool) {
        let saved = self.propagate;
        self.propagate = propagate;
        visit::visit_expr(self, expr);
        self.propagate = saved;
    }

    fn result_block(&mut self, block: &Block, propagate: bool) {
        let saved = self.aliases.clone();
        let bindings = self.bindings.clone();
        self.aliases.extend(block_aliases(block));
        for (index, stmt) in block.stmts.iter().enumerate() {
            let next = block.stmts.get(index + 1);
            match stmt {
                Stmt::Expr(expr, None) => self.expression(expr, propagate && next.is_none()),
                Stmt::Local(local) => {
                    let tail = propagate && index + 2 == block.stmts.len();
                    self.result_binding(local, next, tail);
                }
                _ => self.visit_stmt(stmt),
            }
        }
        self.aliases = saved;
        self.bindings = bindings;
    }

    fn result_binding(&mut self, local: &syn::Local, next: Option<&Stmt>, tail: bool) {
        let ident = binding(&local.pat);
        let forwarded = ident
            .is_some_and(|ident| next.is_some_and(|stmt| forwards_statement(stmt, ident, tail)));
        if let Some(initializer) = &local.init {
            self.expression(&initializer.expr, forwarded);
            if let Some((_, diverge)) = &initializer.diverge {
                self.visit_expr(diverge);
            }
        }
        if let Some(ident) = ident {
            self.bindings.insert(ident.to_string());
        }
    }

    fn named_function(&mut self, signature: &Signature, block: &Block) {
        let nested = self.nested_result;
        let previous = std::mem::take(&mut self.bindings);
        self.bindings
            .extend(signature.inputs.iter().filter_map(|arg| match arg {
                FnArg::Typed(arg) => binding(&arg.pat).map(ToString::to_string),
                FnArg::Receiver(_) => None,
            }));
        self.nested_result = false;
        self.result_block(block, true);
        self.nested_result = nested;
        self.bindings = previous;
    }

    fn protected_reference(&mut self, name: &str, span: proc_macro2::Span, propagate: bool) {
        if self.protected.contains(name) && (!propagate || self.nested_result) {
            self.diagnostics.push(self.module.diagnostic(
                span,
                "rust/error-propagation",
                format!(
                    "Propagate {name}'s Result directly with ? or return it from a named function."
                ),
            ));
        }
    }
}

impl<'ast> Visit<'ast> for Checker<'_, '_> {
    fn visit_item_fn(&mut self, node: &'ast ItemFn) {
        self.named_function(&node.sig, &node.block);
    }

    fn visit_impl_item_fn(&mut self, node: &'ast ImplItemFn) {
        self.named_function(&node.sig, &node.block);
    }

    fn visit_block(&mut self, node: &'ast Block) {
        self.result_block(node, false);
    }

    fn visit_expr(&mut self, node: &'ast Expr) {
        self.expression(node, false);
    }

    fn visit_expr_path(&mut self, node: &'ast syn::ExprPath) {
        if let Some(name) = self.function_name(&node.path) {
            self.protected_reference(&name, node.span(), false);
        }
        visit::visit_expr_path(self, node);
    }

    fn visit_expr_call(&mut self, node: &'ast syn::ExprCall) {
        if let Expr::Path(path) = node.func.as_ref() {
            if let Some(name) = self.function_name(&path.path) {
                self.protected_reference(&name, path.span(), self.propagate);
            }
        } else {
            self.visit_expr(&node.func);
        }
        node.args.iter().for_each(|arg| self.visit_expr(arg));
    }

    fn visit_expr_method_call(&mut self, node: &'ast syn::ExprMethodCall) {
        let name = node.method.to_string();
        self.protected_reference(&name, node.method.span(), self.propagate);
        let preserves_result =
            matches!(name.as_str(), "map" | "map_err" | "inspect" | "inspect_err");
        self.expression(&node.receiver, self.propagate && preserves_result);
        node.args.iter().for_each(|arg| self.visit_expr(arg));
    }

    fn visit_expr_await(&mut self, node: &'ast syn::ExprAwait) {
        self.expression(&node.base, self.propagate);
    }

    fn visit_expr_try(&mut self, node: &'ast syn::ExprTry) {
        self.expression(&node.expr, true);
    }

    fn visit_expr_return(&mut self, node: &'ast syn::ExprReturn) {
        if let Some(expr) = &node.expr {
            self.expression(expr, true);
        }
    }

    fn visit_expr_paren(&mut self, node: &'ast syn::ExprParen) {
        self.expression(&node.expr, self.propagate);
    }

    fn visit_expr_group(&mut self, node: &'ast syn::ExprGroup) {
        self.expression(&node.expr, self.propagate);
    }

    fn visit_expr_block(&mut self, node: &'ast syn::ExprBlock) {
        self.result_block(&node.block, self.propagate);
    }

    fn visit_expr_if(&mut self, node: &'ast syn::ExprIf) {
        self.visit_expr(&node.cond);
        self.result_block(&node.then_branch, self.propagate);
        if let Some((_, branch)) = &node.else_branch {
            self.expression(branch, self.propagate);
        }
    }

    fn visit_expr_match(&mut self, node: &'ast syn::ExprMatch) {
        let preserves_error = self.propagate && matches_known_result(node);
        self.expression(&node.expr, preserves_error);
        for arm in &node.arms {
            if let Some((_, guard)) = &arm.guard {
                self.visit_expr(guard);
            }
            self.expression(&arm.body, self.propagate);
        }
    }

    fn visit_expr_closure(&mut self, node: &'ast syn::ExprClosure) {
        let saved = self.nested_result;
        self.nested_result = true;
        visit::visit_expr_closure(self, node);
        self.nested_result = saved;
    }

    fn visit_expr_async(&mut self, node: &'ast syn::ExprAsync) {
        let saved = self.nested_result;
        self.nested_result = true;
        visit::visit_expr_async(self, node);
        self.nested_result = saved;
    }

    fn visit_macro(&mut self, node: &'ast syn::Macro) {
        crate::style::macro_expressions(node)
            .iter()
            .for_each(|expr| self.visit_expr(expr));
    }
}

impl Checker<'_, '_> {
    fn function_name(&self, path: &syn::Path) -> Option<String> {
        let local = path
            .get_ident()
            .is_some_and(|ident| self.bindings.contains(&ident.to_string()));
        if local {
            return None;
        }
        referenced_name(path, &self.aliases)
    }
}

fn binding(pattern: &Pat) -> Option<&syn::Ident> {
    match pattern {
        Pat::Ident(binding) => Some(&binding.ident),
        Pat::Type(typed) => binding(&typed.pat),
        _ => None,
    }
}

fn forwards_statement(stmt: &Stmt, ident: &syn::Ident, tail: bool) -> bool {
    match stmt {
        Stmt::Expr(expr, semicolon) => forwards(expr, ident, tail && semicolon.is_none()),
        Stmt::Local(local) => local
            .init
            .as_ref()
            .is_some_and(|init| forwards(&init.expr, ident, false)),
        _ => false,
    }
}

fn forwards(expr: &Expr, ident: &syn::Ident, returned: bool) -> bool {
    match expr {
        Expr::Try(node) => forwards(&node.expr, ident, true),
        Expr::Return(node) => node
            .expr
            .as_ref()
            .is_some_and(|expr| forwards(expr, ident, true)),
        Expr::Paren(node) => forwards(&node.expr, ident, returned),
        Expr::Await(node) => forwards(&node.base, ident, returned),
        Expr::Path(node) => returned && node.path.is_ident(ident),
        _ => false,
    }
}

fn matches_known_result(node: &syn::ExprMatch) -> bool {
    let [first, second] = node.arms.as_slice() else {
        return false;
    };
    let Some((left, left_kind)) = result_pattern(first) else {
        return false;
    };
    let Some((right, right_kind)) = result_pattern(second) else {
        return false;
    };
    match (left_kind.as_str(), right_kind.as_str()) {
        ("Err", "Ok") => returns_error(&first.body, left),
        ("Ok", "Err") => returns_error(&second.body, right),
        _ => false,
    }
}

fn result_pattern(arm: &syn::Arm) -> Option<(&syn::Ident, String)> {
    if arm.guard.is_some() {
        return None;
    }
    let Pat::TupleStruct(pattern) = &arm.pat else {
        return None;
    };
    if pattern.elems.len() != 1 {
        return None;
    }
    let pattern_binding = binding(pattern.elems.first()?)?;
    Some((pattern_binding, last_name(&pattern.path)?))
}

fn returns_error(expr: &Expr, ident: &syn::Ident) -> bool {
    let Expr::Call(call) = expr else { return false };
    let Expr::Path(path) = call.func.as_ref() else {
        return false;
    };
    path.path.is_ident("Err")
        && call.args.len() == 1
        && call
            .args
            .first()
            .is_some_and(|arg| forwards(arg, ident, true))
}

fn file_aliases(file: &File) -> Aliases {
    file.items.iter().flat_map(import_aliases).collect()
}

fn block_aliases(block: &Block) -> Aliases {
    block
        .stmts
        .iter()
        .filter_map(|stmt| match stmt {
            Stmt::Item(item) => Some(item),
            _ => None,
        })
        .flat_map(import_aliases)
        .collect()
}

fn import_aliases(item: &syn::Item) -> Aliases {
    let syn::Item::Use(item) = item else {
        return Aliases::new();
    };
    super::paths::use_paths(&item.tree, Vec::new())
        .into_iter()
        .filter_map(|(names, alias, _)| Some((alias?, names.last()?.clone())))
        .collect()
}

fn referenced_name(path: &syn::Path, aliases: &Aliases) -> Option<String> {
    let name = last_name(path)?;
    if path.segments.len() != 1 {
        return Some(name);
    }
    let mut current = &name;
    let mut seen = HashSet::new();
    while let Some(alias) = aliases.get(current) {
        if !seen.insert(current) {
            break;
        }
        current = alias;
    }
    Some(current.clone())
}

pub(super) fn check(
    module: &Module<'_>,
    ast: &File,
    protected: &HashSet<String>,
    diagnostics: &mut Vec<Diagnostic>,
) {
    let mut checker = Checker {
        module,
        protected,
        diagnostics,
        aliases: file_aliases(ast),
        bindings: HashSet::new(),
        propagate: false,
        nested_result: false,
    };
    checker.visit_file(ast);
}
