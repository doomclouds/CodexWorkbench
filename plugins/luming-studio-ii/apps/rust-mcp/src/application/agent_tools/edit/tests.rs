use super::{OVER_LIMIT, build_edit, check_receipt, require_section_details};
use serde_json::{Value, json};

fn section() -> Value {
    json!({
        "boardId":"board",
        "commandId":"command-1",
        "taskId":"task-1",
        "generation":"gen-1",
        "operations":[{"geometry":{"create":{"object":{"kind":"section"}}}}]
    })
}

#[test]
fn section_creation_requires_detail_but_receipt_can_recover_the_original() -> Result<(), String> {
    let mut args = section();
    let request = build_edit(&args, "agent-1").map_err(|error| error.message)?;
    assert_eq!(request.body["agentId"], "agent-1");
    assert!(require_section_details(&args).is_err());
    args["operations"][0]["geometry"]["create"]["object"]["section"] = json!({"transparent":true});
    assert!(require_section_details(&args).is_ok());

    Ok(())
}

#[test]
fn request_size_accounts_for_agent_identity() {
    let mut args = section();
    args["operations"][0]["geometry"]["boardId"] = json!("x".repeat(256 * 1024));
    let message = build_edit(&args, "agent-1")
        .err()
        .map(|error| error.message);
    assert_eq!(message.as_deref(), Some(OVER_LIMIT));
}

#[test]
fn receipt_matches_board_and_command() {
    let receipt = json!({"receipt":{"boardId":"board-1","commandId":"command-1","applied":{}}});
    assert!(check_receipt(&receipt, "board-1", "command-1").is_ok());
    assert!(check_receipt(&receipt, "board-2", "command-1").is_err());
    assert!(check_receipt(&receipt, "board-1", "command-2").is_err());
}
