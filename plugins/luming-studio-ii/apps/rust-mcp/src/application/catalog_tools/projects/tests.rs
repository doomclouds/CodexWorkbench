use super::{Input, PurposeAction};
use serde_json::json;

#[test]
fn tag_edits_reject_missing_values_and_invalid_version_or_color() -> Result<(), String> {
    let action = PurposeAction::parse("update", true).ok_or("missing tag update")?;
    for payload in [
        json!({"action":"update","projectId":"p","tagId":"t","commandId":"c","expectedVersion":1}),
        json!({"action":"update","projectId":"p","tagId":"t","commandId":"c","expectedVersion":"01","name":"valid"}),
        json!({"action":"update","projectId":"p","tagId":"t","commandId":"c","expectedVersion":"1","color":"#xyz123"}),
    ] {
        let input = Input::new(&payload, "invalid update").map_err(|error| error.message)?;
        assert!(action.request(&input, true).is_err(), "{payload}");
    }
    Ok(())
}

#[test]
fn maps_a_tag_write_to_the_existing_purpose_rpc_without_losing_work_data() -> Result<(), String> {
    let payload = json!({
        "action":"create", "projectId":"project", "commandId":" command ",
        "name":" review ", "color":"#A10B3C", "workId":"page", "workKind":"html-page"
    });
    let action = PurposeAction::parse("create", true).ok_or("missing tag create")?;
    let input = Input::new(&payload, "invalid tag").map_err(|error| error.message)?;
    let request = action
        .request(&input, true)
        .map_err(|error| error.message)?;
    assert_eq!(
        request,
        json!({
            "action":"CATALOG_PURPOSE_ACTION_CREATE", "projectId":"project", "commandId":"command",
            "purposeId":null, "name":"review", "color":"#A10B3C",
            "workId":"page", "workKind":"CATALOG_WORK_KIND_HTML_PAGE", "expectedVersion":null
        })
    );
    Ok(())
}
