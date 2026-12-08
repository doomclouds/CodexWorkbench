use super::{Input, ToolError, WRITE_PARAMETERS, create_request, manage_request, note_data};
use serde_json::{Value, json};

#[test]
fn catalog_move_and_pin_preserve_presence_in_the_protobuf_oneof() -> Result<(), ToolError> {
    let move_input = json!({
        "action": "move", "pageId": "page", "commandId": "move", "expectedEntryVersion": 0,
    });
    let move_request = manage_request(&Input::new(&move_input, WRITE_PARAMETERS)?, "move", "move")?;
    assert_eq!(
        move_request,
        json!({
            "pageId": "page",
            "commandId": "move",
            "expectedEntryVersion": "0",
            "move": {},
        })
    );

    let pin_input = json!({
        "action": "pin", "pageId": "page", "commandId": "pin", "expectedEntryVersion": "1",
        "pinned": false,
    });
    let pin_request = manage_request(&Input::new(&pin_input, WRITE_PARAMETERS)?, "pin", "pin")?;
    assert_eq!(
        pin_request,
        json!({
            "pageId": "page",
            "commandId": "pin",
            "expectedEntryVersion": "1",
            "pinned": false,
        })
    );
    Ok(())
}

#[test]
fn writes_reject_action_specific_wrong_fields() -> Result<(), ToolError> {
    let bad_args = [
        json!({
            "action": "move", "commandId": "command", "pageId": "page", "expectedEntryVersion": 3,
            "folderId": "bad/folder",
        }),
        json!({
            "action": "rename", "commandId": "command", "pageId": "page", "expectedEntryVersion": 3,
            "title": "New", "pinned": false,
        }),
        json!({
            "action": "restore", "commandId": "command", "pageId": "page",
            "expectedEntryVersion": "18446744073709551616",
        }),
    ];
    for args in bad_args {
        let input = Input::new(&args, WRITE_PARAMETERS)?;
        let error = manage_request(&input, input.text("action")?, "command").err();
        assert!(error.is_some_and(|error| error.code == "INVALID_ARGUMENT"));
    }
    Ok(())
}

#[test]
fn create_request_preserves_source_and_normalizes_fields() -> Result<(), ToolError> {
    let args = json!({
        "action": "create", "commandId": "command",
        "title": "  HTML 样例  ",
        "source": "\n<main>保留空白</main>\n",
        "hostRef": { "hostId": "codex", "projectId": "repo", "label": "Folder" },
        "purposeNames": ["  项目设计  "], "tagIds": [" tag-1 "], "folderId": "parent-folder",
    });
    let result = create_request(&Input::new(&args, WRITE_PARAMETERS)?, "command")?;
    assert_eq!(
        result,
        json!({
            "commandId": "command",
            "title": "HTML 样例",
            "source": "\n<main>保留空白</main>\n",
            "hostRef": { "hostId": "codex", "projectId": "repo", "label": "Folder" },
            "purposeNames": ["项目设计"], "tagIds": ["tag-1"], "folderId": "parent-folder",
        })
    );
    Ok(())
}

#[test]
fn html_note_only_projects_public_fields() -> Result<(), ToolError> {
    let result = note_data(&json!({
        "pageId": "page", "noteId": "note", "revision": "0",
        "text": "评论", "steps": "两步", "viewportWidth": 390, "viewportHeight": 640,
        "x": 10, "y": 20, "width": 30, "height": 40, "resolved": false,
        "scroll": { "x": 0, "y": 30, "other": 3 },
        "targets": [{ "nodeId": "ok", "selector": "#ok", "tag": "button", "excerpt": "确定", "ignored": 1 }],
        "createdAtMillis": "100",
    }))?;
    assert_eq!(
        result,
        json!({
            "pageId": "page", "noteId": "note", "revision": "0",
            "text": "评论", "steps": "两步", "viewportWidth": 390, "viewportHeight": 640,
            "x": 10, "y": 20, "width": 30, "height": 40, "resolved": false,
            "scroll": { "x": 0, "y": 30 },
            "targets": [{ "nodeId": "ok", "selector": "#ok", "tag": "button", "excerpt": "确定" }],
        })
    );

    let error = note_data(&Value::Null).err();
    assert!(error.is_some_and(|error| error.code == "UNAVAILABLE"));
    Ok(())
}
