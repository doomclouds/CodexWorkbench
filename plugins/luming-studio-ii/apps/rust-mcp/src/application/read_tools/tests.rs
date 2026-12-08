use super::{Object, ToolError, data, markup, page, regions};
use serde_json::json;

const NODE_CURSOR: &str = "WyJbW1wiYm9hcmRJZFwiLFwiYm9hcmQtc21va2VcIl0sW1wiZWxlbWVudElkXCIsbnVsbF0sW1wiZmVlZGJhY2tJZFwiLG51bGxdLFtcImxpbWl0XCIsMV0sW1wibW9kZVwiLFwic3VtbWFyeVwiXV0iLCI3IiwxLDBd";

#[test]
fn loads_node_cursor_and_rejects_updated_revision() -> Result<(), ToolError> {
    let fields = Object::from_iter([
        ("mode".to_owned(), json!("summary")),
        ("limit".to_owned(), json!(1)),
        ("boardId".to_owned(), json!("board-smoke")),
        ("elementId".to_owned(), json!(null)),
        ("feedbackId".to_owned(), json!(null)),
    ]);
    let page = page::Page::read(&fields, "7", 16_384)?.resume(Some(NODE_CURSOR))?;
    assert_eq!(page.offset, 1);
    assert_eq!(page.next(1, 0), NODE_CURSOR);

    let stale = page::Page::read(&fields, "8", 16_384)?.resume(Some(NODE_CURSOR));
    assert!(matches!(stale, Err(error) if error.code == "CURSOR_STALE"));

    Ok(())
}

#[test]
fn returns_complete_utf16_source_with_fixed_budget() -> Result<(), ToolError> {
    let fields = Object::new();
    let source = "协作🧪\n".repeat(15_000);
    let mut received = String::new();
    let mut cursor = None;
    loop {
        let page = page::Page::read(&fields, "9", 32 * 1024)?.resume(cursor.as_deref())?;
        let data = page::source_page(&source, "svg", &fields, &page)?;
        assert_eq!(data["offset"], received.encode_utf16().count());
        assert!(data.to_string().len() <= 32 * 1024);
        received.push_str(super::text(&data, "svg"));
        let Some(next) = data["nextCursor"].as_str() else {
            break;
        };
        cursor = Some(next.to_owned());
    }
    assert_eq!(received, source);

    Ok(())
}

#[test]
fn resolves_rotated_bounds_and_nested_sections() {
    let scene = [
        json!({"objectId": "section", "kind": "section"}),
        json!({"objectId": "child", "parentId": "section", "geometry": {
            "x": 0, "y": 0, "width": 10, "height": 2, "rotation": 90,
        }}),
        json!({"objectId": "nested", "parentId": "child"}),
        json!({"objectId": "other", "parentId": "missing"}),
    ];
    let scope = json!({"kind": "section", "sectionId": "section"});
    let selected = regions::select(&scene, &scope);
    assert_eq!(selected.objects, [&scene[0], &scene[1], &scene[2]]);
    let scope = json!({"kind": "region", "bounds": {"x": 4, "y": 5, "width": 1, "height": 1}});
    assert_eq!(regions::select(&scene, &scope).objects, [&scene[1]]);
}

#[test]
fn retains_only_visible_markup_and_decodes_rich_text() {
    let source = r#"<svg><text>Hello &amp; world</text><text aria-hidden="true">invisible</text><style>not content</style></svg>"#;
    assert_eq!(
        markup::visible_markup(source, false),
        ("Hello & world".to_owned(), false)
    );
    assert_eq!(
        markup::normalize(&markup::visible_markup(source, true).0),
        "Hello & world"
    );

    let rich = r#"  1. **A** with \*literal and [visible](https://example.test/) plus `B`"#;
    assert_eq!(
        markup::visible_rich(rich),
        "A with *literal and visible plus B"
    );
    assert_eq!(markup::normalize("e\u{301} \n text"), "é text");
}

#[test]
fn frozen_targets_require_original_object_and_revision() -> Result<(), ToolError> {
    let anchor = json!({"sourceBoardRevision": "7", "target": {
        "contentPoint": {"objectId": "doc", "geometryVersion": "0", "payloadVersion": "1",
            "document": {"blockIds": ["block"]}},
    }});
    let object = json!({"objectId": "doc", "geometryVersion": "0", "payloadVersion": "1"});
    assert_eq!(data::frozen_revision(&anchor, None)?, Some("7".to_owned()));
    assert_eq!(
        data::frozen_target(&anchor, &object)?,
        Some(&anchor["target"]["contentPoint"])
    );
    let changed = json!({"objectId": "doc", "geometryVersion": "0", "payloadVersion": "2"});
    assert!(
        matches!(data::frozen_target(&anchor, &changed), Err(error) if error.code == "VERSION_NOT_FOUND")
    );
    let foreign = json!({"objectId": "other"});
    assert!(
        matches!(data::frozen_target(&anchor, &foreign), Err(error) if error.code == "OUT_OF_SCOPE")
    );

    Ok(())
}

#[test]
fn formats_javascript_decimal_and_exponent_boundaries() -> Result<(), ToolError> {
    let values = json!([0.0, -0.0, 8.0, 1e-6, 1e-7, 1e20, 1e21, -1e21, 1.25]);
    assert_eq!(
        super::json_text::stringify(&values)?,
        "[0,0,8,0.000001,1e-7,100000000000000000000,1e+21,-1e+21,1.25]"
    );

    Ok(())
}
