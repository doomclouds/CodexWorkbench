use super::descriptors::Catalog;

#[test]
fn loads_only_declared_imports_and_shares_existing_descriptors() -> Result<(), String> {
    let mut catalog = Catalog::default();
    catalog.resolve("luming.studio.v1.BoardCatalogService")?;
    assert_eq!(catalog.loaded.len(), 1);
    assert!(
        catalog
            .pool
            .get_message_by_name("luming.studio.v1.ListBoardsRequest")
            .is_some()
    );
    assert!(
        catalog
            .pool
            .get_message_by_name("luming.studio.v1.BoardScene")
            .is_none()
    );
    catalog.resolve("luming.studio.v1.ListBoardsResponse")?;
    assert_eq!(catalog.loaded.len(), 1);
    catalog.resolve("luming.studio.v1.WhiteboardService")?;
    assert!(catalog.loaded.len() > 1);
    assert!(
        catalog
            .pool
            .get_message_by_name("google.protobuf.Struct")
            .is_some()
    );
    assert!(
        catalog
            .pool
            .get_message_by_name("luming.studio.v1.BoardScene")
            .is_some()
    );

    Ok(())
}
