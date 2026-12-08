use super::{
    Args, CONTENT_BYTES, Context, OVERVIEW_BYTES, ToolError, ToolResult, content, data, error,
    invalid, page, revision, rows, selected_fields,
};
use crate::application::read_tools::{decimal, lexical_id, text};
use base64::{
    Engine,
    engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD},
};
use serde_json::json;

pub(super) fn history(args: &Args, ctx: &mut Context) -> ToolResult {
    let board_key = URL_SAFE_NO_PAD.encode(args.board());
    let resume = history_position(args, &board_key)?;
    let before = resume.as_ref().map(|position| position.before);
    let page = data::versions(ctx, args.board(), before, args.limit())?;
    let current = text(&page, "currentRevision");
    if resume.is_some_and(|position| position.current != current) {
        return Err(error(
            "CURSOR_STALE",
            "白板修订已变化，请重新读取历史第一页。",
        ));
    }
    let versions: Vec<_> = rows(&page, "versions")
        .iter()
        .map(data::version_json)
        .collect();
    let mut data = json!({"boardId": args.board(), "revision": current, "history": versions});
    if let Some(next) = page["nextBeforeRevision"].as_str() {
        data["nextCursor"] = json!(format!("{current}.{next}.{board_key}.{}", args.limit()));
    }

    page::require_budget(data, OVERVIEW_BYTES)
}

struct HistoryPosition<'a> {
    current: &'a str,
    before: &'a str,
}

fn history_position<'a>(
    args: &'a Args,
    board: &str,
) -> Result<Option<HistoryPosition<'a>>, ToolError> {
    let Some(cursor) = args.cursor() else {
        return Ok(None);
    };
    let fields: Vec<_> = cursor.split('.').collect();
    if let [earlier, before, key, limit] = fields.as_slice() {
        let valid_versions = decimal(earlier).is_some() && decimal(before).is_some();
        let valid_limit = limit.len() <= 2 && limit.parse::<usize>().ok() == Some(args.limit());
        if valid_versions && valid_limit && *key == board {
            return Ok(Some(HistoryPosition {
                current: earlier,
                before,
            }));
        }
    }

    Err(error(
        "INVALID_CURSOR",
        "历史游标属于不同的白板或分页范围。",
    ))
}

fn diff_revisions(
    args: &Args,
    ctx: &mut Context,
) -> Result<(Option<String>, Option<String>), ToolError> {
    if args.value("adjacent") == true {
        let after = revision(args.value("versionId"))?
            .filter(|_| {
                args.value("fromVersionId").is_null() && args.value("toVersionId").is_null()
            })
            .ok_or_else(|| invalid("相邻差异需要唯一的 versionId。"))?;
        let earlier = data::versions(ctx, args.board(), Some(&after), 1)?;
        let before = rows(&earlier, "versions")
            .first()
            .and_then(|version| version["revision"].as_str());
        return Ok((before.map(str::to_owned), Some(after)));
    }
    let before = revision(args.value("fromVersionId"))?
        .filter(|_| args.value("versionId").is_null())
        .ok_or_else(|| invalid("版本差异需要 fromVersionId，可用 toVersionId 指定终点。"))?;

    Ok((Some(before), revision(args.value("toVersionId"))?))
}

pub(super) fn diff(args: &Args, ctx: &mut Context) -> ToolResult {
    let (before, after) = diff_revisions(args, ctx)?;
    let left = before
        .as_deref()
        .map(|revision| data::snapshot(ctx, args.board(), Some(revision), true))
        .transpose()?;
    let right = data::snapshot(ctx, args.board(), after.as_deref(), true)?;
    let ids = args.distinct_ids();
    let earlier = content::units(ctx, left.as_ref(), &ids)?;
    let current = content::units(ctx, Some(&right), &ids)?;
    let changes: Vec<_> =
        earlier
            .iter()
            .zip(current)
            .filter_map(|(previous, current)| {
                (previous["after"] != current["after"]).then(|| json!({
            "id": previous["id"], "before": previous["after"], "after": current["after"],
        }))
            })
            .collect();
    let from = left.as_ref().map(|scene| scene.revision.as_str());
    let base = json!({"boardId": args.board(), "fromRevision": from, "toRevision": right.revision});
    let key = format!("{}:{}", from.unwrap_or("null"), right.revision);
    page::row_page(
        &changes,
        "units",
        &selected_fields(&base, &["boardId", "fromRevision", "toRevision"]),
        &args.page(&key, CONTENT_BYTES)?,
    )
}

pub(super) fn assets(args: &Args, ctx: &mut Context) -> ToolResult {
    let prefix = format!("{}.", URL_SAFE_NO_PAD.encode(args.board()));
    let mut request = json!({"boardId": args.board(), "limit": args.limit()});
    if let Some(cursor) = args.cursor() {
        let cursor = cursor
            .strip_prefix(&prefix)
            .ok_or_else(|| error("INVALID_CURSOR", "素材游标属于不同的白板。"))?;
        request["cursor"] = json!(cursor);
    }
    let response = ctx.rpc_bounded("BoardArchiveService/ListBoardAssets", request, 128 * 1024)?;
    let assets: Vec<_> = rows(&response, "assets")
        .iter()
        .map(|asset| selected_fields(asset, &["assetId", "src", "mediaType", "byteLength"]))
        .collect();
    let mut data = json!({"boardId": args.board(), "assets": assets});
    if let Some(next) = response["nextCursor"].as_str() {
        data["nextCursor"] = json!(if next.is_empty() {
            next.to_owned()
        } else {
            format!("{prefix}{next}")
        });
    }

    page::require_budget(data, OVERVIEW_BYTES)
}

pub(super) fn resource(args: &Args, ctx: &mut Context) -> ToolResult {
    let board = args.board();
    let asset = args
        .opt("assetId")
        .filter(|asset| lexical_id(asset) && lexical_id(board))
        .ok_or_else(|| invalid("资源需要有效的白板 ID 和素材 ID。"))?;
    let snapshot = data::snapshot(ctx, board, None, true)?;
    let page = args.page(&snapshot.revision, CONTENT_BYTES)?;
    let src = format!("/studio-archive-assets/{board}/{asset}");
    let (bytes, mime) = ctx.get(&src, 20 * 1024 * 1024)?;
    let metadata = json!({
        "boardId": board, "assetId": asset, "src": src, "revision": snapshot.revision,
        "mediaType": mime.as_deref().unwrap_or("application/octet-stream"),
        "byteLength": bytes.len(),
    });
    let selected = selected_fields(
        &metadata,
        &[
            "boardId",
            "assetId",
            "src",
            "revision",
            "mediaType",
            "byteLength",
        ],
    );
    page::source_page(&STANDARD.encode(bytes), "base64", &selected, &page)
}
