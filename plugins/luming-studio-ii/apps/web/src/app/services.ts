import { createArchiveImportService } from '../data/archive-import/index.js';
import {
  createBoardCatalogService,
  createCatalogManagementService,
} from '../data/catalog/index.js';
import { createDocumentService } from '../data/documents/index.js';
import { createBoardFeedbackService } from '../data/feedback/index.js';
import { createHtmlPageService } from '../data/html-pages/index.js';
import { createBoardRoomService, createBoardRoomSession } from '../data/rooms/index.js';
import { createBoardSharingService } from '../data/sharing/index.js';
import { createWhiteboardExportService } from '../data/whiteboard/index.js';
import { createWorkbookService } from '../data/workbooks/index.js';
import {
  boardRoomClock,
  copyShareLink,
  downloadBoardFile,
  observeBoardRoomVisibility,
  prepareBoardImage,
  prepareBoardVideo,
  prepareSvgPreview,
  readCanvasClipboard,
  readDocumentImageFile,
  readDocumentRasterImage,
  renderBrowserVectorExport,
} from '../platform/browser/index.js';

type Post = Parameters<typeof createBoardRoomService>[0];

export function createLibraryServices(
  post: Post,
  upload: Parameters<typeof createArchiveImportService>[0],
  readAsset: Parameters<typeof createHtmlPageService>[1],
) {
  return {
    catalog: createBoardCatalogService(post, observeBoardRoomVisibility),
    catalogManagement: createCatalogManagementService(post),
    htmlPages: createHtmlPageService(post, readAsset),
    workbooks: createWorkbookService(post),
    documents: createDocumentService(post),
    archiveImport: createArchiveImportService(upload, post),
    copyShareLink,
    downloadObjectFile: downloadBoardFile,
    clipboard: { writeText: copyShareLink, readText: readCanvasClipboard },
    prepareSvgPreview,
    readDocumentImageFile,
    readDocumentRasterImage,
    prepareImage: prepareBoardImage,
    prepareVideo: prepareBoardVideo,
  };
}

export function createBoardServices(
  post: Post,
  events: Parameters<typeof createBoardRoomService>[1],
  createCommandId: () => string,
  observation?: 'snapshot',
) {
  const service = createBoardRoomService(post, events);
  return {
    feedbackService: createBoardFeedbackService(post),
    sharingService: createBoardSharingService(post),
    exportBoard: createWhiteboardExportService(post, renderBrowserVectorExport),
    createRoomSession: (boardId: string) =>
      createBoardRoomSession({
        boardId,
        viewId: createCommandId(),
        service,
        clock: boardRoomClock,
        visibility: observeBoardRoomVisibility,
        observation,
      }),
  };
}
