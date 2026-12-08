use proc_macro2::{Delimiter, Group, TokenTree};
use syn::ext::IdentExt;
use syn::parse::{Parse, ParseStream, Parser};
use syn::punctuated::Punctuated;
use syn::{Expr, Macro, Pat, Token};

pub(super) struct MatchArguments {
    pub(super) subject: Expr,
    pub(super) guard: Option<Expr>,
}

impl Parse for MatchArguments {
    fn parse(input: ParseStream<'_>) -> syn::Result<Self> {
        let subject = input.parse()?;
        input.parse::<Token![,]>()?;
        Pat::parse_multi_with_leading_vert(input)?;
        let guard = if input.peek(Token![if]) {
            input.parse::<Token![if]>()?;
            Some(input.parse()?)
        } else {
            None
        };
        if input.peek(Token![,]) {
            input.parse::<Token![,]>()?;
        }

        Ok(Self { subject, guard })
    }
}

type Arguments = Punctuated<Expr, Token![,]>;

fn macro_name(invocation: &Macro, name: &str) -> bool {
    invocation
        .path
        .segments
        .last()
        .is_some_and(|segment| segment.ident.unraw() == name)
}

pub(super) fn match_arguments(invocation: &Macro) -> Option<MatchArguments> {
    if macro_name(invocation, "matches") {
        return invocation.parse_body().ok();
    }

    None
}

pub(crate) fn expressions(invocation: &Macro) -> Vec<Expr> {
    if let Some(arguments) = match_arguments(invocation) {
        return std::iter::once(arguments.subject)
            .chain(arguments.guard)
            .collect();
    }
    if macro_name(invocation, "vec") {
        let group = TokenTree::Group(Group::new(Delimiter::Bracket, invocation.tokens.clone()));
        return syn::parse2(std::iter::once(group).collect())
            .into_iter()
            .collect();
    }

    Arguments::parse_terminated
        .parse2(invocation.tokens.clone())
        .map(|arguments| arguments.into_iter().collect())
        .unwrap_or_default()
}
