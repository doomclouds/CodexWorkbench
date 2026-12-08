use prost::encoding::{DecodeContext, WireType, decode_key, decode_varint, skip_field};
use prost_reflect::{Kind, MessageDescriptor};
use serde_json::{Map, Value};
use std::collections::HashMap;

struct Message<'a> {
    tag: u32,
    bytes: &'a [u8],
}

struct Nested<'a>(&'a [u8]);

type Octets<'a> = &'a [u8];

impl<'a> Nested<'a> {
    fn next_message(&mut self) -> Result<Option<Message<'a>>, String> {
        while !self.0.is_empty() {
            let (tag, wire) = decode_key(&mut self.0).map_err(|error| error.to_string())?;
            if wire == WireType::LengthDelimited {
                let size = decode_varint(&mut self.0).map_err(|error| error.to_string())?;
                let size = usize::try_from(size).map_err(|error| error.to_string())?;
                let (bytes, tail) = self
                    .0
                    .split_at_checked(size)
                    .ok_or("Incomplete protobuf message")?;
                self.0 = tail;
                return Ok(Some(Message { tag, bytes }));
            }
            skip_field(wire, tag, &mut self.0, DecodeContext::default())
                .map_err(|error| error.to_string())?;
        }

        Ok(None)
    }

    fn matching(mut self, tag: u32) -> Result<Option<Octets<'a>>, String> {
        let mut selected = None;
        while let Some(field) = self.next_message()? {
            if field.tag == tag {
                selected = Some(field.bytes);
            }
        }

        Ok(selected)
    }
}

fn property_order(key: &str) -> (bool, u32) {
    let index = key
        .parse::<u32>()
        .ok()
        .filter(|index| *index != u32::MAX && index.to_string() == key);
    (index.is_none(), index.unwrap_or_default())
}

fn struct_fields(bytes: &[u8], value: &mut Value) -> Result<(), String> {
    let Some(fields) = value.as_object_mut() else {
        return Ok(());
    };
    let mut source = Nested(bytes);
    let mut entries = Vec::new();
    while let Some(field) = source.next_message()? {
        if field.tag == 1 {
            insert_field(field.bytes, fields, &mut entries)?;
        }
    }
    entries.sort_by_key(|(name, _)| property_order(name));
    entries.extend(std::mem::take(fields));
    fields.extend(entries);

    Ok(())
}

fn insert_field(
    bytes: &[u8],
    fields: &mut Map<String, Value>,
    entries: &mut Vec<(String, Value)>,
) -> Result<(), String> {
    let key_bytes = Nested(bytes).matching(1)?.unwrap_or_default();
    let key = std::str::from_utf8(key_bytes).map_err(|error| error.to_string())?;
    let Some(mut value) = fields.shift_remove(key) else {
        return Ok(());
    };
    if let Some(bytes) = Nested(bytes).matching(2)? {
        struct_value(bytes, &mut value)?;
    }
    entries.push((key.to_owned(), value));

    Ok(())
}

fn struct_list(bytes: &[u8], value: &mut Value) -> Result<(), String> {
    let Some(values) = value.as_array_mut() else {
        return Ok(());
    };
    let mut source = Nested(bytes);
    let mut values = values.iter_mut();
    while let Some(field) = source.next_message()? {
        if field.tag == 1
            && let Some(value) = values.next()
        {
            struct_value(field.bytes, value)?;
        }
    }

    Ok(())
}

fn struct_value(bytes: &[u8], value: &mut Value) -> Result<(), String> {
    if value.is_object()
        && let Some(fields) = Nested(bytes).matching(5)?
    {
        return struct_fields(fields, value);
    }
    if value.is_array()
        && let Some(values) = Nested(bytes).matching(6)?
    {
        return struct_list(values, value);
    }

    Ok(())
}

pub(super) fn restore(
    descriptor: &MessageDescriptor,
    bytes: &[u8],
    value: &mut Value,
) -> Result<(), String> {
    match descriptor.full_name() {
        "google.protobuf.Struct" => struct_fields(bytes, value),
        "google.protobuf.Value" => struct_value(bytes, value),
        "google.protobuf.ListValue" => struct_list(bytes, value),
        _ => restore_children(descriptor, bytes, value),
    }
}

fn restore_children(
    descriptor: &MessageDescriptor,
    bytes: &[u8],
    value: &mut Value,
) -> Result<(), String> {
    let mut fields = Nested(bytes);
    let mut positions = HashMap::new();
    while let Some(field) = fields.next_message()? {
        let Some(info) = descriptor.get_field(field.tag) else {
            continue;
        };
        let Kind::Message(nested) = info.kind() else {
            continue;
        };
        let Some(current) = value.get_mut(info.json_name()) else {
            continue;
        };
        if info.is_list() {
            let index = positions.entry(field.tag).or_insert(0);
            if let Some(element) = current.get_mut(*index) {
                restore(&nested, field.bytes, element)?;
            }
            *index += 1;
        } else {
            restore(&nested, field.bytes, current)?;
        }
    }

    Ok(())
}
