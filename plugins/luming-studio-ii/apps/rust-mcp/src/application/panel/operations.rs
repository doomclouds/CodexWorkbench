use super::{MAX_UPLOAD, invalid};

const NORMAL_BYTES: u64 = 1024 * 1024;
const MEDIA_BYTES: u64 = 20 * 1024 * 1024 + 32 * 1024;
const ACTIVITY_BYTES: u64 = 32 * 1024;

type ServiceName = &'static str;
type Methods = (ServiceName, &'static [ServiceName]);

pub(super) struct Operation {
    pub(super) path: String,
    pub(super) board_scoped: bool,
    pub(super) archive: bool,
    pub(super) max_bytes: u64,
}

pub(super) fn operation(service: &str, method: &str) -> super::PanelResult<Operation> {
    let path = format!("/{service}/{method}");
    if service == "luming.studio.v1.BoardArchiveService" && method == "ImportBoardArchive" {
        return Ok(Operation {
            path,
            board_scoped: false,
            archive: true,
            max_bytes: MAX_UPLOAD,
        });
    }

    for (methods, board_scoped, max_bytes) in [
        (BOARD, true, NORMAL_BYTES),
        (WORKBENCH, false, NORMAL_BYTES),
        (MEDIA, true, MEDIA_BYTES),
        (ACTIVITY, true, ACTIVITY_BYTES),
    ] {
        if contains(methods, service, method) {
            return Ok(Operation {
                path,
                board_scoped,
                archive: false,
                max_bytes,
            });
        }
    }

    Err(invalid("该业务操作未开放给 Studio 面板。"))
}

fn contains(methods: &[Methods], service: &str, method: &str) -> bool {
    methods
        .iter()
        .any(|(name, methods)| *name == service && methods.contains(&method))
}

const BOARD: &[Methods] = &[
    (
        "luming.studio.v1.WhiteboardService",
        &[
            "GetBoardScene",
            "GetObjectPayloads",
            "GetSvgPreviews",
            "MoveObjects",
            "GetCommandReceipt",
            "ExportBoard",
        ],
    ),
    (
        "luming.studio.v1.BoardEditService",
        &[
            "EditBoardGeometry",
            "EditObjectContent",
            "ReverseBoardEdit",
            "GetBoardEditReceipt",
        ],
    ),
    (
        "luming.studio.v1.BoardHistoryService",
        &[
            "ListBoardVersions",
            "GetBoardVersionScene",
            "GetBoardVersionPayloads",
            "RestoreBoardVersion",
            "ExportBoardVersion",
        ],
    ),
    (
        "luming.studio.v1.FeedbackService",
        &[
            "ListThreads",
            "GetThread",
            "ApplyFeedback",
            "GetFeedbackReceipt",
        ],
    ),
    (
        "luming.studio.v1.BoardSharingService",
        &[
            "GetBoardSharing",
            "UpdateBoardSharing",
            "GetBoardSharingReceipt",
        ],
    ),
    (
        "luming.studio.v1.BoardSuggestionService",
        &[
            "CreateBoardReviewSource",
            "ListBoardSuggestions",
            "PreviewBoardSuggestion",
            "AcceptBoardSuggestion",
            "RejectBoardSuggestion",
        ],
    ),
    (
        "luming.studio.v1.BoardRoomService",
        &[
            "GetBoardRoom",
            "WaitBoardRoomEvents",
            "UpdateBoardPresence",
            "LeaveBoardPresence",
            "ChangeBoardTimer",
            "GetBoardTimerReceipt",
        ],
    ),
    (
        "luming.studio.v1.BoardCatalogService",
        &["MoveBoardToFolder"],
    ),
];

const MEDIA: &[Methods] = &[(
    "luming.studio.v1.BoardEditService",
    &[
        "AttachBoardImage",
        "AttachBoardVideo",
        "UploadBoardDocumentImage",
    ],
)];

const ACTIVITY: &[Methods] = &[(
    "luming.studio.v1.BoardRoomService",
    &["ChangeAgentActivity"],
)];

const WORKBENCH: &[Methods] = &[
    (
        "luming.studio.v1.BoardCatalogService",
        &[
            "ListBoards",
            "ListWorks",
            "ListFolder",
            "ListProjects",
            "ResolveProject",
            "ManagePurpose",
            "PreviewFolderDelete",
            "DeleteFolder",
            "RestoreFolder",
            "PreviewFolderPurge",
            "PurgeFolder",
            "ListDeletedFolders",
            "CreateFolder",
            "RenameFolder",
            "WaitForBoardCatalogChange",
            "ListTrashedBoards",
            "GetBoardThumbnail",
            "CreateBoard",
            "DuplicateBoard",
            "ManageBoard",
            "PurgeBoards",
            "GetCatalogCommandReceipt",
            "GetWorkbenchPreferences",
            "UpdateWorkbenchPreferences",
        ],
    ),
    (
        "luming.studio.v1.HtmlPageService",
        &[
            "CreateHtmlPageNote",
            "GetHtmlPageNote",
            "ResolveHtmlPageNote",
            "DeleteHtmlPageNote",
            "ListHtmlPageNotes",
            "GetHtmlPageThumbnail",
            "CreateHtmlPage",
            "GetHtmlPage",
            "SaveHtmlPage",
            "ManageHtmlPage",
            "ListHtmlPageRevisions",
        ],
    ),
    (
        "luming.studio.v1.BoardArchiveService",
        &["GetArchiveImportReceipt"],
    ),
];
