use luming_studio_ii_rust_mcp::{bootstrap::catalog_fixture, domain::CatalogFailure};

#[test]
fn successful_catalog_read_applies_the_optional_filter() {
    assert_eq!(
        catalog_fixture(false, None),
        Ok(vec![String::from("Whiteboard"), String::from("HTML page")]),
    );
    assert_eq!(
        catalog_fixture(false, Some("HTML")),
        Ok(vec![String::from("HTML page")]),
    );
    assert_eq!(catalog_fixture(false, Some("Other")), Ok(Vec::new()));
}

#[test]
fn catalog_read_failure_remains_a_failure() {
    assert_eq!(
        catalog_fixture(true, None),
        Err(CatalogFailure::ReadUnavailable),
    );
}
