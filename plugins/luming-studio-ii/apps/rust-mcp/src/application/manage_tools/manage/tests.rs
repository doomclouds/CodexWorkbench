use super::{catalog_receipt, json, purge_targets};

#[test]
fn preserves_order_and_versions_for_batched_purge() -> Result<(), super::ToolError> {
    let args =
        json!({"artifactIds":["second","first"],"expectedEntryVersions":{"first":1,"second":"2"}});
    let targets = purge_targets(&args)?;
    assert_eq!(
        targets,
        vec![
            json!({"boardId":"second","expectedEntryVersion":"2"}),
            json!({"boardId":"first","expectedEntryVersion":"1"})
        ]
    );
    let duplicate = json!({"artifactIds":["first","first"],"expectedEntryVersions":{"first":1}});
    assert!(matches!(purge_targets(&duplicate),Err(error) if error.message.contains("不能重复")));
    Ok(())
}

#[test]
fn rejects_a_receipt_from_a_different_command() {
    let receipt = json!({"commandId":"different","created":{"boardId":"board"}});
    let actual = catalog_receipt(&receipt, "operation");
    assert_eq!(
        actual["structuredContent"]["error"]["code"],
        "COMMIT_RESULT_UNKNOWN"
    );
    assert_eq!(
        actual["structuredContent"]["data"]["commandId"],
        "operation"
    );
}
