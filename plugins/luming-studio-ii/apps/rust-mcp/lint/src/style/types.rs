use crate::{Diagnostic, Source};
use syn::spanned::Spanned;
use syn::visit::{self, Visit};
use syn::{Path, TraitBound, Type};

const MAX_TYPE_DEPTH: usize = 3;

struct TypeDepth<'a> {
    source: &'a Source,
    diagnostics: &'a mut Vec<Diagnostic>,
    nesting: usize,
    depth: usize,
    deepest: usize,
}

fn has_arguments(path: &Path) -> bool {
    path.segments
        .iter()
        .any(|segment| !segment.arguments.is_empty())
}

fn composed(node: &Type) -> bool {
    match node {
        Type::Path(node) => has_arguments(&node.path),
        Type::Tuple(tuple) => !tuple.elems.is_empty(),
        Type::Array(_)
        | Type::BareFn(_)
        | Type::ImplTrait(_)
        | Type::Ptr(_)
        | Type::Reference(_)
        | Type::Slice(_)
        | Type::TraitObject(_) => true,
        _ => false,
    }
}

impl TypeDepth<'_> {
    fn layer(&mut self, adds_depth: bool, walk: impl FnOnce(&mut Self)) {
        let layer = usize::from(adds_depth);
        self.depth += layer;
        self.deepest = self.deepest.max(self.depth);
        walk(self);
        self.depth -= layer;
    }

    fn finish_type(&mut self, node: &Type) {
        if self.deepest > MAX_TYPE_DEPTH {
            self.diagnostics.push(Diagnostic::new(
                self.source,
                node.span(),
                "rust/type-complexity",
                format!(
                    "This type is nested {} levels; use at most {MAX_TYPE_DEPTH}.",
                    self.deepest
                ),
            ));
        }
        self.deepest = 0;
    }
}

impl<'ast> Visit<'ast> for TypeDepth<'_> {
    fn visit_type(&mut self, node: &'ast Type) {
        self.nesting += 1;
        self.layer(composed(node), |state| visit::visit_type(state, node));
        self.nesting -= 1;
        if self.nesting == 0 {
            self.finish_type(node);
        }
    }

    fn visit_trait_bound(&mut self, node: &'ast TraitBound) {
        if self.nesting == 0 {
            visit::visit_trait_bound(self, node);
        } else {
            self.layer(has_arguments(&node.path), |state| {
                visit::visit_trait_bound(state, node)
            });
        }
    }
}

pub(super) fn check(source: &Source, ast: &syn::File, diagnostics: &mut Vec<Diagnostic>) {
    TypeDepth {
        source,
        diagnostics,
        nesting: 0,
        depth: 0,
        deepest: 0,
    }
    .visit_file(ast);
}
