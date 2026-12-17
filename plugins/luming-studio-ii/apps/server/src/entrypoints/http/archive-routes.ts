import { Buffer } from 'node:buffer';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { create, toBinary, type MessageInitShape } from '@bufbuild/protobuf';
import {
  ArchiveImportReceiptSchema,
  ArchiveImportRejectionReason as WireRejection,
  BoardArchiveService,
  BoardAssetRejection as WireAssetRejection,
  ImportBoardArchiveResponseSchema,
} from '@codexworkbench/luming-studio-ii-contracts/archives/service';
import {
  MAX_ARCHIVE_IMPORT_BYTES,
  type ArchiveImportApplication,
  type ArchiveImportReceipt,
  type ArchiveImportRejectionReason,
  type BoardAssetRejection,
} from '../../modules/archives/application/index.js';
import { readArchivedSvgImage } from '../../modules/whiteboard/application/index.js';
import { HttpRequestError, mediaType } from './request.js';
import { sendProtobuf, sendStatus } from './response.js';
import {
  asyncUnaryRoute,
  canReadTrashedBoard,
  unaryRoute,
  type HttpActor,
  type RouteEntry,
} from './unary-route.js';

const archiveImportPath = '/' + BoardArchiveService.typeName + '/ImportBoardArchive';
const archiveAssetPrefix = '/studio-archive-assets/';
const archiveContentType = 'application/zip';
const commandHeader = 'x-studio-command-id';
const rejectionCodes: Record<ArchiveImportRejectionReason, WireRejection> = {
  invalidArchive: WireRejection.INVALID_ARCHIVE,
  unsupportedVersion: WireRejection.UNSUPPORTED_VERSION,
  incompatibleContent: WireRejection.INCOMPATIBLE_CONTENT,
  commandIdReuse: WireRejection.COMMAND_ID_REUSE,
  tooLarge: WireRejection.INVALID_ARCHIVE,
};
const assetRejectionCodes: Record<BoardAssetRejection, WireAssetRejection> = {
  invalidMedia: WireAssetRejection.INVALID_MEDIA,
  tooLarge: WireAssetRejection.TOO_LARGE,
  commandIdReuse: WireAssetRejection.COMMAND_ID_REUSE,
  notFound: WireAssetRejection.NOT_FOUND,
  referenceInUse: WireAssetRejection.REFERENCE_IN_USE,
};

function receiptMessage({
  commandId,
  outcome,
}: ArchiveImportReceipt): MessageInitShape<typeof ArchiveImportReceiptSchema> {
  if (outcome.kind === 'rejected') {
    return {
      commandId,
      outcome: { case: 'rejected', value: { reason: rejectionCodes[outcome.reason] } },
    };
  }

  const { boardId, title } = outcome;
  return { commandId, outcome: { case: 'imported', value: { boardId, title } } };
}

export function createArchiveReceiptRoute(application: ArchiveImportApplication) {
  return unaryRoute(BoardArchiveService.method.getArchiveImportReceipt, ({ id }, { commandId }) => {
    const receipt = application.getReceipt(id, commandId);

    return {
      result: receipt
        ? { case: 'receipt' as const, value: receiptMessage(receipt) }
        : { case: 'notRecorded' as const, value: { commandId } },
    };
  });
}

export function createBoardAssetRoutes(application: ArchiveImportApplication): RouteEntry[] {
  const { listBoardAssets, importBoardAsset, deleteBoardAsset } = BoardArchiveService.method;

  return [
    unaryRoute(listBoardAssets, ({ id }, { boardId, cursor, limit }) => {
      const { assets, nextCursor } = application.listBoardAssets(id, boardId, cursor, limit);

      return { assets: [...assets], nextCursor };
    }),
    asyncUnaryRoute(importBoardAsset, async ({ id }, { boardId, commandId, content }) => {
      const outcome = await application.importBoardAsset(id, boardId, commandId, content);
      const result =
        outcome.kind === 'asset'
          ? { case: 'asset' as const, value: outcome.asset }
          : { case: 'rejected' as const, value: assetRejectionCodes[outcome.reason] };

      return { result };
    }),
    unaryRoute(deleteBoardAsset, ({ id }, { boardId, assetId }) => {
      const outcome = application.deleteBoardAsset(id, boardId, assetId);
      const result =
        outcome.kind === 'removed'
          ? { case: 'removed' as const, value: outcome.assetId }
          : { case: 'rejected' as const, value: assetRejectionCodes[outcome.reason] };

      return { result };
    }),
  ];
}

async function* archiveChunks(request: IncomingMessage): AsyncGenerator<Uint8Array> {
  for await (const value of request.iterator({ destroyOnReturn: false })) {
    const chunk: unknown = value;
    if (!Buffer.isBuffer(chunk)) {
      throw new TypeError('Expected a binary archive request.');
    }

    yield chunk;
  }
}

async function importArchive(
  application: ArchiveImportApplication,
  actor: HttpActor,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  if (mediaType(request) !== archiveContentType) {
    sendStatus(response, 415);
    return;
  }
  if (Number(request.headers['content-length']) > MAX_ARCHIVE_IMPORT_BYTES) {
    throw new HttpRequestError(413, 'Archive exceeds the size limit.');
  }

  const commandId = request.headers[commandHeader];
  if (typeof commandId !== 'string') {
    throw new HttpRequestError(400, 'Archive command identifier is required.');
  }

  const receipt = await application.importCurrent(actor.id, commandId, archiveChunks(request));
  if (receipt.outcome.kind === 'rejected' && receipt.outcome.reason === 'tooLarge') {
    sendStatus(response, 413);
    return;
  }

  const schema = ImportBoardArchiveResponseSchema;
  sendProtobuf(response, toBinary(schema, create(schema, { receipt: receiptMessage(receipt) })));
}

function requestedAssetRange(request: IncomingMessage) {
  const header = request.headers['x-studio-asset-range'];
  const match =
    typeof header === 'string' && /^bytes=(0|[1-9]\d{0,7})-(0|[1-9]\d{0,7})$/u.exec(header);

  if (!match) {
    return;
  }

  const start = Number(match[1]);
  const length = Number(match[2]) - start + 1;

  if (length <= 0 || length > 12 * 1024) {
    return;
  }

  const revision = request.headers['x-studio-asset-revision'];
  if (
    revision !== undefined &&
    (typeof revision !== 'string' || !/^(0|[1-9]\d{0,19})$/u.test(revision))
  ) {
    throw new HttpRequestError(400, 'Invalid asset board revision.');
  }

  return { start, length, expectedRevision: revision === undefined ? undefined : BigInt(revision) };
}

function serveArchiveAsset(
  application: ArchiveImportApplication,
  actor: HttpActor,
  path: string,
  request: IncomingMessage,
  response: ServerResponse,
): void {
  const [boardId, assetId, extra] = path.slice(archiveAssetPrefix.length).split('/');
  if (!boardId || !assetId || extra !== undefined) {
    sendStatus(response, 404);
    return;
  }

  actor.authorize?.({ boardId });
  const range = actor.guestScope === undefined ? requestedAssetRange(request) : undefined;
  const asset = application.getAsset(actor.id, boardId, assetId, canReadTrashedBoard(actor), range);
  if (asset === 'forbidden' || asset === 'stale') {
    sendStatus(response, asset === 'forbidden' ? 403 : 412);
    return;
  }
  if (range?.expectedRevision !== undefined) {
    response.setHeader('x-studio-asset-revision', String(range.expectedRevision));
  }
  if (!asset) {
    sendStatus(response, 404);
    return;
  }

  const bytes =
    asset.mimeType === 'image/svg+xml' ? readArchivedSvgImage(asset.bytes) : asset.bytes;

  if (!bytes) {
    sendStatus(response, 404);
    return;
  }

  const partial = range && asset.totalBytes !== undefined;
  if (partial) {
    const last = range.start + bytes.byteLength - 1;
    response.setHeader(
      'content-range',
      'bytes ' + range.start + '-' + last + '/' + asset.totalBytes,
    );
  }
  response.writeHead(partial ? 206 : 200, {
    'content-type': asset.mimeType,
    'content-length': bytes.byteLength,
    'cache-control': 'private, no-store',
    'content-security-policy': "default-src 'none'; sandbox",
    'x-content-type-options': 'nosniff',
  });
  response.end(bytes);
}

interface ArchiveRoute {
  readonly method: 'GET' | 'POST';
  run(actor: HttpActor, request: IncomingMessage, response: ServerResponse): void | Promise<void>;
}

export function archiveRoute(
  path: string,
  application: ArchiveImportApplication,
): ArchiveRoute | undefined {
  if (path === archiveImportPath) {
    return {
      method: 'POST',
      run: (actor, request, response) => importArchive(application, actor, request, response),
    };
  }
  if (path.startsWith(archiveAssetPrefix)) {
    return {
      method: 'GET',
      run: (actor, request, response) =>
        serveArchiveAsset(application, actor, path, request, response),
    };
  }

  return undefined;
}
