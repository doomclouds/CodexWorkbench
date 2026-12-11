import type { DescMethodUnary, Message } from '@bufbuild/protobuf';
import type { GenMessage } from '@bufbuild/protobuf/codegenv2';
import { BoardArchiveService } from '../dist/proto/luming/studio/v1/board_archive_service_pb.js';
import { BoardCatalogService } from '../dist/proto/luming/studio/v1/board_catalog_service_pb.js';
import { BoardRoomService } from '../dist/proto/luming/studio/v1/board_room_service_pb.js';
import { BoardSharingService } from '../dist/proto/luming/studio/v1/board_sharing_service_pb.js';
import { BoardSuggestionService } from '../dist/proto/luming/studio/v1/board_suggestion_service_pb.js';
import { DocumentService } from '../dist/proto/luming/studio/v1/document_service_pb.js';
import { HtmlPageService } from '../dist/proto/luming/studio/v1/html_page_service_pb.js';
import { WorkbookService } from '../dist/proto/luming/studio/v1/workbook_service_pb.js';
import { FeedbackService } from '../dist/proto/luming/studio/v1/feedback_service_pb.js';
import { BoardEditService } from '../dist/proto/luming/studio/v1/whiteboard_edits_pb.js';
import { BoardHistoryService } from '../dist/proto/luming/studio/v1/whiteboard_history_pb.js';
import { WhiteboardService } from '../dist/proto/luming/studio/v1/whiteboard_service_pb.js';

export type BoardPanelInput = GenMessage<Message & { boardId: string }>;

interface PanelOperation {
  readonly service: string;
  readonly method: string;
  readonly route: string;
  readonly kind: 'protobuf' | 'archive';
  readonly maximumBytes: number;
  readonly boardInput?: BoardPanelInput;
}

export const panelChunkBytes = 128 * 1024;
export const panelMaximumBytes = 128 * 1024 * 1024;
export const panelMaximumResponseBytes = panelMaximumBytes + 32 * 1024;
export const panelProtocolVersion = 1;

const normalRequestBytes = 1024 * 1024;
const activityRequestBytes = 32 * 1024;
const mediaRequestBytes = 20 * 1024 * 1024 + 32 * 1024;
const documentWriteRequestBytes = 2 * 1024 * 1024 + 64 * 1024;
const workbookWriteRequestBytes = 8 * 1024 * 1024 + 64 * 1024;

function protobufOperation(descriptor: DescMethodUnary, maximumBytes = normalRequestBytes) {
  const service = descriptor.parent.typeName;
  const method = descriptor.name;

  return {
    service,
    method,
    route: '/' + service + '/' + method,
    kind: 'protobuf' as const,
    maximumBytes,
  };
}

function boardOperation(descriptor: DescMethodUnary<BoardPanelInput>, maximumBytes?: number) {
  return { ...protobufOperation(descriptor, maximumBytes), boardInput: descriptor.input };
}

const archiveService = BoardArchiveService.typeName;
const archiveMethod = 'ImportBoardArchive';
export const panelArchiveImportPath = '/' + archiveService + '/' + archiveMethod;

const allowedPanelOperations: readonly PanelOperation[] = [
  boardOperation(WhiteboardService.method.getBoardScene),
  boardOperation(WhiteboardService.method.getObjectPayloads),
  boardOperation(WhiteboardService.method.getSvgPreviews),
  boardOperation(WhiteboardService.method.moveObjects),
  boardOperation(WhiteboardService.method.getCommandReceipt),
  boardOperation(WhiteboardService.method.exportBoard),
  boardOperation(BoardEditService.method.editBoardGeometry),
  boardOperation(BoardEditService.method.editObjectContent),
  boardOperation(BoardEditService.method.attachBoardImage, mediaRequestBytes),
  boardOperation(BoardEditService.method.attachBoardVideo, mediaRequestBytes),
  boardOperation(BoardEditService.method.uploadBoardDocumentImage, mediaRequestBytes),
  boardOperation(BoardEditService.method.reverseBoardEdit),
  boardOperation(BoardEditService.method.getBoardEditReceipt),
  boardOperation(BoardHistoryService.method.listBoardVersions),
  boardOperation(BoardHistoryService.method.getBoardVersionScene),
  boardOperation(BoardHistoryService.method.getBoardVersionPayloads),
  boardOperation(BoardHistoryService.method.restoreBoardVersion),
  boardOperation(BoardHistoryService.method.exportBoardVersion),
  boardOperation(FeedbackService.method.listThreads),
  boardOperation(FeedbackService.method.getThread),
  boardOperation(FeedbackService.method.applyFeedback),
  boardOperation(FeedbackService.method.getFeedbackReceipt),
  boardOperation(BoardSharingService.method.getBoardSharing),
  boardOperation(BoardSharingService.method.updateBoardSharing),
  boardOperation(BoardSharingService.method.getBoardSharingReceipt),
  boardOperation(BoardSuggestionService.method.createBoardReviewSource),
  boardOperation(BoardSuggestionService.method.listBoardSuggestions),
  boardOperation(BoardSuggestionService.method.previewBoardSuggestion),
  boardOperation(BoardSuggestionService.method.acceptBoardSuggestion),
  boardOperation(BoardSuggestionService.method.rejectBoardSuggestion),
  boardOperation(BoardRoomService.method.getBoardRoom),
  boardOperation(BoardRoomService.method.waitBoardRoomEvents),
  boardOperation(BoardRoomService.method.updateBoardPresence),
  boardOperation(BoardRoomService.method.leaveBoardPresence),
  boardOperation(BoardRoomService.method.changeBoardTimer),
  boardOperation(BoardRoomService.method.getBoardTimerReceipt),
  boardOperation(BoardRoomService.method.changeAgentActivity, activityRequestBytes),
  protobufOperation(BoardCatalogService.method.listBoards),
  protobufOperation(BoardCatalogService.method.listWorks),
  protobufOperation(BoardCatalogService.method.listFolder),
  protobufOperation(BoardCatalogService.method.listProjects),
  protobufOperation(BoardCatalogService.method.resolveProject),
  protobufOperation(BoardCatalogService.method.managePurpose),
  protobufOperation(BoardCatalogService.method.previewFolderDelete),
  protobufOperation(BoardCatalogService.method.deleteFolder),
  protobufOperation(BoardCatalogService.method.restoreFolder),
  protobufOperation(BoardCatalogService.method.previewFolderPurge),
  protobufOperation(BoardCatalogService.method.purgeFolder),
  protobufOperation(BoardCatalogService.method.listDeletedFolders),
  protobufOperation(BoardCatalogService.method.createFolder),
  protobufOperation(BoardCatalogService.method.renameFolder),
  boardOperation(BoardCatalogService.method.moveBoardToFolder),
  protobufOperation(BoardCatalogService.method.waitForBoardCatalogChange),
  protobufOperation(BoardCatalogService.method.listTrashedBoards),
  protobufOperation(BoardCatalogService.method.getBoardThumbnail),
  protobufOperation(BoardCatalogService.method.createBoard),
  protobufOperation(BoardCatalogService.method.duplicateBoard),
  protobufOperation(BoardCatalogService.method.manageBoard),
  protobufOperation(BoardCatalogService.method.purgeBoards),
  protobufOperation(BoardCatalogService.method.getCatalogCommandReceipt),
  protobufOperation(BoardCatalogService.method.getWorkbenchPreferences),
  protobufOperation(BoardCatalogService.method.updateWorkbenchPreferences),
  protobufOperation(HtmlPageService.method.getHtmlPageThumbnail),
  protobufOperation(HtmlPageService.method.createHtmlPage),
  protobufOperation(HtmlPageService.method.getHtmlPage),
  protobufOperation(HtmlPageService.method.saveHtmlPage),
  protobufOperation(HtmlPageService.method.manageHtmlPage),
  protobufOperation(HtmlPageService.method.listHtmlPageRevisions),
  protobufOperation(WorkbookService.method.createWorkbook, workbookWriteRequestBytes),
  protobufOperation(WorkbookService.method.getWorkbook),
  protobufOperation(WorkbookService.method.listWorkbookRevisions),
  protobufOperation(WorkbookService.method.readWorkbookRange),
  protobufOperation(WorkbookService.method.updateWorkbook, workbookWriteRequestBytes),
  protobufOperation(WorkbookService.method.manageWorkbook),
  protobufOperation(WorkbookService.method.exportWorkbook),
  protobufOperation(DocumentService.method.createDocument, documentWriteRequestBytes),
  protobufOperation(DocumentService.method.readDocument),
  protobufOperation(DocumentService.method.updateDocument, documentWriteRequestBytes),
  protobufOperation(DocumentService.method.manageDocument),
  protobufOperation(DocumentService.method.listDocumentRevisions),
  protobufOperation(DocumentService.method.exportDocument),
  protobufOperation(BoardArchiveService.method.getArchiveImportReceipt),
  {
    service: archiveService,
    method: archiveMethod,
    route: panelArchiveImportPath,
    kind: 'archive',
    maximumBytes: panelMaximumBytes,
  },
];

const operations = new Map(allowedPanelOperations.map((entry) => [entry.route, entry]));

export function panelOperation(route: string): PanelOperation | undefined {
  return operations.get(route);
}
