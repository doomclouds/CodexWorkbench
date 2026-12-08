use super::{Input, iso_date};
use serde_json::{Value, json};

#[test]
fn validates_javascript_text_and_version_boundaries() -> Result<(), String> {
    let args = json!({
        "id": format!("\u{feff}{} ", "😀".repeat(100)),
        "name": " 中文 ",
        "overflow": "18446744073709551616",
        "unsafe": 9_007_199_254_740_992_u64,
        "valid": "18446744073709551615",
        "validFloat": 1.0,
    });
    let input = Input::new(&args, "invalid").map_err(|error| error.message)?;
    assert_eq!(
        input.id("id").map_err(|error| error.message)?,
        "😀".repeat(100)
    );
    assert_eq!(input.title("name").map_err(|error| error.message)?, "中文");
    assert_eq!(
        input.version("valid").map_err(|error| error.message)?,
        "18446744073709551615"
    );
    assert_eq!(
        input.version("validFloat").map_err(|error| error.message)?,
        "1"
    );
    assert!(input.version("unsafe").is_err());
    assert!(input.version("overflow").is_err());
    Ok(())
}

#[test]
fn timestamps_keep_the_node_utc_millisecond_shape() -> Result<(), String> {
    let result = iso_date(&Value::String("1735689600123".into())).map_err(|error| error.message)?;
    assert_eq!(result, "2025-01-01T00:00:00.123Z");
    Ok(())
}

#[test]
fn tool_schema_observes_only_the_node_zod_trim_transforms() {
    let id = format!("\n{}\t", "X".repeat(200));
    let args = json!({
        "projectId": id, "purposeIds":[" purpose "], "query":" preserve query ",
        "tagFilter":{"ids":[" tag "],"match":"all"},
    });
    assert_eq!(
        super::normalize_for_schema("artifact_list", &args),
        Some(json!({
            "projectId":"X".repeat(200),"purposeIds":["purpose"],"query":" preserve query ",
            "tagFilter":{"ids":["tag"],"match":"all"},
        })),
    );
    let html = json!({
        "title":" Trimmed ", "source":" Keep Source ", "folderId":" Invalid As Before ",
        "hostRef":{"hostId":" Keep Host ID "}, "purposeNames":[" Trimmed Name "],
    });
    assert_eq!(
        super::normalize_for_schema("html_page_manage", &html),
        Some(json!({
            "title":"Trimmed","source":" Keep Source ","folderId":" Invalid As Before ",
            "hostRef":{"hostId":" Keep Host ID "},"purposeNames":["Trimmed Name"],
        })),
    );
    let opaque = json!({"batchId":" Original Batch ID "});
    assert_eq!(super::normalize_for_schema("folder_manage", &opaque), None);
    let title = json!({"name": format!(" {} ", "字".repeat(201))});
    assert!(
        Input::new(&title, "title")
            .and_then(|input| input.title("name"))
            .is_err()
    );
    let invalid_id = json!({"id":"a\tb"});
    assert!(
        Input::new(&invalid_id, "id")
            .and_then(|input| input.id("id"))
            .is_err()
    );
}
