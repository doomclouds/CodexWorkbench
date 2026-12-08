use super::{ToolError, group_point, json, object_id};

#[test]
fn rotates_group_coordinates_around_the_primary_object() -> Result<(), ToolError> {
    let object = json!({"geometry":{"x":10,"y":20,"width":40,"height":50,"rotation":90}});
    let (x, y) = group_point(&json!({"u":1,"v":0.5}), Some(&object))?;
    assert!((x - 30.0).abs() < 0.000001);
    assert!((y - 65.0).abs() < 0.000001);
    assert!(object_id(&json!({"objectId":"a","regionId":"b"})).is_err());
    Ok(())
}
