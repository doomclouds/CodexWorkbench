mod conditions;

use crate::{Diagnostic, Source};
use proc_macro2::Span;
use std::path::Path;
use syn::spanned::Spanned;
use syn::visit::{self, Visit};
use syn::{
    Expr, ExprAsync, ExprBinary, ExprClosure, ExprForLoop, ExprIf, ExprLoop, ExprMatch, ExprTry,
    ExprWhile, ImplItemFn, ItemFn, ItemMod, LocalInit, Stmt, TraitItemFn,
};

const MAX_DEPTH: usize = 3;
const MAX_COMPLEXITY: usize = 20;
const MAX_NESTED_CALLBACKS: usize = 3;
const MAX_TEST_CALLBACKS: usize = 5;

struct Flow<'a> {
    source: &'a Source,
    diagnostics: &'a mut Vec<Diagnostic>,
    depth: usize,
    complexity: usize,
    closure_depth: usize,
    test_code: bool,
}

impl Flow<'_> {
    fn report(&mut self, span: Span, rule: &str, message: String) {
        self.diagnostics
            .push(Diagnostic::new(self.source, span, rule, message));
    }

    fn enter_branch(&mut self, span: Span) {
        self.depth += 1;
        self.complexity += 1;
        if self.depth == MAX_DEPTH + 1 {
            self.report(
                span,
                "rust/max-depth",
                format!("Control flow is nested more than {MAX_DEPTH} levels."),
            );
        }
    }

    fn branch(&mut self, span: Span, walk: impl FnOnce(&mut Self)) {
        self.enter_branch(span);
        walk(self);
        self.depth -= 1;
    }

    fn routine(&mut self, span: Span, walk: impl FnOnce(&mut Self)) {
        let parent_depth = self.depth;
        let parent_complexity = self.complexity;
        self.depth = 0;
        self.complexity = 1;
        walk(self);

        if self.complexity > MAX_COMPLEXITY {
            self.report(
                span,
                "rust/complexity",
                format!(
                    "Modified cyclomatic complexity is {}; the limit is {MAX_COMPLEXITY}.",
                    self.complexity
                ),
            );
        }
        self.depth = parent_depth;
        self.complexity = parent_complexity;
    }

    fn named_routine(
        &mut self,
        span: Span,
        attributes: &[syn::Attribute],
        walk: impl FnOnce(&mut Self),
    ) {
        let parent_test_code = self.test_code;
        let parent_closure_depth = self.closure_depth;
        self.test_code |= conditions::test_only(attributes);
        self.closure_depth = 0;
        self.routine(span, walk);
        self.closure_depth = parent_closure_depth;
        self.test_code = parent_test_code;
    }

    fn check_condition(&mut self, expression: &Expr) {
        if let Some(message) = conditions::violation(expression) {
            self.report(expression.span(), "rust/readable-condition", message);
        }
    }

    fn if_contents(&mut self, node: &ExprIf) {
        self.check_condition(&node.cond);
        self.visit_expr(&node.cond);
        self.visit_block(&node.then_branch);
        if let Some((_, alternative)) = &node.else_branch {
            self.visit_alternative(alternative);
        }
    }

    fn visit_alternative(&mut self, alternative: &Expr) {
        if let Expr::If(branch) = alternative {
            self.complexity += 1;
            self.if_contents(branch);
        } else {
            self.visit_expr(alternative);
        }
    }

    fn visit_let_else(&mut self, init: &LocalInit, alternative: &Expr) {
        self.visit_expr(&init.expr);
        self.branch(alternative.span(), |state| state.visit_expr(alternative));
    }
}

impl<'ast> Visit<'ast> for Flow<'_> {
    fn visit_item_fn(&mut self, node: &'ast ItemFn) {
        self.named_routine(node.sig.ident.span(), &node.attrs, |state| {
            visit::visit_item_fn(state, node)
        });
    }

    fn visit_impl_item_fn(&mut self, node: &'ast ImplItemFn) {
        self.named_routine(node.sig.ident.span(), &node.attrs, |state| {
            visit::visit_impl_item_fn(state, node)
        });
    }

    fn visit_trait_item_fn(&mut self, node: &'ast TraitItemFn) {
        self.named_routine(node.sig.ident.span(), &node.attrs, |state| {
            visit::visit_trait_item_fn(state, node)
        });
    }

    fn visit_item_mod(&mut self, node: &'ast ItemMod) {
        let parent = self.test_code;
        self.test_code |= conditions::test_only(&node.attrs);
        visit::visit_item_mod(self, node);
        self.test_code = parent;
    }

    fn visit_expr_async(&mut self, node: &'ast ExprAsync) {
        self.routine(node.async_token.span(), |state| {
            visit::visit_expr_async(state, node)
        });
    }

    fn visit_expr_closure(&mut self, node: &'ast ExprClosure) {
        self.closure_depth += 1;
        let limit = if self.test_code {
            MAX_TEST_CALLBACKS
        } else {
            MAX_NESTED_CALLBACKS
        };
        if self.closure_depth == limit + 1 {
            self.report(
                node.or1_token.span(),
                "rust/max-nested-callbacks",
                format!("Closures are nested more than {limit} levels."),
            );
        }
        self.routine(node.or1_token.span(), |state| {
            visit::visit_expr_closure(state, node)
        });
        self.closure_depth -= 1;
    }

    fn visit_expr_if(&mut self, node: &'ast ExprIf) {
        self.branch(node.if_token.span(), |state| state.if_contents(node));
    }

    fn visit_expr_while(&mut self, node: &'ast ExprWhile) {
        self.check_condition(&node.cond);
        self.branch(node.while_token.span(), |state| {
            visit::visit_expr_while(state, node)
        });
    }

    fn visit_expr_for_loop(&mut self, node: &'ast ExprForLoop) {
        self.branch(node.for_token.span(), |state| {
            visit::visit_expr_for_loop(state, node)
        });
    }

    fn visit_expr_loop(&mut self, node: &'ast ExprLoop) {
        self.branch(node.loop_token.span(), |state| {
            visit::visit_expr_loop(state, node)
        });
    }

    fn visit_expr_match(&mut self, node: &'ast ExprMatch) {
        self.branch(node.match_token.span(), |state| {
            visit::visit_expr_match(state, node)
        });
    }

    fn visit_arm(&mut self, node: &'ast syn::Arm) {
        if let Some((_, condition)) = &node.guard {
            self.complexity += 1;
            self.check_condition(condition);
        }
        visit::visit_arm(self, node);
    }

    fn visit_expr_try(&mut self, node: &'ast ExprTry) {
        self.complexity += 1;
        visit::visit_expr_try(self, node);
    }

    fn visit_expr_binary(&mut self, node: &'ast ExprBinary) {
        self.complexity += usize::from(conditions::logical_operator(&node.op));
        visit::visit_expr_binary(self, node);
    }

    fn visit_stmt(&mut self, statement: &'ast Stmt) {
        if let Some((init, alternative)) = conditions::let_else(statement) {
            self.visit_let_else(init, alternative);
        } else {
            visit::visit_stmt(self, statement);
        }
    }

    fn visit_macro(&mut self, invocation: &'ast syn::Macro) {
        if let Some(arguments) = super::macros::match_arguments(invocation) {
            self.visit_expr(&arguments.subject);
            if let Some(guard) = arguments.guard {
                self.complexity += 1;
                self.check_condition(&guard);
                self.visit_expr(&guard);
            }
            return;
        }

        for expression in super::macros::expressions(invocation) {
            self.visit_expr(&expression);
        }
    }
}

fn test_path(relative: &Path) -> bool {
    relative.starts_with("tests") || relative.starts_with(Path::new("lint").join("tests"))
}

pub(super) fn check(source: &Source, ast: &syn::File, diagnostics: &mut Vec<Diagnostic>) {
    let relative = source
        .path
        .strip_prefix(&source.root)
        .unwrap_or(&source.path);
    let mut flow = Flow {
        source,
        diagnostics,
        depth: 0,
        complexity: 0,
        closure_depth: 0,
        test_code: test_path(relative),
    };
    flow.visit_file(ast);
}
