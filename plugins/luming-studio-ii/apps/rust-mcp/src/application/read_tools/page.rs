use super::{Object, ToolError, ToolResult, error};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use serde_json::{Value, json};

pub(super) const MAX_SAFE_INTEGER: u64 = 9_007_199_254_740_991;
const MAX_SOURCE: usize = 16_384;

pub(super) struct Page {
    pub(super) offset: usize,
    pub(super) inner: usize,
    pub(super) bytes: usize,
    pub(super) limit: usize,
    scope: String,
    revision: String,
}

pub(super) fn encoded(value: &Value) -> String {
    URL_SAFE_NO_PAD.encode(value.to_string())
}

pub(super) fn decoded(cursor: &str) -> Option<Value> {
    let bytes = URL_SAFE_NO_PAD.decode(cursor).ok()?;
    serde_json::from_slice(&bytes).ok()
}

fn offset(value: &Value) -> Option<usize> {
    let value = value.as_u64().filter(|value| *value <= MAX_SAFE_INTEGER)?;
    usize::try_from(value).ok()
}

fn position(value: &Value) -> Option<(&str, &str, usize, usize)> {
    let [scope, revision, index, inner] = value.as_array()?.as_slice() else {
        return None;
    };
    Some((
        scope.as_str()?,
        revision.as_str()?,
        offset(index)?,
        offset(inner)?,
    ))
}

impl Page {
    pub(super) fn read(fields: &Object, revision: &str, bytes: usize) -> Result<Self, ToolError> {
        let mut fields: Vec<_> = fields.iter().filter(|(key, _)| *key != "cursor").collect();
        fields.sort_unstable_by_key(|(key, _)| *key);
        let scope = super::json_text::stringify(&json!(fields))?;
        let limit = fields
            .iter()
            .find(|(key, _)| key.as_str() == "limit")
            .and_then(|(_, value)| offset(value))
            .unwrap_or(10);
        Ok(Self {
            offset: 0,
            inner: 0,
            bytes,
            limit,
            scope,
            revision: revision.to_owned(),
        })
    }

    pub(super) fn resume(mut self, cursor: Option<&str>) -> Result<Self, ToolError> {
        let Some(cursor) = cursor else {
            return Ok(self);
        };
        let previous = decoded(cursor);
        let (scope, revision, offset, inner) = previous
            .as_ref()
            .and_then(position)
            .ok_or_else(|| error("INVALID_CURSOR", "读取游标无效。"))?;
        if scope != self.scope {
            return Err(error(
                "INVALID_CURSOR",
                "读取游标属于不同的目标或查询范围。",
            ));
        }
        if revision != self.revision {
            return Err(error("CURSOR_STALE", "作品修订已变化，请重新读取第一页。"));
        }
        self.offset = offset;
        self.inner = inner;
        Ok(self)
    }

    pub(super) fn next(&self, offset: usize, inner: usize) -> String {
        encoded(&json!([self.scope, self.revision, offset, inner]))
    }
}

pub(super) fn require_budget(value: Value, bytes: usize) -> ToolResult {
    if value.to_string().len() > bytes {
        return Err(error(
            "TOO_LARGE",
            "读取超过单页大小，请缩小目标范围或通过 source 分页读取原始内容。",
        ));
    }

    Ok(value)
}

pub(super) fn row_page(rows: &[Value], key: &str, base: &Object, page: &Page) -> ToolResult {
    let offset = page.offset;
    if offset > rows.len() {
        return Err(error("INVALID_CURSOR", "读取游标超过当前结果范围。"));
    }

    let min = if offset < rows.len() {
        offset + 1
    } else {
        offset
    };
    let max = rows.len().min(offset.saturating_add(page.limit));
    for end in (min..=max).rev() {
        let mut data = base.clone();
        data.insert(key.to_owned(), json!(&rows[offset..end]));
        data.insert("totalCount".to_owned(), json!(rows.len()));
        if end < rows.len() {
            data.insert("nextCursor".to_owned(), json!(page.next(end, 0)));
        }
        let value = Value::Object(data);
        if value.to_string().len() <= page.bytes {
            return Ok(value);
        }
    }

    Err(error(
        "TOO_LARGE",
        "单项内容超过返回限制，请通过 source 按原文分页读取。",
    ))
}

fn source_start(input: &str, offset: usize) -> Option<usize> {
    let mut units = 0;
    for (byte, scalar) in input.char_indices() {
        if units == offset {
            return Some(byte);
        }
        units += scalar.len_utf16();
    }

    (units == offset).then_some(input.len())
}

fn source_endpoints(input: &str, base64: bool) -> Vec<(usize, usize)> {
    let mut endpoints = Vec::with_capacity(MAX_SOURCE + 1);
    endpoints.push((0, 0));
    let mut units = 0;
    for (byte, scalar) in input.char_indices() {
        units += scalar.len_utf16();
        if units > MAX_SOURCE {
            break;
        }
        let end = byte + scalar.len_utf8();
        if !base64 || units.is_multiple_of(4) || end == input.len() {
            endpoints.push((end, units));
        }
    }

    endpoints
}

pub(super) fn source_page(input: &str, key: &str, metadata: &Object, page: &Page) -> ToolResult {
    let offset = page.offset;
    let base64 = key == "base64";
    let start = source_start(input, offset)
        .filter(|_| !base64 || offset.is_multiple_of(4))
        .ok_or_else(|| error("INVALID_CURSOR", "源码游标位置无效。"))?;
    let tail = &input[start..];
    let endpoints = source_endpoints(tail, base64);
    let total = input.encode_utf16().count();
    let response = |end: usize, units: usize| {
        let mut data = metadata.clone();
        data.insert(key.to_owned(), json!(&tail[..end]));
        data.insert("offset".to_owned(), json!(offset));
        data.insert("length".to_owned(), json!(total));
        if offset + units < total {
            data.insert("nextCursor".to_owned(), json!(page.next(offset + units, 0)));
        }
        Value::Object(data)
    };
    let fits = endpoints
        .partition_point(|(end, units)| response(*end, *units).to_string().len() <= page.bytes);
    let best = endpoints
        .get(fits.saturating_sub(1))
        .copied()
        .unwrap_or_default();
    if best.0 == 0 && !tail.is_empty() {
        return Err(error("TOO_LARGE", "单页返回预算不足。"));
    }

    require_budget(response(best.0, best.1), page.bytes)
}
