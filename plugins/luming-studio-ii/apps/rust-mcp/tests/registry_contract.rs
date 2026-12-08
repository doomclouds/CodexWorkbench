use luming_studio_ii_rust_mcp::registry::{DispatchError, dispatch, names};

#[test]
fn every_advertised_fixture_accepts_the_existing_wire_contract() {
    let access = [8, 1, 16, 1];

    assert_eq!(names().collect::<Vec<_>>(), ["wire_fixture"]);
    for name in names() {
        assert!(matches!(dispatch(name, &access), Ok(bytes) if bytes == access));
        assert!(matches!(
            dispatch(name, &[8]),
            Err(DispatchError::Decode(_))
        ));
    }
}

#[test]
fn an_unregistered_name_is_rejected() {
    assert!(matches!(
        dispatch("unregistered_fixture", &[]),
        Err(DispatchError::UnknownTool)
    ));
}
