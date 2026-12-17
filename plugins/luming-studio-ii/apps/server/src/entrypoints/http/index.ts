import {
  createServer,
  type IncomingMessage,
  type RequestListener,
  type Server,
  type ServerResponse,
} from 'node:http';
import { BoardAgentWriteService } from '@codexworkbench/luming-studio-ii-contracts/agent-write/service';
import { BoardArchiveService } from '@codexworkbench/luming-studio-ii-contracts/archives/service';
import { BoardCatalogService } from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import { DocumentService } from '@codexworkbench/luming-studio-ii-contracts/documents/service';
import { BoardRoomService } from '@codexworkbench/luming-studio-ii-contracts/rooms/service';
import { BoardSuggestionService } from '@codexworkbench/luming-studio-ii-contracts/suggestions/service';
import { BoardEditService } from '@codexworkbench/luming-studio-ii-contracts/whiteboard/edits';
import { WorkbookService } from '@codexworkbench/luming-studio-ii-contracts/workbooks/service';
import {
  ArchiveRequestError,
  BoardAssetAccessError,
  MAX_BOARD_ASSET_IMPORT_BYTES,
  type ArchiveImportApplication,
} from '../../modules/archives/application/index.js';
import {
  isCatalogLibraryError,
  CatalogQueryError,
  type CatalogApplication,
  type CatalogChangeEvents,
} from '../../modules/catalog/application/index.js';
import {
  FeedbackAccessError,
  FeedbackQueryError,
  FeedbackThreadNotFoundError,
  type FeedbackApplication,
} from '../../modules/feedback/application/index.js';
import {
  maxDocumentBytes,
  type DocumentApplication,
} from '../../modules/documents/application/index.js';
import type { WorkbookApplication } from '../../modules/workbooks/application/index.js';
import type { HtmlPageApplication } from '../../modules/html-pages/application/index.js';
import {
  RoomAccessError,
  RoomCapacityError,
  RoomInputError,
  type RoomsApplication,
} from '../../modules/rooms/application/index.js';
import {
  type BoardAgentWriteApplication,
  BoardSuggestionError,
  WhiteboardAccessError,
  type BoardEditorApplication,
  type BoardHistoryApplication,
  type BoardSuggestionApplication,
  type WhiteboardApplication,
} from '../../modules/whiteboard/application/index.js';
import { SharingAccessError } from '../../modules/sharing/application/index.js';
import { createAgentBoardWriteRoutes } from './agent-board-write.js';
import {
  archiveRoute,
  createArchiveReceiptRoute,
  createBoardAssetRoutes,
} from './archive-routes.js';
import { catalogChangeWaitPath, serveCatalogChangeWait } from './catalog-change-wait.js';
import { createCatalogRoutes } from './catalog-routes.js';
import type { CatalogWorkbookPreviewReader } from './catalog-folder-routes.js';
import { createDocumentImageRoute } from './document-image-route.js';
import { createBoardEditRoutes } from './edit-routes.js';
import { createFeedbackRoutes, isAgentFeedbackRequest } from './feedback-routes.js';
import { createBoardHistoryRoutes } from './history-routes.js';
import {
  allowsGuestOrigin,
  guestAccessForPath,
  handleGuestInvitation,
  isGuestInvitationPath,
  resolveGuestActor,
  type GuestHttpOptions,
} from './guest-sharing.js';
import { createDocumentRoutes } from './document-routes.js';
import { createWorkbookRoutes } from './workbook-routes.js';
import { createHtmlPageRoutes } from './html-page-routes.js';
import { createMcpPanelViewRoutes } from './mcp-panel-view.js';
import { HttpRequestError, mediaType, readBody } from './request.js';
import { protobufContentType, sendProtobuf, sendStatus } from './response.js';
import { createRoomEventStreamRoute, roomEventStreamPath } from './room-event-stream.js';
import { roomEventWaitPath, serveRoomEventWait } from './room-event-wait.js';
import { createRoomRoutes, roomEventPath, serveRoomEvents } from './room-routes.js';
import { createWhiteboardRoutes } from './routes.js';
import { createSharingRoutes, type SharingRoutesOptions } from './share-routes.js';
import { createBoardSuggestionRoutes } from './suggestion-routes.js';
import { methodPath, type HttpActor, type ProtobufRoute } from './unary-route.js';
import { createVideoEditRoute } from './video-edits.js';

export type { GuestHttpOptions } from './guest-sharing.js';
export { createGuestWeb } from './guest-web.js';
export { decodeBoardSuggestionEdit } from './suggestion-routes.js';

interface WhiteboardHttpOptions {
  readonly editor: BoardEditorApplication;
  readonly history: BoardHistoryApplication;
  readonly feedback: FeedbackApplication;
  readonly rooms: RoomsApplication;
  readonly agentBoardWrite: BoardAgentWriteApplication;
  readonly suggestions: BoardSuggestionApplication;
  readonly digest: (value: Uint8Array) => string;
  readonly application: WhiteboardApplication;
  readonly catalogApplication: CatalogApplication;
  readonly catalogChanges: CatalogChangeEvents;
  readonly htmlPageApplication: HtmlPageApplication;
  readonly workbookApplication: WorkbookApplication;
  readonly documentApplication: DocumentApplication;
  readonly readWorkbookCardPreviews: CatalogWorkbookPreviewReader;
  readonly archiveApplication: ArchiveImportApplication;
  readonly sharing: SharingRoutesOptions;
  readonly resolveActor: (request: IncomingMessage) => HttpActor | undefined;
  readonly onError: (error: unknown) => void;
  readonly serviceLifecycle?: (
    request: IncomingMessage,
    response: ServerResponse,
    guest: boolean,
    run: () => Promise<void>,
  ) => Promise<void>;
}

interface Routes {
  readonly unary: ReadonlyMap<string, ProtobufRoute>;
  readonly roomStream: ReturnType<typeof createRoomEventStreamRoute>;
}

const workbookLimit = 8 * 1024 * 1024 + 64 * 1024;
const documentLimit = maxDocumentBytes + 64 * 1024;
const mediaLimit = 20 * 1024 * 1024 + 32 * 1024;
const writeLimit = 256 * 1024;
const requestLimits = new Map([
  [methodPath(WorkbookService.method.createWorkbook), workbookLimit],
  [methodPath(WorkbookService.method.updateWorkbook), workbookLimit],
  [methodPath(DocumentService.method.createDocument), documentLimit],
  [methodPath(DocumentService.method.updateDocument), documentLimit],
  [methodPath(BoardEditService.method.attachBoardImage), mediaLimit],
  [methodPath(BoardEditService.method.uploadBoardDocumentImage), mediaLimit],
  [methodPath(BoardEditService.method.attachBoardVideo), mediaLimit],
  [methodPath(BoardRoomService.method.changeAgentActivity), 16 * 1024],
  [methodPath(BoardAgentWriteService.method.applyAgentBoardEdit), writeLimit],
  [methodPath(BoardAgentWriteService.method.getAgentBoardEditReceipt), writeLimit + 16],
  [methodPath(BoardArchiveService.method.importBoardAsset), MAX_BOARD_ASSET_IMPORT_BYTES + 1024],
]);

const agentOperations = new Set(
  [
    BoardSuggestionService.method.submitBoardSuggestion,
    BoardRoomService.method.changeAgentActivity,
    BoardAgentWriteService.method.applyAgentBoardEdit,
    BoardAgentWriteService.method.getAgentBoardEditReceipt,
    BoardSuggestionService.method.chooseAgentBoardSuggestion,
    BoardCatalogService.method.createBoard,
  ].map(methodPath),
);

function serveRoomConnection(
  request: IncomingMessage,
  response: ServerResponse,
  { rooms, resolveActor, onError }: WhiteboardHttpOptions,
  roomStream: Routes['roomStream'],
) {
  const path = request.url ?? '';
  if (path === roomEventStreamPath) {
    roomStream(request, response, () => resolveActor(request));
    return true;
  }

  if (!roomEventPath(path)) {
    return false;
  }

  serveRoomEvents(
    rooms,
    request,
    response,
    () => {
      const actor = resolveActor(request);

      return actor?.kind === 'agent' ? undefined : actor;
    },
    onError,
  );

  return true;
}

async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
  routes: Routes,
  options: WhiteboardHttpOptions,
): Promise<void> {
  if (serveRoomConnection(request, response, options, routes.roomStream)) {
    return;
  }

  const { archiveApplication, resolveActor } = options;
  const path = request.url ?? '';
  const route = routes.unary.get(path);
  const rawRoute = archiveRoute(path, archiveApplication);
  const wait = eventWaitRoute(path, options);
  if (!route && !rawRoute && !wait) {
    sendStatus(response, 404);
    return;
  }

  const method = rawRoute?.method ?? 'POST';
  if (request.method !== method) {
    response.setHeader('allow', method);
    sendStatus(response, 405);
    return;
  }

  const actor = resolveActor(request);
  if (!actor) {
    sendStatus(response, 401);
    return;
  }

  const agentFeedback = isAgentFeedbackRequest(path, actor);
  if (actor.kind === 'agent' && !agentOperations.has(path) && !agentFeedback) {
    sendStatus(response, 403);
    return;
  }

  if (rawRoute) {
    await rawRoute.run(actor, request, response);
    return;
  }
  if (mediaType(request) !== protobufContentType) {
    sendStatus(response, 415);
    return;
  }

  if (wait) {
    await wait(request, response, actor);
    return;
  }

  if (route) {
    const limit = requestLimits.get(path);
    const bytes = await route(actor, await readBody(request, limit), () => response.destroyed);
    if (bytes && !response.destroyed) {
      sendProtobuf(response, bytes);
    }
  }
}

function eventWaitRoute(
  path: string,
  { catalogChanges, rooms, resolveActor }: WhiteboardHttpOptions,
) {
  if (path === roomEventWaitPath) {
    return (request: IncomingMessage, response: ServerResponse, actor: HttpActor) =>
      serveRoomEventWait(rooms, request, response, actor, () => resolveActor(request));
  }
  if (path === catalogChangeWaitPath) {
    return (request: IncomingMessage, response: ServerResponse, actor: HttpActor) =>
      serveCatalogChangeWait(catalogChanges, request, response, actor);
  }
}

function errorStatus(error: unknown) {
  const invalidRequest =
    error instanceof CatalogQueryError ||
    error instanceof ArchiveRequestError ||
    error instanceof FeedbackQueryError;
  const routeError =
    error instanceof HttpRequestError ||
    error instanceof BoardSuggestionError ||
    isCatalogLibraryError(error);

  if (routeError) {
    return error.status;
  }
  if (invalidRequest || error instanceof RoomInputError) {
    return 400;
  }

  const forbidden = [
    WhiteboardAccessError,
    FeedbackAccessError,
    BoardAssetAccessError,
    SharingAccessError,
    RoomAccessError,
  ].some((AccessError) => error instanceof AccessError);

  if (forbidden) {
    return 403;
  }
  if (error instanceof RoomCapacityError) {
    return 503;
  }
  if (error instanceof FeedbackThreadNotFoundError) {
    return 404;
  }
}

function handleError(
  response: ServerResponse,
  error: unknown,
  onError: WhiteboardHttpOptions['onError'],
): void {
  const status = errorStatus(error);
  if (!response.destroyed && !response.headersSent) {
    sendStatus(response, status ?? 500);
  }
  if (status === undefined) {
    onError(error);
  }
}

async function handleGuestRequest(
  request: IncomingMessage,
  response: ServerResponse,
  routes: Routes,
  options: WhiteboardHttpOptions,
  guest: GuestHttpOptions,
) {
  const { sharing } = options;
  if (!allowsGuestOrigin(request, guest)) {
    sendStatus(response, 403);
    return;
  }

  const path = request.url ?? '';
  if (isGuestInvitationPath(path)) {
    await handleGuestInvitation(request, response, sharing, guest);

    return;
  }

  const access = guestAccessForPath(path);
  if (!access) {
    sendStatus(response, 404);
    return;
  }

  await handleRequest(request, response, routes, {
    ...options,
    resolveActor: (incoming) => resolveGuestActor(incoming, sharing, guest, access),
  });
}

export function createWhiteboardRequestHandler(
  options: WhiteboardHttpOptions,
  guest?: GuestHttpOptions,
): RequestListener {
  const { rooms, editor, digest, onError, serviceLifecycle } = options;
  const routes: Routes = {
    unary: new Map([
      ...createWhiteboardRoutes(options.application),
      ...createMcpPanelViewRoutes(options.application, Date.now),
      ...createBoardEditRoutes(editor, digest),
      createVideoEditRoute(editor, digest),
      createDocumentImageRoute(editor, digest),
      ...createBoardHistoryRoutes(options.history, digest),
      ...createFeedbackRoutes(options.feedback),
      ...createAgentBoardWriteRoutes(options.agentBoardWrite, digest),
      ...createRoomRoutes(rooms),
      ...createBoardSuggestionRoutes(options.suggestions, digest),
      ...createCatalogRoutes(
        options.catalogApplication,
        options.catalogChanges,
        options.readWorkbookCardPreviews,
      ),
      ...(guest
        ? []
        : [
            ...createHtmlPageRoutes(options.htmlPageApplication),
            ...createWorkbookRoutes(options.workbookApplication),
            ...createDocumentRoutes(options.documentApplication),
          ]),
      createArchiveReceiptRoute(options.archiveApplication),
      ...createBoardAssetRoutes(options.archiveApplication),
      ...createSharingRoutes(options.sharing),
    ]),
    roomStream: createRoomEventStreamRoute(rooms, onError),
  };

  return (request, response) => {
    function report(error: unknown) {
      handleError(response, error, onError);
    }

    function run() {
      return guest
        ? handleGuestRequest(request, response, routes, options, guest)
        : handleRequest(request, response, routes, options);
    }

    if (serviceLifecycle) {
      serviceLifecycle(request, response, guest !== undefined, () => run().catch(report)).catch(
        report,
      );
    } else {
      run().catch(report);
    }
  };
}

export function createWhiteboardHttpServer(options: WhiteboardHttpOptions): Server {
  return createServer(createWhiteboardRequestHandler(options));
}
