use super::*;

#[test]
fn folder_listing_preserves_scope_pagination_and_defaults() -> Result<(), ToolError> {
    let global = list_request(&json!({}))?;
    assert_eq!(global.route, "BoardCatalogService/ListFolder");
    assert_eq!(global.body["pageSize"], 10);
    assert_eq!(global.body["includeHtmlPages"], false);
    let project = list_request(&json!({ "projectId": " test ", "pageSize": 1, "offset": 0 }))?;
    assert_eq!(project.body["projectId"], "test");
    assert_eq!(project.body["includeHtmlPages"], true);
    assert_eq!(project.body["offset"], 0);
    let explicit = list_request(&json!({ "projectId": "test", "includeHtmlPages": false }))?;
    assert_eq!(explicit.body["includeHtmlPages"], false);
    let trashed = list_request(&json!({ "trashed": true, "cursor": "next" }))?;
    assert_eq!(trashed.route, "BoardCatalogService/ListDeletedFolders");
    assert_eq!(trashed.body["cursor"], "next");
    assert!(trashed.body.get("includeHtmlPages").is_none());
    Ok(())
}

#[test]
fn listing_rejects_wrong_scope_pagination_and_unknown_fields() {
    for args in [
        json!({ "cursor": "ordinary" }),
        json!({ "trashed": true, "cursor": "next", "offset": 0 }),
        json!({ "trashed": true, "folderId": "root" }),
        json!({ "trashed": true, "includeHtmlPages": false }),
        json!({ "folderId": "bad.id" }),
        json!({ "pageSize": 21 }),
        json!({ "offset": 4294967296_u64 }),
        json!({ "projectId": null }),
        json!({ "unknown": true }),
    ] {
        assert!(list_request(&args).is_err(), "{args}");
    }
}

#[test]
fn list_result_preserves_oneof_items_and_omits_missing_offset() -> Result<(), ToolError> {
    let response = json!({
        "path": [{"folderId":"root","name":"Root","projectId":"p"}],
        "items":[
            {"folder":{"folderId":"child","name":"Child"}},
            {"board":{"boardId":"board","title":"Board"}},
            {"htmlPage":{"pageId":"page","title":"Page"}}
        ],
    });
    let actual = list_result("BoardCatalogService/ListFolder", &response)?;
    assert_eq!(
        actual,
        json!({
            "path":[{"type":"folder","id":"root","name":"Root","projectId":"p"}],
            "items":[
                {"type":"folder","id":"child","name":"Child"},
                {"type":"whiteboard","id":"board","name":"Board"},
                {"type":"html-page","id":"page","name":"Page"}
            ],
        })
    );
    assert!(list_result("BoardCatalogService/ListFolder", &json!({"items":[{}]})).is_err());
    Ok(())
}

#[test]
fn recycle_pages_keep_original_location_and_cursor() -> Result<(), ToolError> {
    let response = json!({
        "batches": [{
            "batchId":"  stable  ",
            "folder":{"folderId":"leaf","name":"Leaf"},
            "counts":{"folders":1},
            "trashedAtMillis":"1700000000000",
            "originalProjectId":"archive",
            "originalProjectName":"Archived",
            "originalPath":[{"folderId":"parent","name":"Parent"}]
        }],
        "nextCursor":"next"
    });
    let actual = list_result("BoardCatalogService/ListDeletedFolders", &response)?;
    assert_eq!(
        actual,
        json!({
            "batches":[{
                "batchId":"  stable  ",
                "folder":{"type":"folder","id":"leaf","name":"Leaf"},
                "recursive":false,
                "parentFolderId":null,
                "counts":{"folders":1,"boards":0,"htmlPages":0},
                "trashedAtMillis":"1700000000000",
                "originalProjectId":"archive",
                "originalProjectName":"Archived",
                "originalPath":[{"type":"folder","id":"parent","name":"Parent"}]
            }],
            "nextCursor":"next"
        })
    );
    Ok(())
}

fn test_request(args: &Value) -> Result<Request, ToolError> {
    let input = Input::new(args, MANAGE_INPUT)?;
    manage_request(input.text("action")?, &input)
}

#[test]
fn data_for_all_folder_mutations_uses_the_correct_route() -> Result<(), ToolError> {
    let cases = [
        (
            json!({"action":"create","folderId":"x","name":" Name ","parentFolderId":"root","projectId":"project"}),
            "BoardCatalogService/CreateFolder",
        ),
        (
            json!({"action":"rename","folderId":"x","name":"New"}),
            "BoardCatalogService/RenameFolder",
        ),
        (
            json!({"action":"delete_preview","folderId":"x"}),
            "BoardCatalogService/PreviewFolderDelete",
        ),
        (
            json!({"action":"delete","folderId":"x","recursive":false,"expectedVersion":"v1","commandId":"stable"}),
            "BoardCatalogService/DeleteFolder",
        ),
        (
            json!({"action":"restore","batchId":"  stable  ","commandId":"recover"}),
            "BoardCatalogService/RestoreFolder",
        ),
        (
            json!({"action":"purge_preview","batchId":"  stable  "}),
            "BoardCatalogService/PreviewFolderPurge",
        ),
        (
            json!({"action":"purge","batchId":"  stable  ","expectedVersion":"opaque","commandId":"purge"}),
            "BoardCatalogService/PurgeFolder",
        ),
    ];
    for (args, route) in cases {
        let request = test_request(&args)?;
        assert_eq!(request.route, route);
        assert!(request.body.get("action").is_none());
        if let Some(batch) = args.get("batchId") {
            assert_eq!(&request.body["batchId"], batch);
        }
    }
    let boundary =
        test_request(&json!({"action":"restore","batchId":"x".repeat(256),"commandId":"recover"}))?;
    assert_eq!(boundary.body["batchId"], "x".repeat(256));
    let created = test_request(&json!({"action":"create","folderId":"root","name":" Trimmed "}))?;
    assert_eq!(created.body["name"], "Trimmed");
    Ok(())
}

#[test]
fn writes_reject_empty_versions_wrong_actions_and_missing_recursion_choice() {
    for args in [
        json!({"action":"create","folderId":"x","name":" "}),
        json!({"action":"rename","folderId":"x","name":"Name","parentFolderId":"root"}),
        json!({"action":"delete","folderId":"x","expectedVersion":"v1","commandId":"stable"}),
        json!({"action":"delete","folderId":"x","recursive":false,"expectedVersion":"","commandId":"stable"}),
        json!({"action":"restore","batchId":" \u{feff} ","commandId":"recover"}),
        json!({"action":"purge_preview","batchId":"x","commandId":"purge"}),
        json!({"action":"purge","batchId":"x".repeat(257),"expectedVersion":"opaque","commandId":"purge"}),
        json!({"action":"unknown"}),
    ] {
        assert!(test_request(&args).is_err(), "{args}");
    }
}

#[test]
fn confirmation_rejects_wrong_folder_batch_or_replay() -> Result<(), ToolError> {
    let request = json!({"folderId":"x","recursive":false,"commandId":"stable"});
    let purged = manage_result("delete", &request, &json!({"purgedBatchId":"stable"}))?;
    assert_eq!(purged, json!({"purgedBatchId":"stable"}));
    for result in [
        json!({"purgedBatchId":"different"}),
        json!({"purgedBatchId":"stable","batch":{}}),
        json!({"batch":{"batchId":"stable","folder":{"folderId":"x"},"recursive":true}}),
        json!({"batch":{"batchId":"stable","folder":{"folderId":"different"},"recursive":false}}),
    ] {
        assert!(
            manage_result("delete", &request, &result).is_err(),
            "{result}"
        );
    }
    assert!(
        manage_result(
            "create",
            &request,
            &json!({"folder":{"folderId":"different"}})
        )
        .is_err()
    );
    assert!(manage_result("restore", &request, &json!({"folder":{"folderId":""}})).is_err());
    assert!(
        manage_result(
            "purge",
            &json!({"batchId":"x"}),
            &json!({"receipt":{"batchId":"y","counts":{}}})
        )
        .is_err()
    );
    Ok(())
}

#[test]
fn confirmation_returns_created_renamed_restored_and_recycled_folders() -> Result<(), ToolError> {
    let request = json!({"folderId":"leaf"});
    let folder = json!({"folderId":"leaf","name":"Leaf","projectId":"project"});
    let expected =
        json!({"folder":{"type":"folder","id":"leaf","name":"Leaf","projectId":"project"}});
    for action in ["create", "rename", "restore"] {
        let response = json!({"folder":folder});
        assert_eq!(manage_result(action, &request, &response)?, expected);
    }
    for recursive in [false, true] {
        let request = json!({"folderId":"leaf","recursive":recursive,"commandId":"stable"});
        let result = json!({"batch":{
            "batchId":"stable",
            "folder":folder,
            "recursive":recursive,
            "trashedAtMillis":"42"
        }});
        let reply = manage_result("delete", &request, &result)?;
        assert_eq!(reply["batch"]["folder"], expected["folder"]);
        assert_eq!(reply["batch"]["recursive"], recursive);
        assert_eq!(reply["batch"]["trashedAtMillis"], "42");
        assert_eq!(reply["batch"]["originalPath"], json!([]));
    }
    Ok(())
}

#[test]
fn previews_and_purge_return_the_confirmed_scope() -> Result<(), ToolError> {
    let response = json!({"preview":{
        "folder":{"folderId":"x","name":"Folder"},
        "direct":{"boards":1},
        "recursive":{"boards":2},
        "version":"delete",
        "conflicts":["conflict"],
    }});
    let preview = manage_result("delete_preview", &json!({"folderId":"x"}), &response)?;
    assert_eq!(
        preview["preview"]["direct"],
        json!({"folders":0,"boards":1,"htmlPages":0})
    );
    assert_eq!(
        preview["preview"]["recursive"],
        json!({"folders":0,"boards":2,"htmlPages":0})
    );
    assert_eq!(preview["preview"]["conflicts"], json!(["conflict"]));
    let batch = json!({"batchId":"  x  "});
    let proof = json!({"preview":{"batchId":"  x  ","version":"purge","counts":{"htmlPages":1}}});
    let preview = manage_result("purge_preview", &batch, &proof)?;
    assert_eq!(preview["preview"]["version"], "purge");
    let result = json!({"receipt":{"batchId":"  x  ","counts":{"htmlPages":1}}});
    let receipt = manage_result("purge", &batch, &result)?;
    assert_eq!(
        receipt,
        json!({"receipt":{"batchId":"  x  ","counts":{"folders":0,"boards":0,"htmlPages":1}}})
    );
    Ok(())
}
