mod attributes;
mod flow;
mod macros;
mod types;

pub(crate) use macros::expressions as macro_expressions;

use crate::{Diagnostic, Source};
use ra_ap_rustc_lexer::{FrontmatterAllowed, TokenKind, strip_shebang, tokenize};

pub(crate) fn check_comments(source: &Source, diagnostics: &mut Vec<Diagnostic>) {
    let mut offset = strip_shebang(&source.text).unwrap_or(0);
    for token in tokenize(&source.text[offset..], FrontmatterAllowed::No) {
        if matches!(
            token.kind,
            TokenKind::LineComment { .. } | TokenKind::BlockComment { .. }
        ) {
            diagnostics.push(Diagnostic::at_offset(
                source,
                offset,
                "rust/no-source-comments",
                "Remove this comment and move its rationale to a test or project document.",
            ));
        }
        offset += token.len as usize;
    }
}

pub(crate) fn check(source: &Source, ast: &syn::File, diagnostics: &mut Vec<Diagnostic>) {
    attributes::check(source, ast, diagnostics);
    flow::check(source, ast, diagnostics);
    types::check(source, ast, diagnostics);
}
