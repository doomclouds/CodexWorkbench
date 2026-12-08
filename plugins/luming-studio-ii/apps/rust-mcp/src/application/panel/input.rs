use crate::ports::{Camera, PanelView};
use serde_json::{Map, Value};

use super::{CHUNK_BYTES, MAX_REPLY, MAX_UPLOAD, PanelResult, invalid};

const IDENTIFIER_BYTES: usize = 128;
const MAX_SEQUENCE: u64 = 9_007_199_254_740_991;
type Object = Map<String, Value>;

pub(super) struct Open<'a> {
    pub(super) board_id: Option<&'a str>,
    pub(super) project_id: Option<&'a str>,
}

pub(super) struct Request<'a> {
    pub(super) service: &'a str,
    pub(super) method: &'a str,
    pub(super) body: Option<&'a str>,
    pub(super) upload_id: Option<&'a str>,
    pub(super) command_id: Option<&'a str>,
}

pub(super) struct Upload<'a> {
    pub(super) transfer_id: Option<&'a str>,
    pub(super) offset: u64,
    pub(super) size: u64,
    pub(super) data: &'a str,
}

pub(super) enum Action<'a> {
    Request(Request<'a>),
    View {
        view_id: &'a str,
        sequence: u64,
        state: Option<PanelView>,
    },
    Asset {
        board_id: &'a str,
        asset_id: &'a str,
    },
    Upload(Upload<'a>),
    Download {
        transfer_id: &'a str,
        offset: u64,
    },
    Release(&'a str),
    Close,
}

pub(super) enum Input<'a> {
    Connect(Option<&'a str>),
    Session(&'a str, Action<'a>),
}

fn object(args: &Value) -> PanelResult<&Object> {
    args.as_object()
        .ok_or_else(|| invalid("面板参数必须为对象。"))
}

fn check_keys(args: &Object, allowed: &[&str], common: &[&str]) -> PanelResult<()> {
    if args
        .keys()
        .any(|key| !allowed.contains(&key.as_str()) && !common.contains(&key.as_str()))
    {
        return Err(invalid("面板参数包含未知字段。"));
    }
    Ok(())
}

fn optional_string<'a>(
    args: &'a Object,
    key: &str,
    valid: impl Fn(&str) -> bool,
) -> PanelResult<Option<&'a str>> {
    args.get(key)
        .map(|value| {
            value
                .as_str()
                .filter(|text| valid(text))
                .ok_or_else(|| invalid(format!("面板参数 {key} 无效。")))
        })
        .transpose()
}

fn string<'a>(args: &'a Object, key: &str, valid: impl Fn(&str) -> bool) -> PanelResult<&'a str> {
    optional_string(args, key, valid)?.ok_or_else(|| invalid(format!("缺少面板参数 {key}。")))
}

fn number(args: &Object, key: &str, minimum: u64, maximum: u64) -> PanelResult<u64> {
    args.get(key)
        .and_then(Value::as_f64)
        .filter(|n| n.fract() == 0.0 && ((*n as u64) as f64) == *n)
        .map(|n| n as u64)
        .filter(|n| (minimum..=maximum).contains(n))
        .ok_or_else(|| invalid(format!("面板参数 {key} 无效。")))
}

fn identifier(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= IDENTIFIER_BYTES
        && value
            .bytes()
            .all(|ch| ch.is_ascii_alphanumeric() || ch == b'_' || ch == b'-')
}

fn uuid(value: &str) -> bool {
    uuid::Uuid::parse_str(value).is_ok_and(|id| id.to_string().eq_ignore_ascii_case(value))
}

fn base64(value: &str) -> bool {
    value.len() <= CHUNK_BYTES.div_ceil(3) * 4
}

fn camera(value: &Camera) -> bool {
    (-1_000_000_000.0..=1_000_000_000.0).contains(&value.x)
        && (-1_000_000_000.0..=1_000_000_000.0).contains(&value.y)
        && (0.05..=8.0).contains(&value.zoom)
}

fn view(value: &Value) -> PanelResult<PanelView> {
    let state = object(value)?;
    optional_string(state, "focusedObjectId", identifier)?;
    if state.get("returnViewport").is_some_and(Value::is_null) {
        return Err(invalid("面板参数 returnViewport 无效。"));
    }
    let view: PanelView = serde_json::from_value(value.clone())
        .map_err(|error| invalid(format!("面板视图状态无效。{error}")))?;
    validate_view(&view)?;
    Ok(view)
}

fn validate_view(view: &PanelView) -> PanelResult<()> {
    let selected_valid =
        view.selected_ids.len() <= 40 && view.selected_ids.iter().all(|value| identifier(value));
    let viewport_valid = camera(&view.viewport) && view.return_viewport.as_ref().is_none_or(camera);
    if identifier(&view.board_id) && selected_valid && viewport_valid {
        Ok(())
    } else {
        Err(invalid("面板视图状态超出限制。"))
    }
}

pub(super) fn open(args: &Value) -> PanelResult<Open<'_>> {
    let args = object(args)?;
    check_keys(args, &["boardId", "projectId"], &[])?;
    Ok(Open {
        board_id: optional_string(args, "boardId", identifier)?,
        project_id: optional_string(args, "projectId", identifier)?,
    })
}

pub(super) fn bridge(args: &Value) -> PanelResult<Input<'_>> {
    let args = object(args)?;
    number(args, "version", 1, 1)?;
    let action = args.get("action").and_then(Value::as_str).filter(|action| matches!(
        *action,
        "connect" | "view" | "request" | "asset" | "upload" | "download" | "release" | "close"
    )).ok_or_else(|| invalid("Invalid discriminator value. Expected 'connect' | 'view' | 'request' | 'asset' | 'upload' | 'download' | 'release' | 'close' at action"))?;
    if action == "connect" {
        check_keys(args, &["boardId"], &["action", "version"])?;
        return Ok(Input::Connect(optional_string(
            args, "boardId", identifier,
        )?));
    }

    Ok(Input::Session(
        string(args, "sessionId", uuid)?,
        session(args, action)?,
    ))
}

fn session<'a>(args: &'a Object, action: &str) -> PanelResult<Action<'a>> {
    let common = ["action", "version", "sessionId"];
    match action {
        "request" => {
            check_keys(
                args,
                &["service", "method", "body", "uploadId", "commandId"],
                &common,
            )?;
            request(args).map(Action::Request)
        }
        "view" => {
            check_keys(args, &["viewId", "sequence", "state"], &common)?;
            Ok(Action::View {
                view_id: string(args, "viewId", identifier)?,
                sequence: number(args, "sequence", 1, MAX_SEQUENCE)?,
                state: args.get("state").map(view).transpose()?,
            })
        }
        "asset" => {
            check_keys(args, &["boardId", "assetId"], &common)?;
            Ok(Action::Asset {
                board_id: string(args, "boardId", identifier)?,
                asset_id: string(args, "assetId", identifier)?,
            })
        }
        "upload" => {
            check_keys(args, &["transferId", "offset", "size", "data"], &common)?;
            upload(args).map(Action::Upload)
        }
        "download" => {
            check_keys(args, &["transferId", "offset"], &common)?;
            Ok(Action::Download {
                transfer_id: string(args, "transferId", uuid)?,
                offset: number(args, "offset", 0, MAX_REPLY)?,
            })
        }
        "release" => {
            check_keys(args, &["transferId"], &common)?;
            string(args, "transferId", uuid).map(Action::Release)
        }
        "close" => {
            check_keys(args, &[], &common)?;
            Ok(Action::Close)
        }
        _ => Err(invalid("面板操作无效。")),
    }
}

fn request(args: &Object) -> PanelResult<Request<'_>> {
    Ok(Request {
        service: string(args, "service", |value| value.encode_utf16().count() <= 80)?,
        method: string(args, "method", |value| value.encode_utf16().count() <= 50)?,
        body: optional_string(args, "body", base64)?,
        upload_id: optional_string(args, "uploadId", uuid)?,
        command_id: optional_string(args, "commandId", identifier)?,
    })
}

fn upload(args: &Object) -> PanelResult<Upload<'_>> {
    Ok(Upload {
        transfer_id: optional_string(args, "transferId", uuid)?,
        offset: number(args, "offset", 0, MAX_UPLOAD)?,
        size: number(args, "size", 1, MAX_UPLOAD)?,
        data: string(args, "data", base64)?,
    })
}
