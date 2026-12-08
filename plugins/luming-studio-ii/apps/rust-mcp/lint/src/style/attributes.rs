use crate::{Diagnostic, Source};
use proc_macro2::{Delimiter, Group, Span, TokenStream, TokenTree};
use syn::ext::IdentExt;
use syn::parse::{Parse, ParseStream};
use syn::punctuated::Punctuated;
use syn::spanned::Spanned;
use syn::visit::{self, Visit};
use syn::{Attribute, Ident, ItemMacro, ItemUse, LitStr, Macro, Meta, Token, UseTree};

const GENERATED_MODULE: &str = "/luming.studio.v1.rs";

type MetaList = Punctuated<Meta, Token![,]>;

struct SourcePolicy<'a> {
    source: &'a Source,
    diagnostics: &'a mut Vec<Diagnostic>,
    generated_include_seen: bool,
}

struct GeneratedInclude;

impl Parse for GeneratedInclude {
    fn parse(input: ParseStream<'_>) -> syn::Result<Self> {
        let macro_call: Macro = input.parse()?;
        if !macro_call.path.is_ident("concat") {
            return Err(input.error("expected concat"));
        }

        let (env, suffix) = macro_call
            .parse_body::<GeneratedPath>()
            .map(|path| (path.env, path.suffix))?;
        if !env.path.is_ident("env") || suffix.value() != GENERATED_MODULE {
            return Err(input.error("unexpected generated include path"));
        }
        if env.parse_body::<LitStr>()?.value() != "OUT_DIR" {
            return Err(input.error("generated protocol is read from OUT_DIR"));
        }

        Ok(Self)
    }
}

struct GeneratedPath {
    env: Macro,
    suffix: LitStr,
}

impl Parse for GeneratedPath {
    fn parse(input: ParseStream<'_>) -> syn::Result<Self> {
        let env = input.parse()?;
        input.parse::<Token![,]>()?;
        Ok(Self {
            env,
            suffix: input.parse()?,
        })
    }
}

fn has_name(path: &syn::Path, name: &str) -> bool {
    path.get_ident().is_some_and(|ident| ident.unraw() == name)
}

fn lowered_doc_comment(meta: &Meta) -> bool {
    meta.span()
        .source_text()
        .is_some_and(|text| text.starts_with('/'))
}

impl SourcePolicy<'_> {
    fn report(&mut self, span: Span, rule: &str, message: &str) {
        self.diagnostics
            .push(Diagnostic::new(self.source, span, rule, message));
    }

    fn reject_include(&mut self, span: Span) {
        self.report(
            span,
            "rust/source-boundary",
            "Only src/protocol.rs may include the generated OUT_DIR protocol module.",
        );
    }

    fn include_import(&mut self, ident: &Ident) {
        if ident.unraw() == "include" {
            self.reject_include(ident.span());
        }
    }

    fn managed_protocol_include(&self, invocation: &Macro) -> bool {
        !self.generated_include_seen
            && self.source.path == self.source.root.join("src").join("protocol.rs")
            && invocation.parse_body::<GeneratedInclude>().is_ok()
    }

    fn meta(&mut self, meta: &Meta) {
        let path = meta.path();
        let first = path.segments.first().map(|segment| segment.ident.unraw());
        if first.as_ref().is_some_and(is_lint_exception) {
            self.report(
                meta.span(),
                "rust/no-lint-exceptions",
                "Local lint exceptions are prohibited.",
            );
        }
        if has_name(path, "path") {
            self.report(
                meta.span(),
                "rust/source-boundary",
                "Use the standard Rust module path.",
            );
        }
        if has_name(path, "doc") && matches!(meta, Meta::NameValue(_)) && !lowered_doc_comment(meta)
        {
            self.report(
                meta.span(),
                "rust/no-source-comments",
                "Move this inline documentation to a project document.",
            );
        }
        if let Meta::List(list) = meta {
            self.meta_list(list);
        }
    }

    fn meta_list(&mut self, list: &syn::MetaList) {
        if has_name(&list.path, "cfg_attr")
            && let Ok(items) = list.parse_args_with(MetaList::parse_terminated)
        {
            items.iter().skip(1).for_each(|item| self.meta(item));
        }
    }

    fn tokens(&mut self, stream: TokenStream) {
        let tokens: Vec<_> = stream.into_iter().collect();
        for (index, token) in tokens.iter().enumerate() {
            match token {
                TokenTree::Ident(ident) => self.macro_token(ident, &tokens[index..]),
                TokenTree::Punct(punctuation) if punctuation.as_char() == '#' => {
                    self.attribute_token(&tokens[index + 1..]);
                }
                TokenTree::Group(group) => self.tokens(group.stream()),
                _ => {}
            }
        }
    }

    fn macro_token(&mut self, ident: &Ident, tokens: &[TokenTree]) {
        if ident.unraw() == "include" && is_punctuation(tokens.get(1), '!') {
            self.reject_include(ident.span());
        }
        if ident == "use" {
            self.macro_import(tokens);
        }
    }

    fn macro_import(&mut self, tokens: &[TokenTree]) {
        let Some(end) = tokens
            .iter()
            .position(|token| is_punctuation(Some(token), ';'))
        else {
            return;
        };
        let import = tokens[..=end].iter().cloned().collect();
        if let Ok(item) = syn::parse2::<ItemUse>(import) {
            self.visit_use_tree(&item.tree);
        }
    }

    fn attribute_token(&mut self, tokens: &[TokenTree]) {
        let index = usize::from(is_punctuation(tokens.first(), '!'));
        if let Some(TokenTree::Group(group)) = tokens.get(index) {
            self.attribute_group(group);
        }
    }

    fn attribute_group(&mut self, group: &Group) {
        if group.delimiter() == Delimiter::Bracket
            && let Ok(meta) = syn::parse2(group.stream())
        {
            self.meta(&meta);
        }
    }
}

fn is_lint_exception(ident: &Ident) -> bool {
    ["allow", "expect", "clippy", "rustfmt"]
        .iter()
        .any(|name| ident == name)
}

fn is_punctuation(token: Option<&TokenTree>, expected: char) -> bool {
    matches!(token, Some(TokenTree::Punct(punctuation)) if punctuation.as_char() == expected)
}

impl<'ast> Visit<'ast> for SourcePolicy<'_> {
    fn visit_attribute(&mut self, node: &'ast Attribute) {
        self.meta(&node.meta);
        visit::visit_attribute(self, node);
    }

    fn visit_item_macro(&mut self, node: &'ast ItemMacro) {
        if has_name(&node.mac.path, "include") && self.managed_protocol_include(&node.mac) {
            self.generated_include_seen = true;
            return;
        }

        visit::visit_item_macro(self, node);
    }

    fn visit_macro(&mut self, node: &'ast Macro) {
        if node
            .path
            .segments
            .last()
            .is_some_and(|segment| segment.ident.unraw() == "include")
        {
            self.reject_include(node.path.span());
        }
        self.tokens(node.tokens.clone());
    }

    fn visit_use_tree(&mut self, node: &'ast UseTree) {
        match node {
            UseTree::Path(path) => self.include_import(&path.ident),
            UseTree::Name(name) => self.include_import(&name.ident),
            UseTree::Rename(rename) => self.include_import(&rename.ident),
            _ => {}
        }
        visit::visit_use_tree(self, node);
    }
}

pub(super) fn check(source: &Source, ast: &syn::File, diagnostics: &mut Vec<Diagnostic>) {
    let mut policy = SourcePolicy {
        source,
        diagnostics,
        generated_include_seen: false,
    };
    policy.visit_file(ast);
}
