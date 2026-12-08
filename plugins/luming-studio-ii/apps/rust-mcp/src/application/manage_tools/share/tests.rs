use super::{json, state};

#[test]
fn only_shows_the_requested_enabled_invitation() {
    let value = json!({"role":"SHARING_ROLE_OWNER",
    "scope":"SHARING_SCOPE_LOCAL","boardId":"board","version":"2","enabled":true,
    "links":[
        {"role":"SHARING_ROLE_EDITOR","url":"https://example.test/edit","enabled":true},
        {"role":"SHARING_ROLE_VIEWER","url":"https://example.test/view","enabled":false}
    ]});
    let result = state(&value, Some("editor"));
    assert_eq!(result["invitation"]["url"], "https://example.test/edit");
    assert!(
        result["links"]
            .as_array()
            .is_some_and(|links| links.iter().all(|link| link.get("url").is_none()))
    );
    assert!(state(&value, Some("viewer")).get("invitation").is_none());
    assert!(state(&value, None).get("invitation").is_none());
}
