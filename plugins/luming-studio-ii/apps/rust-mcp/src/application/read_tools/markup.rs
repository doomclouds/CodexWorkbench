use super::clip;
use scraper::{Html, node::Node};
use unicode_normalization::UnicodeNormalization;

const TEXT_LIMIT: usize = 2_400;
const MARKUP_LIMIT: usize = 512 * 1024;
const SEARCH_HIDDEN: &[&str] = &["iframe", "object", "textarea"];
const HIDDEN: &[&str] = &["head", "script", "style", "template", "noscript"];
const BLOCKS: &[&str] = &[
    "article", "br", "div", "h1", "h2", "h3", "h4", "h5", "h6", "li", "p", "section", "td", "th",
    "tr",
];

pub(super) fn normalize(text: &str) -> String {
    let composed: String = text.nfc().collect();
    composed.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn hidden_node(node: &scraper::node::Element, search: bool) -> bool {
    let name = node.name();
    let attributes = node.attr("hidden").is_some() || node.attr("aria-hidden") == Some("true");
    attributes || HIDDEN.contains(&name) || (search && SEARCH_HIDDEN.contains(&name))
}

pub(super) fn visible_markup(markup: &str, search: bool) -> (String, bool) {
    let input = if search {
        markup
    } else {
        clip(markup, MARKUP_LIMIT)
    };
    let tree = Html::parse_document(input);
    let mut pending = vec![Some(tree.tree.root())];
    let mut output = String::new();
    let mut size = 0;
    while let Some(entry) = pending.pop() {
        let Some(node) = entry else {
            output.push(' ');
            continue;
        };
        let element = node.value().as_element();
        if element.is_some_and(|element| hidden_node(element, search)) {
            continue;
        }
        if let Node::Text(text) = node.value() {
            size += append_markup(&mut output, text, search);
        }
        if search && element.is_some_and(|element| BLOCKS.contains(&element.name())) {
            output.push(' ');
            pending.push(None);
        }
        pending.extend(node.children().rev().map(Some));
        if !search && size > TEXT_LIMIT {
            break;
        }
    }

    (output, !pending.is_empty() || input.len() < markup.len())
}

fn append_markup(output: &mut String, fragment: &str, search: bool) -> usize {
    if search {
        output.push_str(fragment);
        return 0;
    }
    let normalized = fragment.split_whitespace().collect::<Vec<_>>().join(" ");
    let fragment = clip(&normalized, TEXT_LIMIT + 1);
    if fragment.is_empty() {
        return 0;
    }
    if !output.is_empty() {
        output.push(' ');
    }
    output.push_str(fragment);

    fragment.encode_utf16().count() + 1
}

pub(super) fn rich_value(value: &serde_json::Value, bounded: bool, depth: usize) -> String {
    if bounded && depth >= 12 {
        return String::new();
    }
    if let Some(text) = value.as_str() {
        return if bounded {
            clip(text, TEXT_LIMIT).to_owned()
        } else {
            text.to_owned()
        };
    }
    if let Some(values) = value.as_array() {
        let max = if bounded { 24 } else { values.len() };
        let joined: String = values
            .iter()
            .take(max)
            .map(|child| rich_value(child, bounded, depth + 1))
            .collect();
        return if bounded {
            clip(&joined, TEXT_LIMIT).to_owned()
        } else {
            joined
        };
    }
    if let Some(child) = value.get("text").or_else(|| value.get("content")) {
        return rich_value(child, bounded, depth + 1);
    }

    String::new()
}

pub(super) fn visible_rich(text: &str) -> String {
    text.split('\n')
        .map(|line| {
            let line = line.strip_suffix('\r').unwrap_or(line);
            let mut output = String::new();
            append_inline(list_body(line), &mut output);
            output
        })
        .collect::<Vec<_>>()
        .join("\n")
}

fn list_body(line: &str) -> &str {
    let content = line.trim_start();
    if let Some(bullet) = content.strip_prefix("- ") {
        return bullet;
    }
    let digits = content.bytes().take_while(u8::is_ascii_digit).count();
    if digits > 0
        && let Some(ordered) = content[digits..].strip_prefix(". ")
    {
        return ordered;
    }

    line
}

fn append_inline(mut tail: &str, output: &mut String) {
    while let Some(first) = tail.chars().next() {
        if let Some((content, remaining, recurse)) = inline_part(tail, first) {
            if recurse {
                append_inline(content, output);
            } else {
                output.push_str(content);
            }
            tail = remaining;
        } else {
            output.push(first);
            tail = &tail[first.len_utf8()..];
        }
    }
}

fn inline_part(tail: &str, first: char) -> Option<(&str, &str, bool)> {
    match first {
        '\\' => {
            let following = tail.get(1..2)?.chars().next()?;
            "\\*_`[]"
                .contains(following)
                .then_some((&tail[1..2], &tail[2..], false))
        }
        '`' => {
            let close = tail[1..].find('`')? + 1;
            (close > 1).then_some((&tail[1..close], &tail[close + 1..], false))
        }
        '[' => link_part(tail),
        '*' | '_' => Some(emphasis_part(tail, first)),
        _ => None,
    }
}

fn link_end(tail: &str) -> Option<usize> {
    let mut escaped = false;
    for (index, character) in tail.char_indices().skip(1) {
        if character == ']' && !escaped {
            return Some(index);
        }
        escaped = character == '\\' && !escaped;
    }

    None
}

fn link_part(tail: &str) -> Option<(&str, &str, bool)> {
    let label = link_end(tail)?;
    let href = tail[label + 1..].strip_prefix('(')?;
    let close = href.find(')').filter(|end| *end != 0)?;
    let end = label + 3 + close;
    let accepted =
        url::Url::parse(&href[..close]).is_ok_and(|url| matches!(url.scheme(), "http" | "https"));
    if accepted {
        return Some((&tail[1..label], &tail[end..], true));
    }

    Some((&tail[..end], &tail[end..], false))
}

fn marker_run(input: &str, marker: char) -> usize {
    input
        .chars()
        .take_while(|candidate| *candidate == marker)
        .count()
}

fn closing_run(tail: &str, marker: char, width: usize) -> Option<usize> {
    let mut position = width;
    while let Some(next) = tail[position..].find(marker) {
        let start = position + next;
        let length = marker_run(&tail[start..], marker);
        let escaped = tail[..start]
            .bytes()
            .rev()
            .take_while(|byte| *byte == b'\\')
            .count()
            % 2
            != 0;
        if length == width && !escaped && start > width {
            return Some(start);
        }
        position = start + length;
    }

    None
}

fn emphasis_part(tail: &str, marker: char) -> (&str, &str, bool) {
    let width = marker_run(tail, marker);
    if width <= 3
        && let Some(close) = closing_run(tail, marker, width)
    {
        return (&tail[width..close], &tail[close + width..], true);
    }

    (&tail[..width], &tail[width..], false)
}
