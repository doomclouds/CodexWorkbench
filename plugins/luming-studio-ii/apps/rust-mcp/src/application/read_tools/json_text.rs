use super::{ToolError, error};
use serde::Serialize;
use serde_json::{Serializer, Value, ser::Formatter};
use std::io::{self, Write};

struct JavascriptNumbers;

impl Formatter for JavascriptNumbers {
    fn write_f64<W: ?Sized + Write>(&mut self, writer: &mut W, value: f64) -> io::Result<()> {
        writer.write_all(number(value).as_bytes())
    }
}

pub(super) fn number(value: f64) -> String {
    if value == 0.0 {
        return "0".to_owned();
    }
    let magnitude = value.abs();
    if (1e-6..1e21).contains(&magnitude) {
        return value.to_string();
    }
    let rendered = format!("{value:e}");
    if magnitude >= 1e21
        && let Some((coefficient, exponent)) = rendered.split_once('e')
    {
        return format!("{coefficient}e+{exponent}");
    }

    rendered
}

pub(super) fn stringify(value: &Value) -> Result<String, ToolError> {
    let mut bytes = Vec::new();
    let mut writer = Serializer::with_formatter(&mut bytes, JavascriptNumbers);
    value
        .serialize(&mut writer)
        .map_err(|cause| error("UNAVAILABLE", cause.to_string()))?;
    String::from_utf8(bytes).map_err(|cause| error("UNAVAILABLE", cause.to_string()))
}
