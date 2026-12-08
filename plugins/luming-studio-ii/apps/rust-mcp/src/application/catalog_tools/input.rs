use super::{ToolError, invalid, select};
use serde_json::{Map, Value};

const MAX_SAFE_INTEGER: u64 = 9_007_199_254_740_991;
const UINT32_MAX: u64 = u32::MAX as u64;

pub(super) struct Input<'a> {
    values: &'a Map<String, Value>,
    message: &'static str,
}

impl<'a> Input<'a> {
    pub(super) fn new(args: &'a Value, message: &'static str) -> Result<Self, ToolError> {
        let values = args.as_object().ok_or_else(|| invalid(message))?;
        Ok(Self { values, message })
    }

    pub(super) fn fields(&self, required: &[&str], optional: &[&str]) -> Result<(), ToolError> {
        let missing = required.iter().any(|key| !self.values.contains_key(*key));
        let extra = self
            .values
            .keys()
            .any(|key| !required.contains(&key.as_str()) && !optional.contains(&key.as_str()));
        if missing || extra {
            return Err(self.invalid());
        }
        Ok(())
    }

    pub(super) fn invalid(&self) -> ToolError {
        invalid(self.message)
    }

    pub(super) fn value(&self, key: &str) -> Option<&'a Value> {
        self.values.get(key)
    }

    fn required<T>(&self, value: Option<T>) -> Result<T, ToolError> {
        value.ok_or_else(|| self.invalid())
    }

    fn optional<T>(
        &self,
        key: &str,
        parse: impl FnOnce(&'a Value) -> Option<T>,
    ) -> Result<Option<T>, ToolError> {
        self.value(key)
            .map(|value| self.required(parse(value)))
            .transpose()
    }

    pub(super) fn text(&self, key: &str) -> Result<&'a str, ToolError> {
        self.required(self.optional_text(key)?)
    }

    pub(super) fn optional_text(&self, key: &str) -> Result<Option<&'a str>, ToolError> {
        self.optional(key, Value::as_str)
    }

    pub(super) fn bounded_text(
        &self,
        key: &str,
        min: usize,
        max: usize,
    ) -> Result<&'a str, ToolError> {
        self.required(self.optional_bounded_text(key, min, max)?)
    }

    pub(super) fn optional_bounded_text(
        &self,
        key: &str,
        min: usize,
        max: usize,
    ) -> Result<Option<&'a str>, ToolError> {
        self.optional(key, |value| bounded_text(value.as_str()?, min, max))
    }

    pub(super) fn id(&self, key: &str) -> Result<&'a str, ToolError> {
        self.required(self.optional_id(key)?)
    }

    pub(super) fn optional_id(&self, key: &str) -> Result<Option<&'a str>, ToolError> {
        self.optional(key, |value| normalized_identifier(value.as_str()?))
    }

    pub(super) fn folder(&self, key: &str) -> Result<&'a str, ToolError> {
        self.required(self.optional_folder(key)?)
    }

    pub(super) fn optional_folder(&self, key: &str) -> Result<Option<&'a str>, ToolError> {
        self.optional(key, |value| {
            let text = bounded_text(value.as_str()?, 1, 128)?;
            text.bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-'))
                .then_some(text)
        })
    }

    pub(super) fn title(&self, key: &str) -> Result<&'a str, ToolError> {
        self.required(self.optional(key, |value| bounded_text(trim_js(value.as_str()?), 1, 200))?)
    }

    pub(super) fn optional_purpose_name(&self, key: &str) -> Result<Option<&'a str>, ToolError> {
        self.optional(key, |value| normalized_identifier(value.as_str()?))
    }

    pub(super) fn optional_purpose_names(
        &self,
        key: &str,
    ) -> Result<Option<Vec<String>>, ToolError> {
        self.optional_ids(key, 0)
    }

    pub(super) fn optional_ids(
        &self,
        key: &str,
        min: usize,
    ) -> Result<Option<Vec<String>>, ToolError> {
        self.optional(key, |value| {
            let items = value.as_array()?;
            if items.len() < min {
                return None;
            }
            items
                .iter()
                .map(|item| normalized_identifier(item.as_str()?).map(str::to_owned))
                .collect()
        })
    }

    pub(super) fn flag(&self, key: &str) -> Result<bool, ToolError> {
        self.required(self.optional_flag(key)?)
    }

    pub(super) fn optional_flag(&self, key: &str) -> Result<Option<bool>, ToolError> {
        self.optional(key, Value::as_bool)
    }

    pub(super) fn optional_integer(
        &self,
        key: &str,
        minimum: u64,
        maximum: u64,
    ) -> Result<Option<u64>, ToolError> {
        self.optional(key, |value| integer(value, minimum, maximum))
    }

    pub(super) fn page_size(&self) -> Result<u64, ToolError> {
        Ok(self.optional_integer("pageSize", 1, 20)?.unwrap_or(10))
    }

    pub(super) fn offset(&self) -> Result<Option<u64>, ToolError> {
        self.optional_integer("offset", 0, UINT32_MAX)
    }

    pub(super) fn cursor(&self) -> Result<Option<&'a str>, ToolError> {
        self.optional_bounded_text("cursor", 1, 4096)
    }

    pub(super) fn version(&self, key: &str) -> Result<String, ToolError> {
        self.required(self.optional_version(key)?)
    }

    pub(super) fn optional_version(&self, key: &str) -> Result<Option<String>, ToolError> {
        let Some(value) = self.value(key) else {
            return Ok(None);
        };
        if let Some(number) = integer(value, 0, MAX_SAFE_INTEGER) {
            return Ok(Some(number.to_string()));
        }
        let text = self.required(value.as_str().filter(|text| decimal(text)))?;
        text.parse::<u64>()
            .map_err(|_| invalid("版本超出服务支持的整数范围。"))?;
        Ok(Some(text.to_owned()))
    }

    pub(super) fn optional_host_ref(&self, key: &str) -> Result<Option<Value>, ToolError> {
        let Some(value) = self.value(key) else {
            return Ok(None);
        };
        let host = Self::new(value, self.message)?;
        host.fields(&["hostId", "projectId", "label"], &["path"])?;
        for key in ["hostId", "projectId", "label"] {
            let identity = host.bounded_text(key, 1, 256)?;
            if identity.chars().any(char::is_control) || trim_js(identity).is_empty() {
                return Err(self.invalid());
            }
        }
        let path = host.optional_bounded_text("path", 0, 4096)?;
        if path.is_some_and(|path| path.chars().any(char::is_control)) {
            return Err(self.invalid());
        }
        Ok(Some(select(
            value,
            &["hostId", "projectId", "label", "path"],
        )))
    }
}

fn decimal(text: &str) -> bool {
    let proper_length = (1..=20).contains(&text.len());
    let canonical_zero = text == "0" || !text.starts_with('0');
    proper_length && canonical_zero && text.bytes().all(|byte| byte.is_ascii_digit())
}

pub(super) fn integer(value: &Value, min: u64, max: u64) -> Option<u64> {
    let number = value.as_f64()?;
    let within = (min as f64..=max as f64).contains(&number);
    (within && number.fract() == 0.0).then_some(number as u64)
}

pub(super) fn trim_js(text: &str) -> &str {
    text.trim_matches(|c| matches!(c, '\u{9}'..='\u{D}' | ' ' | '\u{A0}' | '\u{1680}' | '\u{2000}'..='\u{200A}' | '\u{2028}' | '\u{2029}' | '\u{202F}' | '\u{205F}' | '\u{3000}' | '\u{FEFF}'))
}

fn bounded_text(text: &str, min: usize, max: usize) -> Option<&str> {
    (min..=max)
        .contains(&text.encode_utf16().count())
        .then_some(text)
}

fn normalized_identifier(text: &str) -> Option<&str> {
    bounded_text(trim_js(text), 1, 200).filter(|text| !text.chars().any(char::is_control))
}

pub(super) fn normalize_for_schema(name: &str, args: &Value) -> Option<Value> {
    let (strings, arrays) = trim_fields(name);
    let mut updates: Vec<_> = strings
        .iter()
        .filter_map(|key| {
            args.get(*key)
                .and_then(trimmed_value)
                .map(|value| (*key, value))
        })
        .collect();
    updates.extend(arrays.iter().filter_map(|key| {
        args.get(*key)
            .and_then(trimmed_entries)
            .map(|value| (*key, value))
    }));
    if name == "artifact_list"
        && let Some(ids) = args["tagFilter"].get("ids").and_then(trimmed_entries)
    {
        let mut filter = args["tagFilter"].clone();
        filter["ids"] = ids;
        updates.push(("tagFilter", filter));
    }
    if updates.is_empty() {
        return None;
    }
    let mut value = args.clone();
    for (key, update) in updates {
        value[key] = update;
    }
    Some(value)
}

type Fields = &'static [&'static str];

fn trim_fields(name: &str) -> (Fields, Fields) {
    match name {
        "artifact_list" => (&["projectId"], &["purposeIds"]),
        "artifact_tag_list" => (&["projectId", "workId"], &[]),
        "project_catalog" | "folder_list" => (&["projectId"], &[]),
        "purpose_manage" => (
            &["projectId", "purposeId", "commandId", "name", "workId"],
            &[],
        ),
        "tag_manage" => (&["projectId", "tagId", "commandId", "name", "workId"], &[]),
        "folder_manage" => (&["projectId", "commandId", "name"], &[]),
        "html_page_read" => (&["pageId", "noteId"], &[]),
        "html_page_manage" => (
            &["pageId", "commandId", "title", "projectId"],
            &["purposeNames", "tagIds"],
        ),
        _ => (&[], &[]),
    }
}

fn trimmed_value(value: &Value) -> Option<Value> {
    let text = value.as_str()?;
    let normalized = trim_js(text);
    (normalized != text).then(|| Value::from(normalized))
}

fn trimmed_entries(value: &Value) -> Option<Value> {
    let items = value.as_array()?;
    if !items
        .iter()
        .filter_map(Value::as_str)
        .any(|item| trim_js(item) != item)
    {
        return None;
    }
    let normalized = items
        .iter()
        .map(|item| trimmed_value(item).unwrap_or_else(|| item.clone()));
    Some(Value::Array(normalized.collect()))
}
