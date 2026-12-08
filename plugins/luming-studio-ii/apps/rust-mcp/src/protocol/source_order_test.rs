use super::{descriptors, source_order};
use serde_json::{Value, json};

fn field(tag: u8, bytes: &[u8]) -> Result<Vec<u8>, Box<dyn std::error::Error>> {
    let length = u8::try_from(bytes.len())?;
    let mut wire = vec![(tag << 3) | 2, length];
    wire.extend_from_slice(bytes);
    Ok(wire)
}

fn entry(key: &str, value: &[u8]) -> Result<Vec<u8>, Box<dyn std::error::Error>> {
    let mut pair = field(1, key.as_bytes())?;
    pair.extend(field(2, value)?);
    field(1, &pair)
}

#[test]
fn restores_numeric_keys_nested_struct_and_empty_values() -> Result<(), Box<dyn std::error::Error>>
{
    let descriptor = descriptors::with("google.protobuf.Struct", |pool| {
        pool.get_message_by_name("google.protobuf.Struct")
    })?
    .ok_or("Struct descriptor")?;
    let mut wire = entry("type", &field(3, b"test")?)?;
    wire.extend(entry("3", &[8, 0])?);
    let mut list = field(1, &[32, 0])?;
    list.extend(field(1, &field(3, b"")?)?);
    let mut nested = entry("z", &field(6, &list)?)?;
    nested.extend(entry("a", &field(5, &[])?)?);
    wire.extend(entry("nested", &field(5, &nested)?)?);
    wire.extend(entry("1", &field(3, b"one")?)?);
    wire.extend(entry("zero", &[17, 0, 0, 0, 0, 0, 0, 0, 0])?);
    let mut output: Value = json!({"nested": {"a": {}, "z": [false, ""]}, "zero": 0, "1": "one", "3": null, "type": "test"});
    source_order::restore(&descriptor, &wire, &mut output)?;
    assert_eq!(
        output.to_string(),
        r#"{"1":"one","3":null,"type":"test","nested":{"z":[false,""],"a":{}},"zero":0}"#
    );

    Ok(())
}
