use syn::visit::{self, Visit};
use syn::{
    Attribute, BinOp, Expr, ExprAsync, ExprBinary, ExprClosure, ExprIf, LocalInit, Path, Stmt,
};

const MAX_LOGICAL_OPERATORS: usize = 2;

pub(super) fn logical_operator(operator: &BinOp) -> bool {
    matches!(operator, BinOp::And(_) | BinOp::Or(_))
}

#[derive(Default)]
struct LogicalOperators(usize);

impl<'ast> Visit<'ast> for LogicalOperators {
    fn visit_expr_binary(&mut self, node: &'ast ExprBinary) {
        self.0 += usize::from(logical_operator(&node.op));
        visit::visit_expr_binary(self, node);
    }

    fn visit_expr_if(&mut self, node: &'ast ExprIf) {
        self.visit_block(&node.then_branch);
        if let Some((_, alternative)) = &node.else_branch {
            self.visit_expr(alternative);
        }
    }

    fn visit_expr_closure(&mut self, _node: &'ast ExprClosure) {}

    fn visit_expr_async(&mut self, _node: &'ast ExprAsync) {}

    fn visit_item(&mut self, _node: &'ast syn::Item) {}

    fn visit_macro(&mut self, invocation: &'ast syn::Macro) {
        if let Some(arguments) = super::super::macros::match_arguments(invocation) {
            self.visit_expr(&arguments.subject);
            return;
        }

        for expression in super::super::macros::expressions(invocation) {
            self.visit_expr(&expression);
        }
    }
}

pub(super) fn violation(expression: &Expr) -> Option<String> {
    let mut count = LogicalOperators::default();
    count.visit_expr(expression);
    (count.0 > MAX_LOGICAL_OPERATORS).then(|| {
        format!(
            "This condition uses {} logical operators; use at most {MAX_LOGICAL_OPERATORS}.",
            count.0,
        )
    })
}

pub(super) fn let_else(statement: &Stmt) -> Option<(&LocalInit, &Expr)> {
    let Stmt::Local(local) = statement else {
        return None;
    };
    let init = local.init.as_ref()?;
    let (_, alternative) = init.diverge.as_ref()?;

    Some((init, alternative))
}

fn is_test(attribute: &Attribute) -> bool {
    let path = attribute.path();
    if path.is_ident("cfg") {
        return attribute
            .parse_args::<Path>()
            .is_ok_and(|value| value.is_ident("test"));
    }

    path.is_ident("test")
}

pub(super) fn test_only(attributes: &[Attribute]) -> bool {
    attributes.iter().any(is_test)
}
