use super::{ToolError, json, png_dimensions, scope};

#[test]
fn selection_and_historical_limits_match_the_public_contract() -> Result<(), ToolError> {
    assert_eq!(
        scope(&json!({"regionId":"section"}), "svg")?,
        json!({"selection":{"objectIds":["section"]}})
    );
    assert!(scope(&json!({"ids":["shape","shape"]}), "png").is_err());
    assert!(scope(&json!({"atRevision":2}), "zip").is_err());
    assert!(scope(&json!({"scale":1.5}), "svg").is_err());
    Ok(())
}

#[test]
fn reads_dimensions_from_the_png_header() -> Result<(), ToolError> {
    let bytes = [
        137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 1, 0, 0, 0, 0, 128,
    ];
    assert_eq!(png_dimensions(&bytes)?, (256, 128));
    assert!(png_dimensions(&bytes[..22]).is_err());
    Ok(())
}
