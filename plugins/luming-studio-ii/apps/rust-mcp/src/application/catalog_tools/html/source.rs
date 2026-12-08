use super::{ToolError, ToolResult};
use base64::{Engine, alphabet, engine::general_purpose};
use serde_json::{Value, json};

const PAGE_BUDGET: usize = 32 * 1024;
const MAX_SOURCE_UNITS: usize = 16_384;
const MAX_SAFE_INTEGER: u64 = 9_007_199_254_740_991;
const MALFORMED_CURSOR: &str = "读取游标无效。";
const WRONG_SCOPE: &str = "读取游标属于不同的目标或查询范围。";
const STALE_CURSOR: &str = "作品修订已变化，请重新读取第一页。";
const INVALID_POSITION: &str = "源码游标位置无效。";
const NO_ROOM: &str = "单页返回预算不足。";
const OVER_BUDGET: &str = "读取超过单页大小，请缩小目标范围或通过 source 分页读取原始内容。";

const CURSOR_ENGINE: general_purpose::GeneralPurpose = general_purpose::GeneralPurpose::new(
    &alphabet::URL_SAFE,
    general_purpose::NO_PAD.with_decode_allow_trailing_bits(true),
);

pub(super) fn page(
    source: &str,
    metadata: Value,
    scope: &str,
    revision: &str,
    cursor: Option<&str>,
) -> ToolResult {
    let offset = cursor_offset(scope, revision, cursor)?;
    let Boundary::Exact(start) = boundary(source, offset) else {
        return Err(ToolError::new("INVALID_CURSOR", INVALID_POSITION));
    };
    let page = SourcePage {
        remainder: &source[start..],
        metadata,
        scope,
        revision,
        offset,
        length: source.encode_utf16().count(),
    };
    page.build()
}

struct SourcePage<'a> {
    remainder: &'a str,
    metadata: Value,
    scope: &'a str,
    revision: &'a str,
    offset: usize,
    length: usize,
}

impl SourcePage<'_> {
    fn build(&self) -> ToolResult {
        let end = self.last_fitting_unit()?;
        let (end, bytes) = match boundary(self.remainder, end) {
            Boundary::Exact(bytes) => (end, bytes),
            Boundary::Split(bytes) => (end.saturating_sub(1), bytes),
            Boundary::Missing => return Err(ToolError::new("INVALID_CURSOR", INVALID_POSITION)),
        };
        if end == 0 && self.offset < self.length {
            return Err(ToolError::new("TOO_LARGE", NO_ROOM));
        }

        let data = self.response(end, &self.remainder[..bytes])?;
        if json_size(&data)? > PAGE_BUDGET {
            return Err(ToolError::new("TOO_LARGE", OVER_BUDGET));
        }
        Ok(data)
    }

    fn last_fitting_unit(&self) -> Result<usize, ToolError> {
        let mut low = 0;
        let mut high = MAX_SOURCE_UNITS.min(self.length - self.offset);
        let mut best = 0;
        while low <= high {
            let end = low + (high - low) / 2;
            if self.trial_size(end)? <= PAGE_BUDGET {
                best = end;
                low = end + 1;
            } else {
                if end == 0 {
                    break;
                }
                high = end - 1;
            }
        }
        Ok(best)
    }

    fn trial_size(&self, end: usize) -> Result<usize, ToolError> {
        let (bytes, escaped_surrogate) = match boundary(self.remainder, end) {
            Boundary::Exact(bytes) => (bytes, 0),
            Boundary::Split(bytes) => (bytes, 6),
            Boundary::Missing => return Err(ToolError::new("INVALID_CURSOR", INVALID_POSITION)),
        };
        let candidate = self.response(end, &self.remainder[..bytes])?;
        Ok(json_size(&candidate)? + escaped_surrogate)
    }

    fn response(&self, end: usize, html: &str) -> ToolResult {
        let mut data = self.metadata.clone();
        data["html"] = json!(html);
        data["offset"] = json!(self.offset);
        data["length"] = json!(self.length);
        if self.offset + end < self.length {
            let cursor = json!([self.scope, self.revision, self.offset + end, 0]);
            let bytes = serde_json::to_vec(&cursor)
                .map_err(|_| ToolError::new("UNAVAILABLE", super::SERVICE_UNAVAILABLE))?;
            data["nextCursor"] = json!(CURSOR_ENGINE.encode(bytes));
        }
        Ok(data)
    }
}

fn json_size(data: &Value) -> Result<usize, ToolError> {
    serde_json::to_vec(data)
        .map(|bytes| bytes.len())
        .map_err(|_| ToolError::new("UNAVAILABLE", super::SERVICE_UNAVAILABLE))
}

enum Boundary {
    Exact(usize),
    Split(usize),
    Missing,
}

fn boundary(source: &str, offset: usize) -> Boundary {
    let mut units = 0;
    for (byte, character) in source.char_indices() {
        if units == offset {
            return Boundary::Exact(byte);
        }
        units += character.len_utf16();
        if units > offset {
            return Boundary::Split(byte);
        }
    }
    if units == offset {
        return Boundary::Exact(source.len());
    }
    Boundary::Missing
}

fn cursor_offset(scope: &str, revision: &str, cursor: Option<&str>) -> Result<usize, ToolError> {
    let Some(cursor) = cursor else { return Ok(0) };
    let value = decode_cursor(cursor)?;
    let [previous_scope, previous_revision, offset, inner] = value
        .as_array()
        .map(Vec::as_slice)
        .and_then(|values| <&[Value; 4]>::try_from(values).ok())
        .ok_or_else(invalid_cursor)?;
    let previous_scope = previous_scope.as_str().ok_or_else(invalid_cursor)?;
    let previous_revision = previous_revision.as_str().ok_or_else(invalid_cursor)?;
    let offset = cursor_integer(offset).ok_or_else(invalid_cursor)?;
    cursor_integer(inner).ok_or_else(invalid_cursor)?;
    if scope != previous_scope {
        return Err(ToolError::new("INVALID_CURSOR", WRONG_SCOPE));
    }
    if revision != previous_revision {
        return Err(ToolError::new("CURSOR_STALE", STALE_CURSOR));
    }
    Ok(offset)
}

fn cursor_integer(value: &Value) -> Option<usize> {
    let value = value.as_f64()?;
    let valid_range = (0.0..=MAX_SAFE_INTEGER as f64).contains(&value);
    if !valid_range || value.fract() != 0.0 {
        return None;
    }
    usize::try_from(value as u64).ok()
}

fn invalid_cursor() -> ToolError {
    ToolError::new("INVALID_CURSOR", MALFORMED_CURSOR)
}

fn decode_cursor(cursor: &str) -> Result<Value, ToolError> {
    let mut encoded: Vec<u8> = cursor
        .bytes()
        .take_while(|byte| *byte != b'=')
        .filter_map(cursor_byte)
        .collect();
    if encoded.len() % 4 == 1 {
        encoded.truncate(encoded.len() - 1);
    }
    let decoded = CURSOR_ENGINE
        .decode(encoded)
        .map_err(|_| invalid_cursor())?;
    serde_json::from_str(&String::from_utf8_lossy(&decoded)).map_err(|_| invalid_cursor())
}

fn cursor_byte(byte: u8) -> Option<u8> {
    match byte {
        b'+' => Some(b'-'),
        b'/' => Some(b'_'),
        b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' => Some(byte),
        _ => None,
    }
}

#[cfg(test)]
mod tests;
