use super::{Identity, present, request_action};
use serde_json::json;

#[test]
fn begin_maps_exactly_one_scope_and_trims_the_label() -> Result<(), String> {
    let args = json!({
        "action":"begin",
        "scope":{"bounds":{"x":0,"y":10,"width":20,"height":30}},
        "label":"\u{feff}  写入  ",
        "previousGeneration":"gen-1"
    });
    let action = request_action("begin", &args).map_err(|error| error.message)?;
    assert_eq!(
        action,
        json!({
            "scope":{"area":{"x":0,"y":10,"width":20,"height":30}},
            "label":"写入",
            "previousGeneration":"gen-1"
        })
    );
    let mut invalid = args;
    invalid["scope"]["objectIds"] = json!(["shape"]);
    assert!(request_action("begin", &invalid).is_err());

    Ok(())
}

#[test]
fn update_carries_the_wire_phase_and_rejects_extra_fields() -> Result<(), String> {
    let args = json!({"generation":"gen-1","phase":"writing","activeObjectIds":[]});
    let action = request_action("update", &args).map_err(|error| error.message)?;
    assert_eq!(
        action,
        json!({"generation":"gen-1","phase":"AGENT_ACTIVITY_PHASE_WRITING","activeObjectIds":[]})
    );
    assert!(request_action("status", &args).is_err());

    Ok(())
}

#[test]
fn workspace_response_checks_agent_and_safe_integer_lease() -> Result<(), String> {
    let identity = Identity {
        board_id: "board".to_owned(),
        task_id: "task".to_owned(),
    };
    let mut result = json!({"workspace":{
        "agentId":"agent-1",
        "taskId":"task",
        "generation":"gen-1",
        "phase":"AGENT_ACTIVITY_PHASE_VERIFYING",
        "expiresAtUnixMs":"1700000000000"
    }});
    let expected = json!({
        "boardId":"board", "taskId":"task", "generation":"gen-1", "expiresAtUnixMs":1_700_000_000_000_u64,
        "status":"active", "phase":"verifying"
    });
    let active = present(&identity, "agent-1", &result).map_err(|error| error.message)?;
    assert_eq!(active, expected);
    assert!(present(&identity, "agent-2", &result).is_err());
    result["workspace"]["expiresAtUnixMs"] = json!("9007199254740992");
    assert!(present(&identity, "agent-1", &result).is_err());

    Ok(())
}

#[test]
fn stale_generation_rejection_preserves_public_code() {
    let identity = Identity {
        board_id: "board".to_owned(),
        task_id: "task".to_owned(),
    };
    let result = json!({"rejected":"AGENT_ACTIVITY_REJECTION_GENERATION_CHANGED"});
    let code = present(&identity, "agent-1", &result)
        .err()
        .map(|error| error.code);
    assert_eq!(code.as_deref(), Some("GENERATION_CHANGED"));
}
