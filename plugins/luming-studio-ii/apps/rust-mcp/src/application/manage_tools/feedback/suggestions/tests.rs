use super::{ToolError, json, suggestion_option, view_object};

#[test]
fn preserves_option_metadata_and_proto_geometry_shape() -> Result<(), ToolError> {
    let input = json!({"optionId":"option","label":" move ","edit":{"geometry":{"updates":[]}}});
    assert_eq!(
        suggestion_option(&input)?,
        json!({"optionId":"option","label":"move","geometry":{"updates":[]}})
    );
    let projected =
        view_object(&json!({"objectId":"shape","kind":"shape","geometry":{"width":25}}));
    assert_eq!(
        projected["geometry"]["$typeName"],
        "luming.studio.v1.Geometry"
    );
    assert_eq!(projected["geometry"]["rotation"].as_f64(), Some(0.0));
    Ok(())
}
