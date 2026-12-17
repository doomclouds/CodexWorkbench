import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';

const eslint = new ESLint({ cwd: fileURLToPath(new URL('../../', import.meta.url)) });
const boundary = 'frontend/contract-boundary';
const surface = 'src/surfaces/whiteboard-editor/Editor.tsx';
const surfaceEntry = 'src/surfaces/whiteboard-editor/index.ts';
const page = 'src/pages/whiteboard/WhiteboardPage.tsx';
const data = 'src/data/whiteboard/client.ts';
const platform = 'src/platform/transport/index.ts';
const integration = 'tests/integration/whiteboard-editor.test.tsx';
const support = 'tests/support/app-mock.tsx';
const protocol = '@codexworkbench/luming-studio-ii-contracts/whiteboard/service';
const sectionTitle = '@codexworkbench/luming-studio-ii-whiteboard-shared/section-title';
const sectionNameDialog = 'src/surfaces/whiteboard-editor/BoardSectionNameDialog.tsx';
const connectorRoute = '@codexworkbench/luming-studio-ii-whiteboard-shared/connector-route';
const connectorGeometry = 'src/ui/domain/canvas/connectors/geometry.ts';
const connectorPath = 'src/ui/domain/canvas/connectors/path.ts';
const workbench = 'src/surfaces/workbench/Workbench.tsx';
const workbenchPage = 'src/pages/workbench/WorkbenchPage.tsx';
const workbenchMount = 'src/surfaces/workbench/WorkbenchSurface.tsx';
const workbenchCard = 'src/surfaces/workbench/WorkbenchCards.tsx';
const workbenchCopy = 'src/surfaces/workbench/useBoardCopy.ts';
const workbenchTags = 'src/surfaces/workbench/WorkbenchTags.tsx';
const catalog = 'src/data/catalog/client.ts';
const catalogProtocol = '@codexworkbench/luming-studio-ii-contracts/catalog/service';
const archiveWorkflow = 'src/app/workflows/archive-import/useArchiveImport.ts';
const archiveData = 'src/data/archive-import/client.ts';
const archiveProtocol = '@codexworkbench/luming-studio-ii-contracts/archives/service';
const routes = 'src/app/routes.ts';
const htmlPage = 'src/pages/html-page/HtmlPage.tsx';
const htmlSurface = 'src/surfaces/html-page/HtmlPageSurface.tsx';
const htmlPreview = 'src/surfaces/html-page/HtmlPagePreview.tsx';
const htmlData = 'src/data/html-pages/client.ts';
const htmlProtocol = '@codexworkbench/luming-studio-ii-contracts/html-pages/service';
const workbook = 'src/surfaces/workbook/WorkbookSurface.tsx';
const openWorkbook = 'src/surfaces/workbook/OpenWorkbook.tsx';
const importWorkbookSheets = "import { readWorkbookSheets } from '../../data/workbooks/index.js';";
const workbookEditor = 'src/surfaces/workbook/WorkbookEditor.tsx';
const workbookChartPlot = 'src/surfaces/workbook/WorkbookChartPlot.tsx';
const workbookNative = 'src/data/workbooks/native.ts';
const workbookProtocol = '@codexworkbench/luming-studio-ii-contracts/workbooks/service';
const workbookData = 'src/data/workbooks/protocol.ts';
const documentSurface = 'src/surfaces/document/DocumentSurface.tsx';
const documentBlocks = 'src/surfaces/document/DocumentBlocks.tsx';
const documentMarkdownEditor = 'src/surfaces/document/DocumentMarkdownEditor.tsx';
const documentProtocol = '@codexworkbench/luming-studio-ii-contracts/documents/service';
const downloadData = 'src/data/html-pages/download.ts';
const previewProtocol = '@codexworkbench/luming-studio-ii-contracts/html-pages/preview';
const savedHtmlPreview = 'src/data/html-pages/preview.ts';
const workbookAddress = '@codexworkbench/luming-studio-ii-contracts/workbooks/address';
const embeddedMarkup = 'frontend/embedded-markup';
const appShell = 'src/app/shell/AppShell.tsx';
const operationNotice = 'src/app/shell/operation-notice/OperationNoticeSlot.tsx';
const recycleBin = 'src/surfaces/recycle-bin/RecycleBinSurface.tsx';
const newSurface = 'src/surfaces/new-surface/NewSurface.tsx';
const viewer = 'src/surfaces/whiteboard-viewing/WhiteboardViewingSurface.tsx';
const exportPanel = 'src/surfaces/whiteboard-export/WhiteboardExportSurface.tsx';
const history = 'src/surfaces/whiteboard-history/WhiteboardHistorySurface.tsx';
const feedback = 'src/surfaces/whiteboard-feedback/WhiteboardFeedbackSurface.tsx';
const feedbackPinCluster = 'src/surfaces/whiteboard-feedback/FeedbackPinCluster.tsx';
const media = 'src/surfaces/whiteboard-media/WhiteboardMediaSurface.tsx';
const feedbackData = 'src/data/feedback/client.ts';
const editsProtocol = '@codexworkbench/luming-studio-ii-contracts/whiteboard/edits';
const historyProtocol = '@codexworkbench/luming-studio-ii-contracts/whiteboard/history';
const feedbackProtocol = '@codexworkbench/luming-studio-ii-contracts/feedback/service';
const sharingProtocol = '@codexworkbench/luming-studio-ii-contracts/sharing/service';
const sharing = 'src/surfaces/board-sharing/BoardSharingSurface.tsx';
const guestJoin = 'src/surfaces/guest-join/GuestJoinSurface.tsx';
const sharingData = 'src/data/sharing/client.ts';
const roomProtocol = '@codexworkbench/luming-studio-ii-contracts/rooms/service';
const roomsData = 'src/data/rooms/client.ts';
const roomMessage = 'src/data/rooms/decoding/room-message.ts';
const roomContracts = 'src/data/rooms/contracts.ts';
const roomStreamData = 'src/data/rooms/stream.ts';
const roomStreamBrowser = 'src/platform/browser/room-stream.ts';
const connect = '@connectrpc/connect';
const connectWeb = '@connectrpc/connect-web';
const roomPresence = 'src/surfaces/room-presence/RoomPresenceSurface.tsx';
const sharedTimer = 'src/surfaces/shared-timer/SharedTimerSurface.tsx';
const mcpMain = 'src/app/mcp-main.tsx';
const mcpAdapter = 'src/platform/mcp/bridge.ts';
const panelProtocol = '@codexworkbench/luming-studio-ii-contracts/mcp/panel';
const mcpEntry = 'src/platform/mcp/index.ts';
const browserEntry = 'src/platform/browser/index.ts';
const mcpSdk = '@modelcontextprotocol/ext-apps';
const hostSdk = '@openai/mcp-extensions/app';
const suggestionsProtocol = '@codexworkbench/luming-studio-ii-contracts/suggestions/service';
const suggestions = 'src/surfaces/board-suggestions/BoardSuggestionsSurface.tsx';
const suggestionsData = 'src/data/suggestions/client.ts';
const suggestionContracts = 'src/data/suggestions/contracts.ts';
const suggestionPreview = 'src/surfaces/whiteboard-editor/suggestion-preview.tsx';
const editorContent = 'src/surfaces/whiteboard-editor/use-content-edits.ts';
const editorCommand = 'src/surfaces/whiteboard-editor/content-edit-command.ts';
const editorMount = 'src/surfaces/whiteboard-editor/WhiteboardEditorSurface.tsx';
const historyMount = 'src/surfaces/whiteboard-editor/HistoryCanvasView.tsx';
const editorSession = 'src/surfaces/whiteboard-editor/session/use-whiteboard-session.ts';
const actualPages = [
  "import { WhiteboardPage } from '../pages/whiteboard/index.js';",
  "import { WorkbenchPage } from '../pages/workbench/index.js';",
  '',
  'export const studioPages = { workbench: WorkbenchPage, whiteboard: WhiteboardPage };',
].join('\n');

const unary = 'src/data/rpc/unary.ts';
const importUnary = "import { createRequest } from '../rpc/unary.js';";

const accepted = [
  [workbookData, importUnary],
  [unary, "import { fromBinary } from '@bufbuild/protobuf';"],
  [
    routes,
    "import { DocumentPage } from '../pages/document/index.js';\n" +
      actualPages.replace(
        'workbench: WorkbenchPage',
        'workbench: WorkbenchPage, document: DocumentPage',
      ),
  ],
  [
    'src/pages/document/DocumentPage.tsx',
    "import { DocumentSurface } from '../../surfaces/document/index.js';",
  ],
  [documentSurface, "import type { DocumentService } from '../../data/documents/index.js';"],
  [documentSurface, "import { downloadWork } from '../../data/work-download/index.js';"],
  [documentSurface, "import { Share } from 'lucide-react';"],
  [
    'src/surfaces/document/DocumentReferencePreview.tsx',
    'const frame = <iframe sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={sandboxedMarkup} />;',
  ],
  [
    'src/surfaces/document/DocumentInsert.tsx',
    "import { parseDocumentContent } from '../../data/documents/index.js';",
  ],
  [
    documentBlocks,
    "import { documentTaskDependents, maxTaskAcceptanceLength } from '../../data/documents/index.js';",
  ],
  [documentMarkdownEditor, "import { useCreateBlockNote } from '@blocknote/react';"],
  [
    'src/data/documents/protocol.ts',
    `import { StudioDocumentService } from '${documentProtocol}';`,
  ],
  [sectionNameDialog, "import { normalizeSectionTitle } from '" + sectionTitle + "';"],
  [
    'src/data/whiteboard/protocol/svg-previews.ts',
    `import { WhiteboardService } from '${protocol}';`,
  ],
  [
    'src/surfaces/whiteboard-editor/use-svg-previews.ts',
    "import type { WhiteboardService } from '../../data/whiteboard/index.js';",
  ],
  [
    'src/platform/browser/svg-previews.ts',
    'const preview = URL.createObjectURL(blob); URL.revokeObjectURL(preview);',
  ],
  [
    routes,
    "import { HtmlPage } from '../pages/html-page/index.js';\n" +
      actualPages.replace(
        'workbench: WorkbenchPage',
        "workbench: WorkbenchPage, 'html-page': HtmlPage",
      ),
  ],
  [htmlSurface, "import type { HtmlPageService } from '../../data/html-pages/index.js';"],
  [htmlSurface, "import { Button } from '../../ui/base/index.js';"],
  [
    htmlPreview,
    "import { buildPreview } from '@codexworkbench/luming-studio-ii-contracts/html-pages/preview';",
  ],
  [htmlData, `import { HtmlPageService } from '${htmlProtocol}';`],
  [
    routes,
    "import { WorkbookPage } from '../pages/workbook/index.js';\n" +
      actualPages.replace(
        'workbench: WorkbenchPage',
        'workbench: WorkbenchPage, workbook: WorkbookPage',
      ),
  ],
  [workbook, "import type { WorkbookService } from '../../data/workbooks/index.js';"],
  [workbook, "import { readNativeWorkbook } from '../../data/workbooks/editor.js';"],
  [openWorkbook, importWorkbookSheets],
  [
    'src/surfaces/workbook/use-workbook-save.ts',
    "import { replaceFromNativeWorkbook } from '../../data/workbooks/editor.js';",
  ],
  [workbookEditor, "import { Workbook } from '@fortune-sheet/react';"],
  [workbookEditor, "import '@fortune-sheet/react/dist/index.css';"],
  [workbookEditor, "import type { Sheet } from '@fortune-sheet/core';"],
  [
    workbookEditor,
    "import { readNativeCellValue, renameFormulaSheetReferences } from '../../data/workbooks/editor.js';",
  ],
  [
    'src/data/workbooks/editor.ts',
    "import { renameFormulaSheetReferences } from '@codexworkbench/luming-studio-ii-contracts/workbooks/formula-references';",
  ],
  [workbookNative, "import { update, type Sheet } from '@fortune-sheet/core';"],
  [
    'src/data/workbooks/native-metadata.ts',
    "import type { SheetConfig } from '@fortune-sheet/core';",
  ],
  [workbookChartPlot, "import { BarChart } from 'echarts/charts';"],
  [
    'src/data/documents/contracts.ts',
    "import type { WorkDownload } from '../work-download/index.js';",
  ],
  [workbookData, `import { WorkbookService } from '${workbookProtocol}';`],
  [
    workbook,
    "import { downloadWork, type RequestWorkDownload } from '../../data/work-download/index.js';",
  ],
  [
    htmlSurface,
    "import { downloadWork, type RequestWorkDownload } from '../../data/work-download/index.js';",
  ],
  [downloadData, `import { buildHtmlDownload } from '${previewProtocol}';`],
  [savedHtmlPreview, `import { buildPreview } from '${previewProtocol}';`],
  [
    'src/data/workbooks/source-address.ts',
    `import { addressBounds, cellAddress } from '${workbookAddress}';`,
  ],
  [
    workbenchTags,
    "import { catalogWorkSummary, catalogWorkId } from '../../data/catalog/index.js';",
  ],
  [recycleBin, "import { catalogWorkSummary, catalogWorkKey } from '../../data/catalog/index.js';"],
  ['src/app/main.tsx', "import { createHtmlPageService } from '../data/html-pages/index.js';"],
  [htmlPreview, 'frame.contentWindow.postMessage(area, origin, [port]);'],
  ['src/platform/browser/vector-region.ts', 'const view = frame.contentWindow;'],
  [htmlPreview, '<iframe title="HTML preview" sandbox="allow-scripts" srcDoc={pageDocument} />;'],
  ['src/platform/mcp/protocol.ts', `import { panelOperation } from '${panelProtocol}';`],
  [
    connectorGeometry.replace('geometry.ts', 'route-input.ts'),
    `import { routeConnector } from '${connectorRoute}';`,
  ],
  [
    'src/data/rooms/decoding/messages.ts',
    "import { readObjects } from '../../whiteboard/scene-reader/index.js';",
  ],
  [surface, 'export function title(document: { text(): string }) { return document.text(); }'],
  [browserEntry, 'const sent = document.defaultView?.navigator.sendBeacon(path);'],
  ['src/data/catalog/preferences.ts', `import { BoardCatalogService } from '${catalogProtocol}';`],
  [connectorGeometry, `import { routeConnector } from '${connectorRoute}';`],
  [connectorPath, `import { routeConnector, type ConnectorRouteInput } from '${connectorRoute}';`],
  [
    suggestionsData,
    "import { readBoardEditChanges, readBoardEditReceipt, type WhiteboardEditService } from '../whiteboard/index.js';",
  ],
  [suggestionContracts, "import type { BoardEditReceipt } from '../whiteboard/index.js';"],
  [
    suggestionPreview,
    "import { projectBoardChanges, type WhiteboardPayloadResult, type WhiteboardReadyState } from '../../data/whiteboard/index.js';",
  ],
  [page, "import { BoardSuggestionsSurface } from '../../surfaces/board-suggestions/index.js';"],
  [suggestions, "import type { SuggestionService } from '../../data/suggestions/index.js';"],
  [suggestions, "import { createPortal } from 'react-dom';"],
  [suggestionsData, `import { BoardSuggestionsService } from '${suggestionsProtocol}';`],
  ['src/app/main.tsx', "import { createSuggestionService } from '../data/suggestions/index.js';"],
  [mcpMain, "import { createSuggestionService } from '../data/suggestions/index.js';"],
  [
    'tests/integration/board-suggestions.test.tsx',
    `import { BoardSuggestionsService } from '${suggestionsProtocol}';`,
  ],
  [roomMessage, "import { readObjects } from '../../whiteboard/scene-reader/index.js';"],
  [roomContracts, "import type { WhiteboardObject } from '../whiteboard/scene-reader/index.js';"],
  [mcpAdapter, `import { App } from '${mcpSdk}';`],
  [mcpAdapter, `import { OpenAIExtensions } from '${hostSdk}';`],
  [mcpAdapter, 'const host = window.openai;'],
  [mcpEntry, "export { connectMcpApp } from './bridge.js';"],
  [mcpMain, "import { StudioApp } from './StudioApp.js';"],
  [mcpMain, "import { connectMcpApp } from '../platform/mcp/index.js';"],
  [mcpMain, "import { downloadBoardFile } from '../platform/browser/index.js';"],
  [mcpAdapter, "import type { StudioLocation } from '../navigation/index.js';"],
  [browserEntry, "import type { StudioLocation } from '../navigation/index.js';"],
  [
    'src/app/StudioApp.tsx',
    "import type { StudioLocation } from '../platform/navigation/index.js';",
  ],
  [mcpAdapter, "import { createMcpTransport } from './transport.js';"],
  [browserEntry, "import { prepareBoardImage } from './board-image.js';"],
  [mcpMain, "import { createBoardRoomService } from '../data/rooms/index.js';"],
  [mcpMain, "import { createBoardSharingService } from '../data/sharing/index.js';"],
  [page, "import { RoomPresenceSurface } from '../../surfaces/room-presence/index.js';"],
  [page, "import { SharedTimerSurface } from '../../surfaces/shared-timer/index.js';"],
  [roomPresence, "import type { BoardRoomService } from '../../data/rooms/index.js';"],
  [sharedTimer, "import type { RoomTimer } from '../../data/rooms/index.js';"],
  [roomsData, `import { BoardRoomService } from '${roomProtocol}';`],
  [roomsData, "import { fromJsonString } from '@bufbuild/protobuf';"],
  [
    roomStreamData,
    `import { Code, ConnectError, createClient, type Transport } from '${connect}';`,
  ],
  [roomStreamBrowser, `import { createGrpcWebTransport } from '${connectWeb}';`],
  ['src/app/main.tsx', "import { createBoardRoomService } from '../data/rooms/index.js';"],
  ['src/platform/browser/room-events.ts', 'const source = new EventSource(path);'],
  ['tests/integration/board-room.test.tsx', `import { BoardRoomService } from '${roomProtocol}';`],
  [page, "import { BoardSharingSurface } from '../../surfaces/board-sharing/index.js';"],
  [appShell, "import { GuestJoinSurface } from '../../surfaces/guest-join/index.js';"],
  [appShell, "import type { GuestAccess } from '../../data/sharing/index.js';"],
  [sharing, "import type { SharingService } from '../../data/sharing/index.js';"],
  [guestJoin, "import type { GuestAccess } from '../../data/sharing/index.js';"],
  [guestJoin, "import { ShieldAlert, WifiOff } from 'lucide-react';"],
  [guestJoin, 'const source = new URL(inviteUrl);'],
  [guestJoin, 'const location = new URL(inviteUrl);\n\nconst source = location.href;'],
  [
    'src/app/StudioApp.tsx',
    'interface StudioNavigation { readonly write: (location: StudioLocation) => void }',
  ],
  [sharingData, `import { BoardSharingService } from '${sharingProtocol}';`],
  ['src/app/main.tsx', "import { createBoardSharingService } from '../data/sharing/index.js';"],
  ['src/platform/browser/index.ts', 'const origin = window.location.origin;'],
  [support, "import { AppShell } from '../../src/app/shell/index.js';"],
  [
    'tests/integration/guest-join.test.tsx',
    "import { GuestJoinSurface } from '../../src/surfaces/guest-join/index.js';",
  ],
  [
    workbenchMount,
    "import { createCatalogDirectory, type BoardCatalogService } from '../../data/catalog/index.js';",
  ],
  [workbenchCopy, "import type { CatalogCopyService } from '../../data/catalog/index.js';"],
  [
    workbenchTags,
    "import { defaultCatalogTagColor, type CatalogPurpose } from '../../data/catalog/index.js';",
  ],
  [
    'src/data/catalog/copy-protocol.ts',
    `import { BoardCatalogService } from '${catalogProtocol}';`,
  ],
  [editorContent, "import type { WhiteboardEditService } from '../../data/whiteboard/index.js';"],
  [
    editorCommand,
    "import type { EditObjectContentOperation } from '../../data/whiteboard/index.js';",
  ],
  [page, "import { WhiteboardHistorySurface } from '../../surfaces/whiteboard-history/index.js';"],
  [
    page,
    "import { WhiteboardFeedbackSurface } from '../../surfaces/whiteboard-feedback/index.js';",
  ],
  [page, "import { WhiteboardMediaSurface } from '../../surfaces/whiteboard-media/index.js';"],
  [history, "import type { ReadBoardHistory } from '../../data/whiteboard/index.js';"],
  [history, "import { History } from 'lucide-react';"],
  [
    'src/surfaces/whiteboard-history/HistoryRecord.tsx',
    "import type { BoardHistoryVersion } from '../../data/whiteboard/index.js';",
  ],
  [feedback, "import type { FeedbackClient } from '../../data/feedback/index.js';"],
  [feedback, "import type { CanvasPoint } from '../../ui/domain/canvas/index.js';"],
  [feedbackPinCluster, "import type { FeedbackThread } from '../../data/feedback/index.js';"],
  [feedback, 'const { bytes, stream, text } = draft;'],
  [feedback, 'const label = text();'],
  [feedback, 'const result = await prepareFile(file);'],
  [feedback, "const render = (Response: (input: string) => string) => Response('note');"],
  [feedbackPinCluster, "import { FeedbackPopup } from './FeedbackPopup.js';"],
  [media, "import type { AttachBoardImage } from '../../data/whiteboard/index.js';"],
  [media, "import type { AttachBoardVideoCommand } from '../../data/whiteboard/index.js';"],
  [media, 'const video = await prepareVideo(file);'],
  [media, 'const image = event.currentTarget.files?.[0];'],
  [media, 'const image = await prepareImage(file);'],
  [media, 'const data = image.bytes;'],
  [data, `import { BoardEditService } from '${editsProtocol}';`],
  [data, `import { WhiteboardHistoryService } from '${historyProtocol}';`],
  [feedbackData, `import { FeedbackService } from '${feedbackProtocol}';`],
  ['src/app/main.tsx', "import { createFeedbackService } from '../data/feedback/index.js';"],
  ['src/platform/browser/index.ts', 'const bytes = await file.arrayBuffer();'],
  [browserEntry, 'const text = await new Response(file).text();'],
  ['src/platform/browser/index.ts', 'const preview = URL.createObjectURL(image);'],
  [
    'tests/integration/whiteboard-history.test.tsx',
    `import { History } from '${historyProtocol}';`,
  ],
  [
    'tests/integration/whiteboard-feedback.test.tsx',
    `import { Feedback } from '${feedbackProtocol}';`,
  ],
  [page, "import { WhiteboardViewingSurface } from '../../surfaces/whiteboard-viewing/index.js';"],
  [page, "import { WhiteboardExportSurface } from '../../surfaces/whiteboard-export/index.js';"],
  [viewer, "import type { CanvasViewport } from '../../ui/domain/canvas/index.js';"],
  [exportPanel, "import type { ExportBoard } from '../../data/whiteboard/index.js';"],
  [
    'src/app/StudioApp.tsx',
    "import type { ArchiveClient } from '../data/archive-import/index.js';",
  ],
  ['src/app/main.tsx', "import { postArchive } from '../platform/browser/index.js';"],
  [workbench, 'const archive = event.currentTarget.files?.[0];'],
  [
    archiveWorkflow,
    "import type { ArchiveImportReceipt } from '../../../data/archive-import/index.js';",
  ],
  [archiveData, `import { ArchiveImportService } from '${archiveProtocol}';`],
  [archiveData, 'const receiptBytes = upload(file);'],
  ['src/platform/browser/index.ts', 'const request = fetch(path, { body: file });'],
  [
    'tests/integration/archive-import.test.tsx',
    `import { ArchiveImportService } from '${archiveProtocol}';`,
  ],
  ['src/app/main.tsx', "import { createRoot } from 'react-dom/client';"],
  [routes, actualPages],
  [
    routes,
    "import { RecycleBinPage } from '../pages/recycle-bin/index.js';\n" +
      actualPages.replace(
        'workbench: WorkbenchPage',
        "workbench: WorkbenchPage, 'recycle-bin': RecycleBinPage",
      ),
  ],
  ['src/app/StudioApp.tsx', "import { studioPages } from './routes.js';"],
  ['src/app/StudioApp.tsx', "import { AppShell } from './shell/index.js';"],
  [appShell, "import { OperationNoticeSlot } from './operation-notice/index.js';"],
  [operationNotice, "import { OperationNotice } from '../../../ui/base/index.js';"],
  [recycleBin, "import { Dialog, Checkbox } from '../../ui/base/index.js';"],
  [recycleBin, "import type { CatalogManagementService } from '../../data/catalog/index.js';"],
  [recycleBin, "type Management = import('../../data/catalog/index.js').CatalogManagementService;"],
  [recycleBin, "import { Trash2 } from 'lucide-react';"],
  [newSurface, "import { Button } from '../../ui/base/index.js';"],
  ['src/app/main.tsx', "import { createTransport } from '../platform/transport/index.js';"],
  [page, "import { WhiteboardEditor } from '../../surfaces/whiteboard-editor/index.js';"],
  [page, "import type { WhiteboardClient } from '../../data/whiteboard/index.js';"],
  [
    editorSession,
    "import { createWhiteboardSession, type WhiteboardService } from '../../../data/whiteboard/index.js';",
  ],
  [
    'src/surfaces/whiteboard-editor/session/preview/reader.ts',
    "import { createWhiteboardSession } from '../../../../data/whiteboard/index.js';",
  ],
  [surface, "import { Canvas } from '@codexworkbench/luming-studio-ii-web/ui/domain/canvas';"],
  [surface, "import { Button } from '../../ui/base/index.js';"],
  [surfaceEntry, "export { WhiteboardEditor } from './Editor.js';"],
  [surface, 'const controller = new AbortController();'],
  [data, `import { WhiteboardService } from '${protocol}';`],
  [data, "import { fromBinary } from '@bufbuild/protobuf';"],
  [data, "import { ValueSchema } from '@bufbuild/protobuf/wkt';"],
  [platform, 'const request = window.fetch;'],
  [integration, "import { mountApp } from '../support/app-mock.js';"],
  [support, "import { WhiteboardPage } from '../../src/pages/whiteboard/index.js';"],
  [integration, `import { WhiteboardService } from '${protocol}';`],
  [integration, 'const request = async () => new Uint8Array();'],
  [workbenchPage, "import { Workbench } from '../../surfaces/workbench/index.js';"],
  [workbench, "import type { CatalogClient } from '../../data/catalog/index.js';"],
  [workbench, "import { createPortal } from 'react-dom';"],
  [workbench, "import { Search } from 'lucide-react';"],
  [surface, "import { ArrowLeft } from 'lucide-react';"],
  [catalog, `import { BoardCatalogService } from '${catalogProtocol}';`],
  [
    'tests/integration/workbench.test.tsx',
    `import { BoardCatalogService } from '${catalogProtocol}';`,
  ],
];

const rejected = [
  [
    'unary transport accessing the catalog',
    unary,
    "import { createBoardCatalogService } from '../catalog/index.js';",
  ],
  [
    'unary transport accessing a business schema',
    unary,
    `import { WhiteboardService } from '${protocol}';`,
  ],
  ['direct fetch from the unary transport', unary, 'fetch(url);', 'no-restricted-globals'],
  [
    'unary transport in a surface',
    surface,
    "import { createRequest } from '../../data/rpc/unary.js';",
  ],
  [
    'unary transport in the app',
    'src/app/main.tsx',
    "import { createRequest } from '../data/rpc/unary.js';",
  ],
  ['unary namespace', workbookData, "import * as rpc from '../rpc/unary.js';"],
  ['unknown unary binding', workbookData, "import { send } from '../rpc/unary.js';"],
  ['publishing the unary transport', workbookData, importUnary + '\nexport { createRequest };'],
  [
    'another business client instead of the unary transport',
    workbookData,
    "import { createRequest } from '../catalog/index.js';",
  ],
  [
    'document adapter cannot pull in other download operations',
    'src/data/documents/contracts.ts',
    "import { downloadWork } from '../work-download/index.js';",
    boundary,
    'dependency',
  ],

  [
    'keeps document transport in its data module',
    documentSurface,
    `import { StudioDocumentService } from '${documentProtocol}';`,
    boundary,
    'protocol',
  ],
  [
    'keeps private document data out of the document surface',
    documentSurface,
    "import type { DocumentService } from '../../data/documents/protocol.js';",
    boundary,
    'dependency',
  ],
  [
    'keeps the document service factory out of task controls',
    documentBlocks,
    "import { documentTaskDependents, createDocumentService } from '../../data/documents/index.js';",
    boundary,
    'dependency',
  ],
  [
    'keeps the task helpers specific to document blocks',
    documentSurface,
    "import { documentTaskDependents } from '../../data/documents/index.js';",
    boundary,
    'dependency',
  ],
  [
    'keeps the rich text library in the document editor',
    documentSurface,
    "import { useCreateBlockNote } from '@blocknote/react';",
    boundary,
    'dependency',
  ],
  [
    'keeps document preview markup inert',
    documentSurface,
    'const editor = <section dangerouslySetInnerHTML={value} />;',
    embeddedMarkup,
    'injection',
  ],
  [
    'keeps the document surface behind the document page',
    'src/pages/workbench/WorkbenchPage.tsx',
    "import { DocumentSurface } from '../../surfaces/document/index.js';",
    boundary,
    'dependency',
  ],
  [
    'keeps SVG preview transport out of the editor surface',
    'src/surfaces/whiteboard-editor/use-svg-previews.ts',
    `import { WhiteboardService } from '${protocol}';`,
  ],
  [
    'keeps transient SVG preview URLs in the browser platform',
    'src/surfaces/whiteboard-editor/use-svg-previews.ts',
    'const preview = URL.createObjectURL(blob);',
    'base/no-browser-io',
  ],
  [
    'keeps SVG preview network requests out of the SVG view',
    'src/ui/domain/objects/svg/SvgObject.tsx',
    'const preview = fetch(path);',
    'no-restricted-globals',
  ],
  [
    'the HTML page composing a whiteboard editing Surface',
    htmlPage,
    "import { WhiteboardEditor } from '../../surfaces/whiteboard-editor/index.js';",
    boundary,
    'dependency',
  ],
  [
    'the whiteboard page composing the HTML page Surface',
    page,
    "import { HtmlPageSurface } from '../../surfaces/html-page/index.js';",
    boundary,
    'dependency',
  ],
  [
    'the HTML page Surface rendering a whiteboard Canvas',
    htmlSurface,
    "import { Canvas } from '../../ui/domain/canvas/index.js';",
    boundary,
    'dependency',
  ],
  [
    'the HTML page Surface depending on the SVG object family',
    htmlSurface,
    "import { svgExtension } from '../../ui/domain/objects/svg/index.js';",
    boundary,
    'dependency',
  ],
  [
    'the HTML page Surface bypassing its public data entry',
    htmlSurface,
    "import type { HtmlPageService } from '../../data/html-pages/contracts.js';",
    boundary,
    'dependency',
  ],
  [
    'the HTML page Surface constructing its data client',
    htmlSurface,
    "import { createHtmlPageService } from '../../data/html-pages/index.js';",
    boundary,
    'dependency',
  ],
  [
    'sandbox outside preview',
    htmlSurface,
    "import { buildPreview } from '@codexworkbench/luming-studio-ii-contracts/html-pages/preview';",
    boundary,
    'protocol',
  ],
  [
    'the HTML page Surface importing generated Protobuf',
    htmlSurface,
    `import type { HtmlPageService } from '${htmlProtocol}';`,
    boundary,
    'protocol',
  ],
  [
    'the HTML page Surface making a network request',
    htmlSurface,
    'fetch(path);',
    'no-restricted-globals',
  ],
  [
    'the workbook Surface using a private data module',
    workbook,
    "import type { WorkbookService } from '../../data/workbooks/contracts.js';",
    boundary,
    'dependency',
  ],
  [
    'a workbook Surface other than OpenWorkbook loading worksheet data',
    workbook,
    importWorkbookSheets,
    boundary,
    'dependency',
  ],
  [
    'the workbook loader constructing a service under the worksheet reader name',
    openWorkbook,
    "import { createWorkbookService as readWorkbookSheets } from '../../data/workbooks/index.js';",
    boundary,
    'dependency',
  ],
  [
    'the workbook loader importing the data namespace dynamically',
    openWorkbook,
    "void import('../../data/workbooks/index.js');",
    boundary,
    'dependency',
  ],
  [
    'the workbook loader importing the editor entry instead of the lightweight data port',
    openWorkbook,
    "import { readNativeWorkbook } from '../../data/workbooks/editor.js';",
    boundary,
    'dependency',
  ],
  [
    'the workbook Surface constructing its data adapter',
    workbook,
    "import { createWorkbookService } from '../../data/workbooks/index.js';",
    boundary,
    'dependency',
  ],
  [
    'the application eagerly loading the workbook editor data entry',
    'src/app/StudioApp.tsx',
    "import { buildNativeWorkbook } from '../data/workbooks/editor.js';",
    boundary,
    'dependency',
  ],
  [
    'the workbook editor bypassing the dedicated save hook',
    workbookEditor,
    "import { replaceFromNativeWorkbook } from '../../data/workbooks/editor.js';",
    boundary,
    'dependency',
  ],
  [
    'the workbook editor importing a shared formula helper outside its data adapter',
    workbookEditor,
    "import { renameFormulaSheetReferences } from '@codexworkbench/luming-studio-ii-contracts/workbooks/formula-references';",
    boundary,
    'protocol',
  ],
  [
    'the workbook Surface using catalog identity helpers',
    workbook,
    "import { catalogWorkKey } from '../../data/catalog/index.js';",
    boundary,
    'dependency',
  ],
  [
    'the workbook Surface importing generated Protobuf',
    workbook,
    `import { WorkbookService } from '${workbookProtocol}';`,
    boundary,
    'protocol',
  ],
  [
    'the workbook Surface loading the sheet library directly',
    workbook,
    "import { Workbook } from '@fortune-sheet/react';",
    boundary,
    'dependency',
  ],
  [
    'the sheet editor using workbook engine internals',
    workbookEditor,
    "import { update } from '@fortune-sheet/core';",
    boundary,
    'dependency',
  ],
  [
    'the workbook data adapter bypassing its named format entry',
    workbookNative,
    "import * as fortune from '@fortune-sheet/core';",
    boundary,
    'dependency',
  ],
  [
    'the workbook metadata mapper loading the sheet engine',
    'src/data/workbooks/native-metadata.ts',
    "import { update } from '@fortune-sheet/core';",
    boundary,
    'dependency',
  ],
  [
    'the sheet editor importing the chart library',
    workbookEditor,
    "import { BarChart } from 'echarts/charts';",
    boundary,
    'dependency',
  ],
  [
    'the chart plot importing the unrestricted chart bundle',
    workbookChartPlot,
    "import * as echarts from 'echarts';",
    boundary,
    'dependency',
  ],
  [
    'a second workbook module importing generated Protobuf',
    'src/data/workbooks/contracts.ts',
    `import { WorkbookService } from '${workbookProtocol}';`,
    boundary,
    'protocol',
  ],
  [
    'the HTML export adapter importing the preview builder',
    downloadData,
    `import { buildPreview } from '${previewProtocol}';`,
    boundary,
    'protocol',
  ],
  [
    'the saved HTML preview adapter importing the export builder',
    savedHtmlPreview,
    `import { buildHtmlDownload } from '${previewProtocol}';`,
    boundary,
    'protocol',
  ],
  [
    'the document surface importing workbook address implementation directly',
    documentSurface,
    `import { addressBounds } from '${workbookAddress}';`,
    boundary,
    'protocol',
  ],
  [
    'the workbook Surface making a network request',
    workbook,
    'fetch(path);',
    'no-restricted-globals',
  ],
  [
    'the workbook Surface opening a browser download itself',
    workbook,
    'URL.createObjectURL(blob);',
    'base/no-browser-io',
  ],
  [
    'a workbook child bypassing the owner of the download action',
    'src/surfaces/workbook/WorkbookGrid.tsx',
    "import { downloadWork } from '../../data/work-download/index.js';",
    boundary,
    'dependency',
  ],
  [
    'the workbook Surface reusing the HTML source builder',
    workbook,
    `import { buildHtmlDownload } from '${previewProtocol}';`,
    boundary,
    'protocol',
  ],
  [
    'the HTML page Surface reading a file directly',
    htmlSurface,
    'const read = (file: File) => file.text();',
    'base/no-file-reads',
  ],
  [
    'another component using the preview messaging window',
    htmlSurface,
    'frame.contentWindow.postMessage(area, origin);',
    'no-restricted-properties',
  ],
  [
    'the HTML page entry reading the preview window',
    htmlPage,
    'const { contentWindow: view } = frame;',
    'no-restricted-properties',
  ],
  [
    'the HTML page data adapter reading the preview window',
    htmlData,
    "const view = frame['contentWindow'];",
    'no-restricted-properties',
  ],
  [
    'the workbench cards messaging an embedded preview',
    workbenchCard,
    'frame.contentWindow?.postMessage(area, origin);',
    'no-restricted-properties',
  ],
  [
    'another component mounting the HTML preview frame',
    htmlSurface,
    '<iframe sandbox="allow-scripts" title="Preview" srcDoc={source} />;',
    embeddedMarkup,
  ],
  [
    'the HTML preview mounting an unsandboxed frame',
    htmlPreview,
    '<iframe title="Preview" srcDoc={source} />;',
    embeddedMarkup,
  ],
  [
    'the HTML preview granting its document same-origin access',
    htmlPreview,
    '<iframe sandbox="allow-scripts allow-same-origin" title="Preview" srcDoc={source} />;',
    embeddedMarkup,
  ],
  [
    'the HTML preview overriding an explicit sandbox through a spread',
    htmlPreview,
    '<iframe sandbox="allow-scripts" title="Preview" srcDoc={source} {...attrs} />;',
    embeddedMarkup,
  ],
  [
    'the HTML page Surface injecting source into its own DOM',
    htmlSurface,
    '<div dangerouslySetInnerHTML={{ __html: source }} />;',
    embeddedMarkup,
  ],
  [
    'the preview removing the declared sandbox',
    htmlPreview,
    "frame.removeAttribute('sandbox');",
    embeddedMarkup,
  ],
  [
    'the preview expanding the declared sandbox permissions',
    htmlPreview,
    "frame.sandbox.add('allow-same-origin');",
    embeddedMarkup,
  ],
  [
    'the browser platform imports the MCP panel operation contract',
    'src/platform/browser/panel-request.ts',
    `import { panelOperation } from '${panelProtocol}';`,
  ],
  [
    'the data layer imports the MCP panel operation contract',
    data,
    `import { panelOperation } from '${panelProtocol}';`,
  ],
  [
    'a canvas outside the connectors module imports the shared route',
    'src/ui/domain/canvas/scene/scene-route.ts',
    `import { routeConnector } from '${connectorRoute}';`,
  ],
  [
    'the renamed room decoder imports a write capability from the read-only entry',
    'src/data/rooms/decoding/messages.ts',
    "import { createWhiteboardEditService } from '../../whiteboard/scene-reader/index.js';",
  ],
  [
    'room data outside the decoder reads runtime scene objects',
    roomsData,
    "import { readObjects } from '../whiteboard/scene-reader/index.js';",
  ],
  [
    'a Surface reaches browser network through its document',
    surface,
    'const sent = document.defaultView?.navigator.sendBeacon(path);',
    'base/no-browser-io',
  ],
  [
    'a Surface reads a Blob passed under a domain-neutral name',
    surface,
    'export function read(value: Blob) { return value.text(); }',
    'base/no-file-reads',
  ],
  [
    'a Surface reads a file selected in a native input',
    surface,
    'declare const input: HTMLInputElement;\n\nconst selected = input.files?.[0];\nconst text = selected?.text();',
    'base/no-file-reads',
  ],
  [
    'a runtime dependency on the shared navigation contract with an inline type import',
    'src/app/StudioApp.tsx',
    "import { type StudioLocation } from '../platform/navigation/index.js';",
  ],
  [
    'a runtime re-export of the shared navigation contract with an inline type',
    browserEntry,
    "export { type StudioLocation } from '../navigation/index.js';",
  ],
  [
    'a page loads data through an inline type import',
    page,
    "import { type WhiteboardService } from '../../data/whiteboard/index.js';",
  ],
  [
    'a Surface loads its data port through an inline type import',
    recycleBin,
    "import { type BoardCatalogService } from '../../data/catalog/index.js';",
  ],
  [
    'a Surface loads data through an inline type with no authorized value import',
    editorMount,
    "import { type WhiteboardService } from '../../data/whiteboard/index.js';",
  ],
  [
    'room contracts load whiteboard data through an inline type import',
    roomContracts,
    "import { type WhiteboardObject } from '../whiteboard/index.js';",
  ],
  [
    'a runtime dependency on the shared navigation contract from the app',
    'src/app/StudioApp.tsx',
    "import { StudioLocation } from '../platform/navigation/index.js';",
  ],
  [
    'a runtime dependency on the shared navigation contract from a platform adapter',
    browserEntry,
    "import { StudioLocation } from '../navigation/index.js';",
  ],
  [
    'another platform module depending on the shared navigation contract',
    platform,
    "import type { StudioLocation } from '../navigation/index.js';",
  ],
  [
    'the workbench preference UI cannot call the generated protocol',
    workbench,
    `import { BoardCatalogService } from '${catalogProtocol}';`,
  ],
  [
    'an unrelated surface imports the section title contract',
    surface,
    "import { normalizeSectionTitle } from '" + sectionTitle + "';",
  ],
  [
    'the section name dialog republishes the shared validation',
    sectionNameDialog,
    "export { normalizeSectionTitle } from '" + sectionTitle + "';",
  ],
  [
    'a whiteboard surface consumes the shared connector geometry directly',
    surface,
    `import { routeConnector } from '${connectorRoute}';`,
  ],
  [
    'whiteboard data imports the shared connector geometry',
    data,
    `import type { ConnectorRouteInput } from '${connectorRoute}';`,
  ],
  [
    'a connector publishes an imported shared geometry alias',
    connectorGeometry,
    `import { routeConnector } from '${connectorRoute}';\nexport { routeConnector as constructPath };`,
  ],
  [
    'a connector publishes an imported shared geometry type',
    connectorPath,
    `import type { ConnectorRouteInput } from '${connectorRoute}';\nexport type { ConnectorRouteInput };`,
  ],
  [
    'a connector reads the raw shared geometry package',
    connectorPath,
    `import { routeConnector } from '${connectorRoute}?raw';`,
  ],
  [
    'room data constructs a browser transport',
    roomStreamData,
    `import { createGrpcWebTransport } from '${connectWeb}';`,
  ],
  [
    'the browser transport constructs a protocol client',
    roomStreamBrowser,
    `import { createClient } from '${connect}';`,
  ],
  [
    'a different browser module imports the streaming SDK',
    browserEntry,
    `import { createGrpcWebTransport } from '${connectWeb}';`,
  ],
  [
    'a different rooms module imports the client SDK',
    roomsData,
    `import type { Transport } from '${connect}';`,
  ],
  [
    'a canvas overlay imports the transport SDK',
    'src/ui/domain/canvas/overlays/CanvasOverlays.tsx',
    `import type { Transport } from '${connect}';`,
  ],
  [
    'the room client publishes a private SDK type',
    roomStreamData,
    `import type { Transport } from '${connect}';\nexport type { Transport };`,
  ],
  [
    'the browser transport dynamically loads the SDK',
    roomStreamBrowser,
    `const sdk = await import('${connectWeb}');`,
  ],
  [
    'the room client imports an unrelated SDK symbol',
    roomStreamData,
    `import type { Interceptor } from '${connect}';`,
  ],
  [
    'video placement reads the uploaded file outside the platform port',
    media,
    'declare const file: File;\n\nconst video = await file.arrayBuffer();',
    'base/no-file-reads',
  ],
  [
    'video placement encodes its own generated protocol',
    media,
    `import type { AttachBoardVideoRequest } from '${editsProtocol}';`,
  ],
  [
    'the suggestions adapter also constructs the whiteboard writer',
    suggestionsData,
    "import { readBoardEditReceipt, createWhiteboardEditService } from '../whiteboard/index.js';",
  ],
  [
    'the suggestions adapter deep imports the edit decoder',
    suggestionsData,
    "import { readBoardEditChanges } from '../whiteboard/protocol/edit-receipt.js';",
  ],
  [
    'a different suggestions file accesses the edit decoder',
    'src/data/suggestions/review-source.ts',
    "import { readBoardEditReceipt } from '../whiteboard/index.js';",
  ],
  [
    'suggestion contracts import a runtime decoder',
    suggestionContracts,
    "import { readBoardEditReceipt } from '../whiteboard/index.js';",
  ],
  [
    'suggestion contracts consume a writer port',
    suggestionContracts,
    "import type { WhiteboardEditService } from '../whiteboard/index.js';",
  ],
  [
    'the suggestion preview also creates a board session',
    suggestionPreview,
    "import { projectBoardChanges, createWhiteboardSession } from '../../data/whiteboard/index.js';",
  ],
  [
    'another editor file accesses the preview projection',
    surface,
    "import { projectBoardChanges } from '../../data/whiteboard/index.js';",
  ],
  [
    'the workbench mounts whiteboard suggestion review',
    workbenchPage,
    "import { BoardSuggestionsSurface } from '../../surfaces/board-suggestions/index.js';",
  ],
  [
    'the editor mounts suggestion review instead of accepting a feature slot',
    surface,
    "import { BoardSuggestionsSurface } from '../board-suggestions/index.js';",
  ],
  [
    'the editor directly accesses the suggestion client',
    surface,
    "import type { SuggestionService } from '../../data/suggestions/index.js';",
  ],
  [
    'suggestion review constructs its own service',
    suggestions,
    "import { createSuggestionService } from '../../data/suggestions/index.js';",
  ],
  [
    'suggestion review reaches a private implementation of its port',
    suggestions,
    "import type { SuggestionService } from '../../data/suggestions/client.js';",
  ],
  [
    'suggestion review consumes another data module',
    suggestions,
    "import type { SharingService } from '../../data/sharing/index.js';",
  ],
  [
    'suggestion review decodes wire messages directly',
    suggestions,
    `import type { ResolveSuggestionRequest } from '${suggestionsProtocol}';`,
  ],
  [
    'room data consumes generated suggestion messages',
    roomsData,
    `import { BoardSuggestionsService } from '${suggestionsProtocol}';`,
  ],
  [
    'a model host adapter accesses the human decision port',
    mcpAdapter,
    "import { createSuggestionService } from '../../data/suggestions/index.js';",
  ],
  [
    'suggestion review uses the model host SDK',
    suggestions,
    `import { OpenAIExtensions } from '${hostSdk}';`,
  ],
  [
    'another room module reads the Whiteboard decoder',
    roomsData,
    "import { readObjects } from '../whiteboard/index.js';",
  ],
  [
    'the room message decoder also imports the board writer',
    roomMessage,
    "import { readObjects, createWhiteboardEditService } from '../../whiteboard/index.js';",
  ],
  [
    'the room message decoder aliases a board client to the approved name',
    roomMessage,
    "import { createWhiteboardService as readObjects } from '../../whiteboard/index.js';",
  ],
  [
    'the room message decoder depends on whiteboard commands',
    roomMessage,
    "import type { EditObjectContentCommand } from '../../whiteboard/index.js';",
  ],
  [
    'room contracts import the whiteboard decoder at runtime',
    roomContracts,
    "import { readObjects } from '../whiteboard/scene-reader/index.js';",
  ],
  [
    'the room message decoder imports the whiteboard decoder privately',
    roomMessage,
    "import { readObjects } from '../../whiteboard/protocol/scene.js';",
  ],
  [
    'the room message decoder dynamically loads whiteboard data',
    roomMessage,
    "const data = import('../../whiteboard/scene-reader/index.js');",
  ],
  [
    'the room message decoder re-exports the whiteboard decoder',
    roomMessage,
    "export { readObjects } from '../../whiteboard/scene-reader/index.js';",
  ],
  [
    'the room message decoder depends on an unrelated data module',
    roomMessage,
    "import type { SharingService } from '../../sharing/index.js';",
  ],
  [
    'the thread entry connects to the MCP App SDK directly',
    mcpMain,
    `import { App } from '${mcpSdk}';`,
  ],
  [
    'the thread entry uses a private platform bridge',
    mcpMain,
    "import { connectMcpApp } from '../platform/mcp/bridge.js';",
  ],
  [
    'the thread entry mounts a page outside the existing StudioApp routes',
    mcpMain,
    "import { WhiteboardPage } from '../pages/whiteboard/index.js';",
  ],
  [
    'thread composition decodes a sharing wire message',
    mcpMain,
    `import { BoardSharingService } from '${sharingProtocol}';`,
  ],
  [
    'room data reaches the host platform',
    roomsData,
    "import { connectMcpApp } from '../../platform/mcp/index.js';",
  ],
  [
    'the browser adapter imports the host SDK',
    browserEntry,
    `import { OpenAIExtensions } from '${hostSdk}';`,
  ],
  [
    'the browser adapter imports the public MCP adapter',
    browserEntry,
    "import { connectMcpApp } from '../mcp/index.js';",
  ],
  [
    'the MCP adapter imports the public browser adapter',
    mcpAdapter,
    "import { downloadBoardFile } from '../browser/index.js';",
  ],
  [
    'the browser adapter accesses the remote host directly',
    browserEntry,
    'const host = window.openai;',
    'base/no-browser-io',
  ],
  [
    'the browser adapter aliases the host from a document window',
    browserEntry,
    'const { openai: host } = element.ownerDocument.defaultView;',
    'base/no-browser-io',
  ],
  [
    'a whiteboard surface reads the host object through its document',
    surface,
    'const host = node.ownerDocument.defaultView.openai;',
    'base/no-browser-io',
  ],
  [
    'the MCP adapter creates a browser SSE connection',
    mcpAdapter,
    'const source = new EventSource(path);',
    'no-restricted-globals',
  ],
  [
    'the MCP adapter deep-imports an SDK implementation',
    mcpAdapter,
    `import { App } from '${mcpSdk}/dist/src/app.js';`,
  ],
  [
    'the MCP public entry re-exports a host SDK type',
    mcpEntry,
    `export type { OpenAIModelContextHostState } from '${hostSdk}';`,
    boundary,
    'reexport',
  ],
  [
    'the MCP public entry re-exports an aliased host SDK type',
    mcpEntry,
    `import type { OpenAIModelContextHostState as HostState } from '${hostSdk}';\n\nexport type { HostState };`,
    boundary,
    'reexport',
  ],
  [
    'a workbench page mounts room presence',
    workbenchPage,
    "import { RoomPresenceSurface } from '../../surfaces/room-presence/index.js';",
  ],
  [
    'a workbench page mounts a whiteboard room timer',
    workbenchPage,
    "import { SharedTimerSurface } from '../../surfaces/shared-timer/index.js';",
  ],
  [
    'the whiteboard page imports private room presence',
    page,
    "import { RoomPresenceSurface } from '../../surfaces/room-presence/RoomPresenceSurface.js';",
  ],
  [
    'the editor imports room presence instead of accepting a slot',
    surface,
    "import { RoomPresenceSurface } from '../room-presence/index.js';",
  ],
  [
    'the timer reaches a private peer component',
    sharedTimer,
    "import { PeerTable } from '../room-presence/PeerTable.js';",
  ],
  [
    'room presence constructs a room service',
    roomPresence,
    "import { createBoardRoomService } from '../../data/rooms/index.js';",
  ],
  [
    'the timer constructs a room service',
    sharedTimer,
    "import { createBoardRoomService } from '../../data/rooms/index.js';",
  ],
  [
    'room presence uses an unrelated data port',
    roomPresence,
    "import type { WhiteboardService } from '../../data/whiteboard/index.js';",
  ],
  [
    'the editor directly consumes room data',
    surface,
    "import type { BoardRoomService } from '../../data/rooms/index.js';",
  ],
  [
    'the timer decodes generated room messages directly',
    sharedTimer,
    `import { BoardRoomService } from '${roomProtocol}';`,
  ],
  [
    'sharing data decodes room messages instead of its own protocol',
    sharingData,
    `import { BoardRoomService } from '${roomProtocol}';`,
  ],
  [
    'room data imports the browser event connection',
    roomsData,
    "import { openRoomEvents } from '../../platform/browser/index.js';",
  ],
  [
    'a platform module outside the browser opens a browser event connection',
    'src/platform/transport/room-events.ts',
    'const source = new EventSource(path);',
    'no-restricted-globals',
  ],
  [
    'room data opens its own event connection',
    roomsData,
    'const source = new EventSource(path);',
    'no-restricted-globals',
  ],
  [
    'room presence opens its own event connection',
    roomPresence,
    'const source = new EventSource(path);',
    'no-restricted-globals',
  ],
  [
    'the timer aliases the browser event constructor',
    sharedTimer,
    'const { EventSource: Events } = element.ownerDocument.defaultView;',
    'base/no-browser-io',
  ],
  [
    'viewing opens a browser event connection',
    viewer,
    'const source = new window.EventSource(path);',
    'base/no-browser-io',
  ],
  [
    'editing reads the browser room URL',
    surface,
    'const room = node.ownerDocument.defaultView.location.href;',
    'base/no-browser-io',
  ],
  [
    'a workbench page mounts the board sharing surface',
    workbenchPage,
    "import { BoardSharingSurface } from '../../surfaces/board-sharing/index.js';",
  ],
  [
    'the whiteboard editor imports the sharing surface instead of accepting a slot',
    surface,
    "import { BoardSharingSurface } from '../board-sharing/index.js';",
  ],
  [
    'a whiteboard page mounts the guest access gate',
    page,
    "import { GuestJoinSurface } from '../../surfaces/guest-join/index.js';",
  ],
  [
    'the shell reaches a private guest access implementation',
    appShell,
    "import { GuestJoinSurface } from '../../surfaces/guest-join/GuestJoinSurface.js';",
  ],
  [
    'a shell notice mounts the guest access gate',
    operationNotice,
    "import { GuestJoinSurface } from '../../../surfaces/guest-join/index.js';",
  ],
  [
    'the shell constructs the sharing service',
    appShell,
    "import { createBoardSharingService } from '../../data/sharing/index.js';",
  ],
  [
    'sharing constructs its own service',
    sharing,
    "import { createBoardSharingService } from '../../data/sharing/index.js';",
  ],
  [
    'guest access constructs its own service',
    guestJoin,
    "import { createBoardSharingService } from '../../data/sharing/index.js';",
  ],
  [
    'sharing uses an unrelated data contract',
    sharing,
    "import type { BoardCatalogService } from '../../data/catalog/index.js';",
  ],
  [
    'a guest access surface reads the internal sharing client',
    guestJoin,
    "import type { GuestAccess } from '../../data/sharing/client.js';",
  ],
  [
    'sharing reaches the private guest access component',
    sharing,
    "import { GuestJoinSurface } from '../guest-join/GuestJoinSurface.js';",
  ],
  [
    'guest access reaches the private sharing component',
    guestJoin,
    "import { BoardSharingSurface } from '../board-sharing/BoardSharingSurface.js';",
  ],
  [
    'sharing imports the generated sharing protocol',
    sharing,
    `import type { SharingState } from '${sharingProtocol}';`,
  ],
  [
    'another data module decodes the sharing protocol',
    catalog,
    `import { BoardSharingService } from '${sharingProtocol}';`,
  ],
  [
    'guest access imports the browser platform',
    guestJoin,
    "import { readHostLocation } from '../../platform/browser/index.js';",
  ],
  [
    'sharing imports the Codex host',
    sharing,
    "import { App } from '@modelcontextprotocol/ext-apps';",
  ],
  [
    'sharing imports a private Canvas module',
    sharing,
    "import type { Bounds } from '../../ui/domain/canvas/scene/index.js';",
  ],
  [
    'guest access reads credentials from the document',
    guestJoin,
    'const credentials = document.cookie;',
    'base/no-browser-io',
  ],
  [
    'sharing reads the clipboard directly',
    sharing,
    'const copy = navigator.clipboard.writeText(url);',
    'base/no-browser-io',
  ],
  ...['location.href', 'URL', 'documentURI', 'baseURI', 'referrer'].map((field) => [
    'guest access obtains a browser URL from document.' + field,
    guestJoin,
    'const source = document.' + field + ';',
    'base/no-browser-io',
  ]),
  [
    'guest access obtains the navigation URL from a global',
    guestJoin,
    'const source = location.href;',
    'base/no-browser-io',
  ],
  [
    'guest access destructures a browser Location alias',
    guestJoin,
    'const current = location;\n\nconst { href } = current;',
    'base/no-browser-io',
  ],
  [
    'an AppMock bypasses the public guest access entry',
    support,
    "import { GuestJoinSurface } from '../../src/surfaces/guest-join/GuestJoinSurface.js';",
  ],
  [
    'the workbench card owns the copy protocol',
    workbenchCard,
    `import { BoardCatalogService } from '${catalogProtocol}';`,
  ],
  [
    'the workbench copy hook makes its own request',
    workbenchCopy,
    'const response = fetch(path);',
    'no-restricted-globals',
  ],
  [
    'the workbench card stores copy state directly',
    workbenchCard,
    'window.localStorage.setItem(key, value);',
    'base/no-browser-io',
  ],
  [
    'the workbench copy hook imports the private implementation of its port',
    workbenchCopy,
    "import type { CatalogCopyService } from '../../data/catalog/copy-protocol.js';",
  ],
  [
    'the workbench copy hook creates a catalog copy client',
    workbenchCopy,
    "import { createCatalogCopyService } from '../../data/catalog/index.js';",
  ],
  [
    'the tag editor uses the public color but constructs a catalog client',
    workbenchTags,
    "import { defaultCatalogTagColor, createBoardCatalogService } from '../../data/catalog/index.js';",
  ],
  [
    'the tag editor bypasses the public color export',
    workbenchTags,
    "import { defaultCatalogTagColor } from '../../data/catalog/contracts.js';",
  ],
  [
    'the tag editor with the public color performs direct I/O',
    workbenchTags,
    "import { defaultCatalogTagColor } from '../../data/catalog/index.js';\nconst response = fetch(path);",
    'no-restricted-globals',
  ],
  [
    'the workbench card loads the catalog client dynamically',
    workbenchCard,
    "const client = import('../../data/catalog/index.js');",
  ],
  [
    'the workbench mount constructs a copy client alongside its directory',
    workbenchMount,
    "import { createCatalogDirectory, createCatalogCopyService } from '../../data/catalog/index.js';",
  ],
  [
    'editor content constructs its own edit client',
    editorContent,
    "import { createWhiteboardEditService } from '../../data/whiteboard/index.js';",
  ],
  [
    'editor content dynamically loads edit data',
    editorContent,
    "const service = import('../../data/whiteboard/index.js');",
  ],
  [
    'editor content creates an independent board session',
    editorContent,
    "import { createWhiteboardSession } from '../../data/whiteboard/index.js';",
  ],
  [
    'the editor view constructs a session outside the session module',
    editorMount,
    "import { createWhiteboardSession } from '../../data/whiteboard/index.js';",
  ],
  [
    'the history view constructs a session outside the session module',
    historyMount,
    "import { createWhiteboardSession } from '../../data/whiteboard/index.js';",
  ],
  [
    'a neighboring editor directory constructs a board session',
    'src/surfaces/whiteboard-editor/session-extra/reader.ts',
    "import { createWhiteboardSession } from '../../../data/whiteboard/index.js';",
  ],
  [
    'another Surface session directory constructs an editor session',
    'src/surfaces/whiteboard-history/session/reader.ts',
    "import { createWhiteboardSession } from '../../../data/whiteboard/index.js';",
  ],
  [
    'another Surface imports the private editor session module',
    history,
    "import { useWhiteboardSession } from '../whiteboard-editor/session/use-whiteboard-session.js';",
  ],
  [
    'the editor session module imports an edit client alongside the session factory',
    editorSession,
    "import { createWhiteboardSession, createWhiteboardEditService } from '../../../data/whiteboard/index.js';",
  ],
  [
    'the editor session module imports the private session implementation',
    editorSession,
    "import { createWhiteboardSession } from '../../../data/whiteboard/session.js';",
  ],
  [
    'the editor session module loads data dynamically',
    editorSession,
    "const service = import('../../../data/whiteboard/index.js');",
  ],
  [
    'editor command imports a private edit data type',
    editorCommand,
    "import type { EditObjectContentOperation } from '../../data/whiteboard/edits-types.js';",
  ],
  [
    'editor command imports the generated edit request',
    editorCommand,
    `import type { EditObjectContentRequest } from '${editsProtocol}';`,
  ],
  [
    'a workbench page importing the whiteboard history surface',
    workbenchPage,
    "import { History } from '../../surfaces/whiteboard-history/index.js';",
  ],
  [
    'a workbench page importing the whiteboard feedback surface',
    workbenchPage,
    "import { Feedback } from '../../surfaces/whiteboard-feedback/index.js';",
  ],
  [
    'a workbench page importing the whiteboard media surface',
    workbenchPage,
    "import { Media } from '../../surfaces/whiteboard-media/index.js';",
  ],
  [
    'the whiteboard page reaches a private history component',
    page,
    "import { History } from '../../surfaces/whiteboard-history/HistoryPanel.js';",
  ],
  [
    'history constructs its own board service',
    history,
    "import { createBoardHistory } from '../../data/whiteboard/index.js';",
  ],
  [
    'history reads author fields from the public view data instead of the generated protocol',
    'src/surfaces/whiteboard-history/HistoryRecord.tsx',
    `import type { BoardVersionSummary } from '${historyProtocol}';`,
  ],
  [
    'feedback constructs its own service',
    feedback,
    "import { createFeedbackService } from '../../data/feedback/index.js';",
  ],
  [
    'media constructs its own edit service',
    media,
    "import { createBoardEditService } from '../../data/whiteboard/index.js';",
  ],
  [
    'feedback reaches an unrelated data port',
    feedback,
    "import type { BoardEditService } from '../../data/whiteboard/index.js';",
  ],
  [
    'history reaches a feedback data port',
    history,
    "import type { FeedbackClient } from '../../data/feedback/index.js';",
  ],
  [
    'media reaches a private transport type',
    media,
    "type Upload = import('../../data/whiteboard/media.js').Upload;",
  ],
  [
    'the whiteboard editor imports the feedback surface',
    surface,
    "import { Feedback } from '../whiteboard-feedback/index.js';",
  ],
  [
    'the whiteboard history uses the generated history protocol',
    history,
    `import type { ListVersionsRequest } from '${historyProtocol}';`,
  ],
  [
    'the feedback surface uses the generated feedback protocol',
    feedback,
    `import { FeedbackService } from '${feedbackProtocol}';`,
  ],
  [
    'the feedback pin cluster constructs its own service',
    feedbackPinCluster,
    "import { createFeedbackService } from '../../data/feedback/index.js';",
  ],
  [
    'the feedback pin cluster reads from the platform',
    feedbackPinCluster,
    "import { post } from '../../platform/browser/index.js';",
  ],
  [
    'the media surface uses the generated editing protocol',
    media,
    `import { BoardEditService } from '${editsProtocol}';`,
  ],
  [
    'the canvas uses the generated editing protocol',
    'src/ui/domain/canvas/Canvas.tsx',
    `import type { BoardEditReceipt } from '${editsProtocol}';`,
  ],
  [
    'the browser platform decodes the generated editing protocol',
    platform,
    `import { BoardEditService } from '${editsProtocol}';`,
  ],
  [
    'whiteboard data uses the generated feedback protocol',
    data,
    `import { FeedbackService } from '${feedbackProtocol}';`,
  ],
  [
    'feedback data uses the generated history protocol',
    feedbackData,
    `import { WhiteboardHistoryService } from '${historyProtocol}';`,
  ],
  [
    'an object component test imports the feedback wire schema',
    'tests/component/FeedbackPanel.test.tsx',
    `import { FeedbackService } from '${feedbackProtocol}';`,
  ],
  [
    'an integration test bypasses the feedback surface entry',
    integration,
    "import { FeedbackPanel } from '../../src/surfaces/whiteboard-feedback/FeedbackPanel.js';",
  ],
  [
    'media reads selected file bytes directly',
    media,
    'declare const file: File;\n\nconst bytes = await file.arrayBuffer();',
    'base/no-file-reads',
  ],
  [
    'media aliases selected file reads',
    media,
    'declare const file: File;\n\nconst { text: read } = file;',
    'base/no-file-reads',
  ],
  [
    'media captures the selected file byte reader',
    media,
    'declare const file: File;\n\nconst read = file.arrayBuffer;',
    'base/no-file-reads',
  ],
  [
    'feedback reads selected file bytes directly',
    feedback,
    'declare const file: File;\n\nconst bytes = await file.arrayBuffer();',
    'base/no-file-reads',
  ],
  [
    'feedback reads selected file text directly',
    feedback,
    'declare const file: File;\n\nconst text = await file.text();',
    'base/no-file-reads',
  ],
  [
    'a new Surface reads selected Blob bytes through a literal key',
    newSurface,
    "declare const blob: Blob;\n\nconst bytes = await blob['bytes']();",
    'base/no-file-reads',
  ],
  [
    'a new Surface opens a selected file stream',
    newSurface,
    'declare const file: File;\n\nconst source = file?.stream();',
    'base/no-file-reads',
  ],
  [
    'feedback reads selected file text through a native Response',
    feedback,
    'const text = await new Response(file).text();',
    'no-restricted-globals',
  ],
  [
    'feedback accesses the native Response body as a stream',
    feedback,
    'const body = new Response(file).body;',
    'no-restricted-globals',
  ],
  [
    'a new Surface aliases selected file byte reads',
    newSurface,
    "declare const file: File;\n\nconst { ['arrayBuffer']: read } = file;",
    'base/no-file-reads',
  ],
  [
    'the canvas uses a browser file reader',
    'src/ui/domain/canvas/Canvas.tsx',
    'const reader = new FileReader();',
    'no-restricted-globals',
  ],
  [
    'media allocates a browser preview URL',
    media,
    'const url = URL.createObjectURL(image);',
    'base/no-browser-io',
  ],
  [
    'a canvas object aliases browser preview URL cleanup',
    'src/ui/domain/objects/media/MediaObject.tsx',
    'const { revokeObjectURL: revoke } = URL;',
    'base/no-browser-io',
  ],
  [
    'the viewing surface reaches the whiteboard write service',
    viewer,
    "import { createWhiteboardService } from '../../data/whiteboard/index.js';",
  ],
  [
    'the export surface constructs its own board service',
    exportPanel,
    "import { createWhiteboardExportService } from '../../data/whiteboard/index.js';",
  ],
  [
    'the export surface reaches browser download internals',
    exportPanel,
    "import { downloadBoardFile } from '../../platform/browser/index.js';",
  ],
  [
    'the viewing surface reaches a private canvas handler',
    viewer,
    "import { useCanvasInput } from '../../ui/domain/canvas/canvas-input.js';",
  ],
  [
    'the viewing surface reaches the export surface',
    viewer,
    "import { WhiteboardExportSurface } from '../whiteboard-export/index.js';",
  ],
  [
    'Recycle Bin decodes the generated catalogue protocol',
    recycleBin,
    `import { BoardCatalogService } from '${catalogProtocol}';`,
  ],
  [
    'Recycle Bin imports private parts of the catalogue transport',
    recycleBin,
    "import { purgeBoards } from '../../data/catalog/lifecycle-protocol.js';",
  ],
  [
    'Recycle Bin constructs its own catalogue service',
    recycleBin,
    "import { createCatalogManagementService } from '../../data/catalog/index.js';",
  ],
  [
    'Recycle Bin imports an unrelated data contract',
    recycleBin,
    "import type { BoardFeedbackService } from '../../data/feedback/index.js';",
  ],
  [
    'a new Surface imports an undeclared data factory',
    newSurface,
    "import { createBoardFeedbackService } from '../../data/feedback/index.js';",
  ],
  [
    'a new Surface dynamically loads undeclared data',
    newSurface,
    "const client = import('../../data/feedback/index.js');",
  ],
  [
    'a new Surface republishes an undeclared data type',
    newSurface,
    "export type { BoardFeedbackService } from '../../data/feedback/index.js';",
  ],
  [
    'Recycle Bin reaches the Workbench Surface',
    recycleBin,
    "import { WorkbenchSurface } from '../workbench/index.js';",
  ],
  [
    'Recycle Bin replaces confirmation with a host dialog',
    recycleBin,
    "window.confirm('Permanently delete this board?');",
    'no-restricted-globals',
  ],
  [
    'a Shell notice that reaches a business Surface',
    operationNotice,
    "import { WorkbenchSurface } from '../../../surfaces/workbench/index.js';",
  ],
  [
    'a Shell notice that reaches the archive data service',
    operationNotice,
    "import { createArchiveImportService } from '../../../data/archive-import/index.js';",
  ],
  [
    'a Shell notice that reaches the browser platform',
    operationNotice,
    "import { postArchive } from '../../../platform/browser/index.js';",
  ],
  [
    'a Shell notice that imports a private base file',
    operationNotice,
    "import { OperationNotice } from '../../../ui/base/OperationNotice/OperationNotice.js';",
  ],
  [
    'App code outside the Shell that imports a base control',
    'src/app/StudioApp.tsx',
    "import { OperationNotice } from '../ui/base/index.js';",
  ],
  [
    'App code that reaches inside the Shell',
    'src/app/StudioApp.tsx',
    "import { OperationNoticeSlot } from './shell/operation-notice/OperationNoticeSlot.js';",
  ],
  ['an unclassified archive file outside its module', 'src/data/archive-import.ts', 'export {};'],
  [
    'Workbench Surface reads a sibling whiteboard Surface',
    workbench,
    "import { WhiteboardEditorSurface } from '../whiteboard-editor/index.js';",
  ],
  [
    'archive workflow reads a private data type',
    archiveWorkflow,
    "type Archive = import('../../../data/archive-import/client.js').ArchiveClient;",
  ],
  [
    'Workbench bypasses the data port to upload',
    workbench,
    "import { postArchive } from '../../platform/browser/index.js';",
  ],
  [
    'archive workflow opens a network request',
    archiveWorkflow,
    'const sent = fetch(path);',
    'no-restricted-globals',
  ],
  [
    'Workbench opens a file reader',
    workbench,
    'const reader = new FileReader();',
    'no-restricted-globals',
  ],
  [
    'Workbench reads a ZIP into memory',
    workbench,
    'declare const file: File;\n\nconst bytes = file.arrayBuffer();',
    'base/no-file-reads',
  ],
  [
    'archive workflow reads a ZIP into memory',
    archiveWorkflow,
    'declare const file: File;\n\nconst bytes = file.arrayBuffer();',
    'base/no-file-reads',
  ],
  [
    'archive data extracts a file stream method',
    archiveData,
    'declare const file: File;\n\nconst { stream: read } = file;',
    'base/no-file-reads',
  ],
  [
    'archive data reads ZIP bytes through a computed property',
    archiveData,
    "declare const file: File;\n\nconst pending = file['bytes']();",
    'base/no-file-reads',
  ],
  [
    'archive workflow decodes generated receipts',
    archiveWorkflow,
    `import type { ImportReceipt } from '${archiveProtocol}';`,
  ],
  [
    'catalog imports an archive receipt codec',
    catalog,
    `import { ArchiveImportService } from '${archiveProtocol}';`,
  ],
  [
    'archive data imports a catalog codec',
    archiveData,
    `import { BoardCatalogService } from '${catalogProtocol}';`,
  ],
  [
    'platform decodes generated archive receipts',
    platform,
    `import { ArchiveImportService } from '${archiveProtocol}';`,
  ],
  [
    'archive data imports an internal generated archive module',
    archiveData,
    `import { ArchiveImportService } from '${archiveProtocol}/private';`,
  ],
  [
    'Shell notice mounts its own portal',
    operationNotice,
    "import { createPortal } from 'react-dom';",
  ],
  [
    'archive AppMock replaces the real application',
    'tests/integration/archive-import.test.tsx',
    "import { vi as runner } from 'vitest';\n\nrunner.mock('../../src/app/index.js');",
    'no-restricted-syntax',
  ],
  ['icons in catalog data', catalog, "import { Search } from 'lucide-react';"],
  ['icons in the browser platform', platform, "import { Search } from 'lucide-react';"],
  ['icons in the Workbench page', workbenchPage, "import { Search } from 'lucide-react';"],
  [
    'icon API in another Surface',
    'src/surfaces/archive/Archive.tsx',
    "import { Search } from 'lucide-react';",
  ],
  ['an unclassified workbench catalog leaf', 'src/data/catalog.ts', 'export {};'],
  [
    'workbench page reaches a private Surface',
    workbenchPage,
    "import { Workbench } from '../../surfaces/workbench/Workbench.js';",
  ],
  [
    'workbench Surface bypasses the catalog data entry',
    workbench,
    "type Catalog = import('../../data/catalog/client.js').CatalogClient;",
  ],
  [
    'workbench imports a generated catalog request',
    workbench,
    `import type { ListBoardsRequest } from '${catalogProtocol}';`,
  ],
  [
    'catalog data imports an internal generated module',
    catalog,
    `import { BoardCatalogService } from '${catalogProtocol}/index';`,
  ],
  [
    'catalog codec in the whiteboard module',
    data,
    `import { BoardCatalogService } from '${catalogProtocol}';`,
  ],
  ['whiteboard codec in catalog data', catalog, `import { WhiteboardService } from '${protocol}';`],
  [
    'catalog codec in the browser platform',
    platform,
    `import { BoardCatalogService } from '${catalogProtocol}';`,
  ],
  [
    'direct catalog network call from Workbench',
    workbench,
    'const response = fetch(url);',
    'no-restricted-globals',
  ],
  [
    'direct catalog network call from data',
    catalog,
    'const response = fetch(url);',
    'no-restricted-globals',
  ],
  ['a portal outside Workbench', surface, "import { createPortal } from 'react-dom';"],
  ['a portal in the Workbench page', workbenchPage, "import { createPortal } from 'react-dom';"],
  ['a portal in the note list owner', feedback, "import { createPortal } from 'react-dom';"],
  [
    'a portal outside the suggestions layout',
    'src/surfaces/board-suggestions/SuggestionCard.tsx',
    "import { createPortal } from 'react-dom';",
  ],
  [
    'an extra React DOM method in the suggestions layout',
    suggestions,
    "import { createPortal, flushSync } from 'react-dom';",
  ],
  ['a React DOM namespace in Workbench', workbench, "import * as renderer from 'react-dom';"],
  [
    'mixed portal and React DOM runtime imports',
    workbench,
    "import { createPortal, flushSync } from 'react-dom';",
  ],
  [
    'an independent React mount in Workbench',
    workbench,
    "import { createRoot } from 'react-dom/client';",
  ],
  ['unclassified source', 'src/other/module.ts', 'export const value = 1;'],
  ['file outside a Surface module', 'src/surfaces/Editor.tsx', 'export const value = 1;'],
  [
    'private Surface import from a page',
    page,
    "import { WhiteboardEditor } from '../../surfaces/whiteboard-editor/Editor.js';",
  ],
  [
    'private data type import',
    surface,
    "import type { WhiteboardClient } from '../../data/whiteboard/client.js';",
  ],
  [
    'private data type reference',
    surface,
    "type Client = import('../../data/whiteboard/client.js').WhiteboardClient;",
  ],
  [
    'dynamic private data import',
    surface,
    "const client = import('../../data/whiteboard/client.js');",
  ],
  ['computed import', surface, 'const client = import(moduleName);'],
  [
    'dynamic import with a resource query',
    surface,
    "const client = import('../../data/whiteboard/index.js?raw');",
  ],
  [
    'self-package deep import',
    surface,
    "import { createProjection } from '@codexworkbench/luming-studio-ii-web/src/data/whiteboard/client.js';",
  ],
  [
    'application skips the page',
    'src/app/main.tsx',
    "import { WhiteboardEditor } from '../surfaces/whiteboard-editor/index.js';",
  ],
  [
    'page creates the data client',
    page,
    "import { createClient } from '../../data/whiteboard/index.js';",
  ],
  ['Surface imports another Surface', surface, "import { Archive } from '../archive/index.js';"],
  [
    'Surface calls browser transport',
    surface,
    "import { createTransport } from '../../platform/transport/index.js';",
  ],
  ['Surface imports generated messages', surface, `import type { Board } from '${protocol}';`],
  ['platform imports a codec', platform, "import { fromBinary } from '@bufbuild/protobuf';"],
  [
    'data imports an internal protocol subpath',
    data,
    "import type { Board } from '@codexworkbench/luming-studio-ii-contracts/src/whiteboard.js';",
  ],
  ['data imports React', data, "import { useEffect } from 'react';"],
  [
    'data depends on Canvas',
    data,
    "import type { CanvasScene } from '../../ui/domain/canvas/index.js';",
  ],
  [
    'data constructs browser transport',
    data,
    "import { createTransport } from '../../platform/transport/index.js';",
  ],
  [
    'platform depends on data',
    platform,
    "import type { WhiteboardClient } from '../../data/whiteboard/index.js';",
  ],
  [
    'UI depends on a Surface',
    'src/ui/domain/canvas/Canvas.tsx',
    "import type { EditorProps } from '../../../surfaces/whiteboard-editor/index.js';",
  ],
  [
    'Surface re-exports a lower layer runtime API',
    surfaceEntry,
    "export { createClient } from '../../data/whiteboard/index.js';",
  ],
  [
    'private Surface module passes through a lower layer runtime API',
    surface,
    "export { createClient } from '../../data/whiteboard/index.js';",
  ],
  [
    'Surface republishes an imported runtime API under an alias',
    surfaceEntry,
    "import { createClient as client } from '../../data/whiteboard/index.js';\n\nexport { client as openBoard };",
  ],
  ['wildcard export from Surface entry', surfaceEntry, "export * from './Editor.js';"],
  ['direct fetch from Surface', surface, 'fetch(request);', 'no-restricted-globals'],
  [
    'destructured fetch from an owner document window',
    surface,
    'const { fetch: request } = element.ownerDocument.defaultView;',
    'base/no-browser-io',
  ],
  ['browser storage from data', data, 'localStorage.getItem(key);', 'no-restricted-globals'],
  ['command id generation from Surface', surface, 'crypto.randomUUID();', 'no-restricted-globals'],
  [
    'private application reference in AppMock',
    support,
    "import { mount } from '../../src/app/main.js';",
  ],
  [
    'private data reference in integration test',
    integration,
    "import { createClient } from '../../src/data/whiteboard/client.js';",
  ],
  [
    'integration uses a lower test runner as a double',
    integration,
    "import { editor } from '../unit/editor.js';",
  ],
  [
    'support renames the Vitest module replacement API',
    support,
    "import { vi as runner } from 'vitest';\n\nrunner.mock(source, factory);",
    'no-restricted-syntax',
  ],
  [
    'integration replaces a module through computed method syntax',
    integration,
    "runner['mock'](source, factory);",
    'no-restricted-syntax',
  ],
  [
    'integration skips an assertion case',
    integration,
    "import { test as verify } from 'vitest';\n\nverify.skip('missing acknowledgement', run);",
    'base/test-contract',
  ],
];

const rejectedPages = [
  [
    'guest access registered as its own page',
    routes,
    "import { GuestJoinPage } from '../pages/guest-join/index.js';\n" +
      actualPages.replace(
        'workbench: WorkbenchPage',
        "workbench: WorkbenchPage, 'guest-join': GuestJoinPage",
      ),
    'pageRegistry',
  ],
  [
    'an unregistered Page module without imports',
    'src/pages/archive-import/ArchiveImportNoticePage.tsx',
    'export const ArchiveImportNoticePage = () => null;',
    'pageRegistration',
  ],
  [
    'an App import targeting an unregistered Page',
    'src/app/StudioApp.tsx',
    "import { ArchiveImportNoticePage } from '../pages/archive-import/index.js';",
    'pageRegistration',
  ],
  [
    'a registered Page mounted outside the route registry',
    'src/app/WhiteboardApp.tsx',
    "import { WhiteboardPage } from '../pages/whiteboard/index.js';",
    'pageWiring',
  ],
  [
    'a page key referring to a different directory',
    routes,
    actualPages.replace('workbench: WorkbenchPage', "'recycle-bin': WorkbenchPage"),
    'pageRegistry',
  ],
  [
    'an imported component omitted from the route table',
    routes,
    actualPages.replace(/export const studioPages.*/u, 'export const studioPages = {};'),
    'pageRegistry',
  ],
];

for (const [title, filePath, text, messageId] of rejectedPages) {
  test('rejects ' + title, async () => {
    const [result] = await eslint.lintText(text, { filePath });

    assert.ok(
      result.messages.some(
        (message) => message.ruleId === boundary && message.messageId === messageId,
      ),
      JSON.stringify(result.messages),
    );
  });
}

for (const [title, filePath, text, rule = boundary, messageId] of rejected) {
  test('rejects ' + title, async () => {
    const [result] = await eslint.lintText(text, { filePath });

    assert.ok(
      result.messages.some(
        (report) => report.ruleId === rule && (!messageId || report.messageId === messageId),
      ),
      JSON.stringify(result.messages),
    );
  });
}

for (const [filePath, text] of accepted) {
  test('accepts declared frontend references in ' + filePath, async () => {
    const [result] = await eslint.lintText(text, { filePath });

    assert.deepEqual(result.messages, []);
  });
}
