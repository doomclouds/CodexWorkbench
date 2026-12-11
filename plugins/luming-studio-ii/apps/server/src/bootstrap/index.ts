import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  boardSuggestionSubmitPath,
  createGuestWeb as createBoundGuestWeb,
  createWhiteboardHttpServer,
  createWhiteboardRequestHandler,
  decodeBoardSuggestionEdit,
  type GuestHttpOptions,
} from '../entrypoints/http/index.js';
import {
  createArchiveImportRepository,
  packWhiteboardBackup,
} from '../infrastructure/adapters/archives/index.js';
import { readBoardAccess } from '../infrastructure/adapters/authorization/index.js';
import {
  createCatalogRepository,
  rememberRestoredLiftDestination,
} from '../infrastructure/adapters/catalog/index.js';
import {
  changeFolderWorkbook,
  createWorkbookCardPreviewReader,
  createWorkbookRepository,
  exportWorkbookHtml,
  exportWorkbookXlsx,
  purgeWorkbook,
  readTrashedFolderWorkbooks,
} from '../infrastructure/adapters/workbooks/index.js';
import {
  changeFolderDocument,
  createDocumentRepository,
  exportDocument,
  purgeDocument,
  readTrashedFolderDocuments,
} from '../infrastructure/adapters/documents/index.js';
import { createFeedbackRepository } from '../infrastructure/adapters/feedback/index.js';
import {
  changeHtmlPageInFolder,
  purgeHtmlPage,
  readTrashedFolderHtmlPages,
  createHtmlPageRepository,
  renderHtmlThumbnail,
} from '../infrastructure/adapters/html-pages/index.js';
import {
  createBoardSuggestionRepository,
  createWhiteboardRepository,
  recordAgentBoardCreationVersion,
  recordBoardLifecycleVersion,
  validateImportedObject,
} from '../infrastructure/adapters/whiteboard/index.js';
import { createRoomsRepository } from '../infrastructure/adapters/rooms/index.js';
import { toRoomContentChange } from '../infrastructure/adapters/scene-codec/index.js';
import {
  createSharingListenerBindings,
  createSharingRepository,
} from '../infrastructure/adapters/sharing/index.js';
import {
  openSqliteDatabase,
  renderSvgPng,
  validateSvgUpload,
} from '../infrastructure/platform/index.js';
import { createArchiveImportApplication } from '../modules/archives/application/index.js';
import {
  createCatalogApplication,
  createCatalogChangeEvents,
} from '../modules/catalog/application/index.js';
import {
  createFeedbackApplication,
  FeedbackThreadNotFoundError,
} from '../modules/feedback/application/index.js';
import { createDocumentApplication } from '../modules/documents/application/index.js';
import { createWorkbookApplication } from '../modules/workbooks/application/index.js';
import { createHtmlPageApplication } from '../modules/html-pages/application/index.js';
import {
  createRoomsApplication,
  type RoomsApplication,
} from '../modules/rooms/application/index.js';
import {
  createSharingApplication,
  type SharingApplication,
  type SharingScope,
} from '../modules/sharing/application/index.js';
import {
  createBoardAgentWriteApplication,
  createBoardBackup,
  createBoardEditorApplication,
  createBoardHistoryApplication,
  createBoardSuggestionApplication,
  createWhiteboardApplication,
  hasBoardSuggestionAssetReference,
  isWhiteboardSvgSource,
  prepareBoardAsset,
  type BoardContentChange,
} from '../modules/whiteboard/application/index.js';
import { readDocumentWorkbookReference } from './document-workbook-reference.js';
import { createRoomWorkspaceScope } from './room-workspace-scope.js';
import { createBoardSvgPreviewCache, type SvgPreviewRuntime } from './svg-preview-cache.js';

type GuestWebOptions = Parameters<typeof createBoundGuestWeb>[0];

export function createGuestWeb(
  options: Omit<GuestWebOptions, 'pickPort'>,
  pickPort: GuestWebOptions['pickPort'] = randomInt,
) {
  return createBoundGuestWeb({ ...options, pickPort });
}

type HttpOptions = Parameters<typeof createWhiteboardHttpServer>[0];
type HttpServer = ReturnType<typeof createWhiteboardHttpServer>;

export interface WhiteboardServerOptions {
  readonly databasePath: string;
  readonly svgPreviews?: SvgPreviewRuntime;
  readonly resolveActor: HttpOptions['resolveActor'];
  readonly onError: HttpOptions['onError'];
  readonly serviceLifecycle?: HttpOptions['serviceLifecycle'];
  readonly sharing?: {
    readonly inviteOrigin: (scope: SharingScope) => string | undefined;
    readonly activateScope?: (scope: SharingScope) => Promise<void>;
    readonly listenerFailure?: ReturnType<typeof createGuestWeb>['failure'];
    readonly ownerDisplayName?: string;
  };
}

export interface WhiteboardServer {
  listen(port?: number): Promise<URL>;
  createGuestHandler(guest: GuestHttpOptions): ReturnType<typeof createWhiteboardRequestHandler>;
  activeSharingScopes(): readonly SharingScope[];
  readonly sharingListenerBindings: ReturnType<typeof createSharingListenerBindings>;
  close(): Promise<void>;
}

const loopback = '127.0.0.1';
const maxPort = 65_535;

function digest(value: string | Uint8Array) {
  return createHash('sha256').update(value).digest('hex');
}

function equalToken(left: string, right: string) {
  const supplied = Buffer.from(left);
  const expected = Buffer.from(right);

  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function listenOnLoopback(server: HttpServer, port: number): Promise<URL> {
  if (!Number.isInteger(port) || port < 0 || port > maxPort) {
    return Promise.reject(new RangeError('The HTTP port must be between 0 and 65535.'));
  }

  return new Promise((resolve, reject) => {
    function handleListenError(error: Error) {
      server.off('listening', handleListening);
      reject(error);
    }

    function handleListening() {
      server.off('error', handleListenError);
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('The whiteboard service did not obtain a TCP address.'));
        return;
      }

      resolve(new URL('http://' + loopback + ':' + address.port));
    }

    server.once('error', handleListenError);
    server.once('listening', handleListening);
    server.listen(port, loopback);
  });
}

function stopListening(server: HttpServer): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  });
}

export function createWhiteboardServer(options: WhiteboardServerOptions): WhiteboardServer {
  const database = openSqliteDatabase(options.databasePath);
  const catalogChanges = createCatalogChangeEvents(randomUUID());
  const ownerDisplayName = options.sharing?.ownerDisplayName?.trim() || undefined;
  let server: HttpServer;
  let httpOptions: HttpOptions;
  let rooms: RoomsApplication;
  let sharing: SharingApplication;
  let svgPreviews: ReturnType<typeof createBoardSvgPreviewCache> | undefined;
  const enqueueSvg = (boardId: string, objectId: string, payloadVersion: bigint) =>
    svgPreviews?.enqueue(boardId, objectId, payloadVersion);
  const enqueueBoard = (boardId: string) => svgPreviews?.enqueueBoard(boardId);
  const boardChanges = {
    publish: (change: BoardContentChange) =>
      rooms.publishContentChange(toRoomContentChange(change)),
    onError: options.onError,
  };

  try {
    const repository = createWhiteboardRepository(
      database,
      catalogChanges.publish,
      ownerDisplayName,
      enqueueSvg,
    );

    if (options.svgPreviews) {
      svgPreviews = createBoardSvgPreviewCache(repository, options.svgPreviews, options.onError);
    }
    const application = createWhiteboardApplication(repository, Date.now, {
      boardChanges,
      svgPreviewCache: svgPreviews,
      renderPng: renderSvgPng,
      exportArchive: createBoardBackup(
        repository,
        packWhiteboardBackup,
        (time) => new Date(time).toISOString(),
        ownerDisplayName,
      ),
    });
    const archives = createArchiveImportRepository(
      database,
      (object) => validateImportedObject(object, isWhiteboardSvgSource),
      (edit, source) => hasBoardSuggestionAssetReference(decodeBoardSuggestionEdit(edit), source),
      catalogChanges.publish,
      enqueueBoard,
    );
    const catalog = createCatalogRepository(
      database,
      digest,
      recordBoardLifecycleVersion,
      recordAgentBoardCreationVersion,
      changeHtmlPageInFolder,
      purgeHtmlPage,
      readTrashedFolderHtmlPages,
      changeFolderWorkbook,
      purgeWorkbook,
      readTrashedFolderWorkbooks,
      {
        change: changeFolderDocument,
        purge: purgeDocument,
        readTrashed: readTrashedFolderDocuments,
      },
      catalogChanges.publish,
      enqueueBoard,
    );
    const catalogApplication = createCatalogApplication(catalog, {
      newBoardId: randomUUID,
      now: Date.now,
      fingerprint: digest,
    });
    const htmlPageApplication = createHtmlPageApplication(
      createHtmlPageRepository(
        database,
        (connection, actorId, pageId, original, destination) =>
          rememberRestoredLiftDestination(
            connection,
            actorId,
            'htmlPage',
            pageId,
            original,
            destination,
          ),
        catalogChanges.publish,
      ),
      {
        now: Date.now,
        newPageId: randomUUID,
        fingerprint: digest,
        renderThumbnail: renderHtmlThumbnail,
      },
    );
    const workbookApplication = createWorkbookApplication(
      createWorkbookRepository(
        database,
        (connection, actorId, workbookId, original, destination) =>
          rememberRestoredLiftDestination(
            connection,
            actorId,
            'workbook',
            workbookId,
            original,
            destination,
          ),
        catalogChanges.publish,
      ),
      {
        now: Date.now,
        newId: randomUUID,
        fingerprint: digest,
        exportXlsx: exportWorkbookXlsx,
        exportHtml: exportWorkbookHtml,
      },
    );
    const documentApplication = createDocumentApplication(
      createDocumentRepository(
        database,
        (connection, actorId, documentId, original, destination) =>
          rememberRestoredLiftDestination(
            connection,
            actorId,
            'document',
            documentId,
            original,
            destination,
          ),
        catalogChanges.publish,
      ),
      {
        now: Date.now,
        newId: randomUUID,
        fingerprint: digest,
        exportDocument,
        readWorkbookReference: (actorId, source) =>
          readDocumentWorkbookReference(workbookApplication, actorId, source),
      },
    );
    const archiveApplication = createArchiveImportApplication(archives, {
      newBoardId: randomUUID,
      now: Date.now,
      digest,
      prepareAsset: (boardId, assetId, content) =>
        prepareBoardAsset(boardId, assetId, content, validateSvgUpload),
    });
    const feedbackRepository = createFeedbackRepository(database);
    const feedback = createFeedbackApplication(feedbackRepository, {
      now: Date.now,
      digest,
      ownerDisplayName,
      onChanged: (boardId) => rooms.publishDiscussionChange(boardId, 'feedbackChanged'),
    });
    const suggestions = createBoardSuggestionApplication(
      createBoardSuggestionRepository(database, catalogChanges.publish, enqueueSvg),
      {
        decodeEdit: decodeBoardSuggestionEdit,
        now: Date.now,
        newId: randomUUID,
        digest,
        onChanged: (boardId) => rooms.publishDiscussionChange(boardId, 'suggestionsChanged'),
        boardChanges,
        resolveAgentWorkspaces: (boardId, ownerId) => rooms.agentWriteWorkspaces(boardId, ownerId),
        readFeedbackSource(actor, boardId, feedbackThreadId) {
          try {
            const { thread } = feedback.getThread(actor, boardId, feedbackThreadId, {
              pageSize: 1,
            });
            const { sourceBoardRevision, target } = thread.anchor;
            const objectIds =
              target.kind === 'selection' ? target.objects.map(({ objectId }) => objectId) : [];

            if (target.kind === 'object' || target.kind === 'content') {
              objectIds.push(target.objectId);
            }

            return {
              capturedBoardRevision: sourceBoardRevision,
              objectIds,
            };
          } catch (error) {
            if (error instanceof FeedbackThreadNotFoundError) {
              return undefined;
            }

            throw error;
          }
        },
      },
    );
    const sharingRepository = createSharingRepository(database);
    sharing = createSharingApplication(sharingRepository, {
      now: Date.now,
      digest,
      equalToken,
      newInvitationSeed: () => randomBytes(32).toString('hex'),
      newGuestId: () => 'guest-' + randomUUID(),
      inviteOrigin: options.sharing?.inviteOrigin ?? (() => undefined),
    });
    rooms = createRoomsApplication(
      createRoomsRepository(database, (connection, boardId, actorId) => {
        const access = readBoardAccess(connection, boardId, actorId);
        return access?.isOwner && !access.name ? { ...access, name: ownerDisplayName } : access;
      }),
      { nowMillis: Date.now },
      randomUUID(),
      { mintGeneration: randomUUID, resolveScope: createRoomWorkspaceScope(repository) },
    );

    httpOptions = {
      application,
      catalogApplication,
      catalogChanges,
      htmlPageApplication,
      workbookApplication,
      documentApplication,
      readWorkbookCardPreviews: createWorkbookCardPreviewReader(database),
      archiveApplication,
      features: {
        editor: createBoardEditorApplication(repository, Date.now, validateSvgUpload, boardChanges),
        history: createBoardHistoryApplication(repository, Date.now, renderSvgPng, boardChanges),
        feedback,
        rooms,
        agentBoardWrite: createBoardAgentWriteApplication(repository, {
          now: Date.now,
          boardChanges,
          resolveWorkspaces: (boardId, ownerId) => rooms.agentWriteWorkspaces(boardId, ownerId),
        }),
        suggestions,
        digest,
      },
      sharing: {
        application: sharing,
        activateScope: options.sharing?.activateScope,
        listenerFailure: options.sharing?.listenerFailure,
        onlineActorIds: (boardId) => rooms.onlineActorIds(boardId),
        ownerDisplayName,
        newBrowserToken: () => randomBytes(32).toString('base64url'),
        onActivationError: options.onError,
        onAccessChanged: (boardId) => rooms.notifyAccessChanged(boardId),
      },
      resolveActor: options.resolveActor,
      serviceLifecycle: options.serviceLifecycle,
      agentSuggestionPath: boardSuggestionSubmitPath,
      onError: options.onError,
    };
    server = createWhiteboardHttpServer(httpOptions);
  } catch (error) {
    database.close();
    throw error;
  }

  let starting: Promise<URL> | undefined;
  let closing: Promise<void> | undefined;

  function listen(port = 0) {
    if (closing) {
      return Promise.reject(new Error('The whiteboard service is closed.'));
    }

    starting ??= listenOnLoopback(server, port).catch((error: unknown) => {
      starting = undefined;
      throw error;
    });

    return starting;
  }

  async function shutDown() {
    try {
      catalogChanges.close();
      rooms.close();
      if (starting) {
        await starting;
        await stopListening(server);
      }
    } finally {
      try {
        await svgPreviews?.close();
      } finally {
        database.close();
      }
    }
  }

  function close() {
    closing ??= shutDown();

    return closing;
  }

  return {
    listen,
    close,
    activeSharingScopes: () => sharing.activeSharingScopes(),
    sharingListenerBindings: createSharingListenerBindings(database),
    createGuestHandler: (guest) => createWhiteboardRequestHandler(httpOptions, guest),
  };
}
