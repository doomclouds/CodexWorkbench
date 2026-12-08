use super::{CURSOR_ENGINE, page};
use crate::application::ToolError;
use base64::Engine;
use serde_json::{Value, json};

const SCOPE: &str = "html-page:page-example";
const FIRST_CURSOR: &str = "WyJodG1sLXBhZ2U6cGFnZS1leGFtcGxlIiwiMCIsMTYzODQsMF0";

fn metadata() -> Value {
    json!({ "page": { "id": "page-example", "title": "独立 HTML" }, "revision": "0" })
}

#[test]
fn html_source_keeps_node_utf16_offsets_across_pages() -> Result<(), ToolError> {
    let input = format!("<main>{}</main>", "<p>一行内容 😀</p>".repeat(1800));
    let first = page(&input, metadata(), SCOPE, "0", None)?;
    let second = page(&input, metadata(), SCOPE, "0", Some(FIRST_CURSOR))?;
    let first_html = first["html"].as_str().unwrap_or_default();
    let second_html = second["html"].as_str().unwrap_or_default();

    assert_eq!(first["offset"], 0);
    assert_eq!(first["length"], 25_213);
    assert_eq!(first_html.encode_utf16().count(), 16_384);
    assert_eq!(first["nextCursor"], FIRST_CURSOR);
    assert_eq!(second["offset"], 16_384);
    assert!(second.get("nextCursor").is_none());
    assert_eq!(format!("{first_html}{second_html}"), input);
    Ok(())
}

#[test]
fn page_ends_before_surrogate_pair() -> Result<(), ToolError> {
    let input = format!("{}😀suffix", "x".repeat(16_383));
    let first = page(&input, metadata(), SCOPE, "0", None)?;
    let first_cursor = "WyJodG1sLXBhZ2U6cGFnZS1leGFtcGxlIiwiMCIsMTYzODMsMF0";
    let second = page(&input, metadata(), SCOPE, "0", Some(first_cursor))?;

    assert_eq!(first["html"], "x".repeat(16_383));
    assert_eq!(first["nextCursor"], first_cursor);
    assert_eq!(second["offset"], 16_383);
    assert_eq!(second["html"], "😀suffix");
    Ok(())
}

#[test]
fn json_escape_bytes_count_toward_page_budget() -> Result<(), ToolError> {
    let input = "\\\n\"".repeat(18_000);
    let first = page(&input, metadata(), SCOPE, "0", None)?;
    let next = first["nextCursor"].as_str();
    let second = page(&input, metadata(), SCOPE, "0", next)?;

    assert_eq!(first["html"].as_str().map(str::len), Some(16_299));
    assert_eq!(
        first["nextCursor"],
        "WyJodG1sLXBhZ2U6cGFnZS1leGFtcGxlIiwiMCIsMTYyOTksMF0"
    );
    assert_eq!(super::json_size(&first)?, 32_768);
    assert_eq!(second["offset"], 16_299);
    assert_eq!(second["html"].as_str().map(str::len), Some(16_297));
    Ok(())
}

#[test]
fn cursor_errors_preserve_scope_revision_and_utf16_boundary_checks() {
    let split = CURSOR_ENGINE.encode(r#"["html-page:page-example","0",1,0]"#);
    let outside = CURSOR_ENGINE.encode(r#"["html-page:page-example","0",50,0]"#);
    let cases = [
        (SCOPE, "0", split.as_str(), "INVALID_CURSOR"),
        (SCOPE, "0", outside.as_str(), "INVALID_CURSOR"),
        (SCOPE, "0", "invalid cursor", "INVALID_CURSOR"),
        ("html-page:other", "0", FIRST_CURSOR, "INVALID_CURSOR"),
        (SCOPE, "1", FIRST_CURSOR, "CURSOR_STALE"),
    ];
    for (scope, revision, cursor, expected) in cases {
        let result = page("😀", metadata(), scope, revision, Some(cursor));
        assert!(result.err().is_some_and(|error| error.code == expected));
    }
}
