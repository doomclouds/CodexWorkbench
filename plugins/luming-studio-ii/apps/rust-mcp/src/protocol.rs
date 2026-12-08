use prost::Message;

mod descriptors;
mod source_order;

const DESCRIPTOR_ASSET: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/studio-descriptor.bin"));

#[cfg(test)]
mod descriptors_test;

#[cfg(test)]
mod source_order_test;

mod wire {
    include!(concat!(env!("OUT_DIR"), "/luming.studio.v1.rs"));
}

pub use wire::*;

pub(crate) fn round_trip_access(bytes: &[u8]) -> Result<Vec<u8>, prost::DecodeError> {
    BoardAccess::decode(bytes).map(|access| access.encode_to_vec())
}

use prost_reflect::{DynamicMessage, MethodDescriptor, SerializeOptions};
use serde_json::Value;

pub(crate) fn descriptor(route: &str) -> Result<MethodDescriptor, String> {
    let trimmed = route.trim_start_matches('/');
    let (service, method) = trimmed
        .split_once('/')
        .ok_or_else(|| format!("Invalid RPC route {route}"))?;
    let service = service.strip_prefix("luming.studio.v1.").unwrap_or(service);
    let full = format!("luming.studio.v1.{service}");
    descriptors::with(&full, |pool| pool.get_service_by_name(&full))?
        .and_then(|service| {
            service
                .methods()
                .find(|candidate| candidate.name() == method)
        })
        .ok_or_else(|| format!("Unknown Studio RPC {route}"))
}

pub(crate) fn encode(method: &MethodDescriptor, value: Value) -> Result<Vec<u8>, String> {
    DynamicMessage::deserialize(method.input(), value)
        .map(|message| message.encode_to_vec())
        .map_err(|error| error.to_string())
}

pub(crate) fn decode(name: &str, bytes: &[u8], sparse: bool) -> Result<Value, String> {
    let descriptor = descriptors::with(name, |pool| pool.get_message_by_name(name))?
        .ok_or_else(|| format!("Unknown Studio message {name}"))?;
    let message =
        DynamicMessage::decode(descriptor.clone(), bytes).map_err(|error| error.to_string())?;
    let mut value = message
        .serialize_with_options(
            serde_json::value::Serializer,
            &SerializeOptions::new().skip_default_fields(sparse),
        )
        .map_err(|error| error.to_string())?;
    if matches!(
        descriptor.name(),
        "GetObjectPayloadsResponse" | "GetBoardVersionPayloadsResponse"
    ) {
        source_order::restore(&descriptor, bytes, &mut value)?;
    }

    Ok(value)
}
