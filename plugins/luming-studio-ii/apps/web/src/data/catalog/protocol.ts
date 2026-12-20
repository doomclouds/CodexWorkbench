import { createRequest } from '../rpc/unary.js';
import { catalogWorkKey } from './work-identities.js';
import {
  BoardCatalogService as wireService,
  BoardSortOrder,
  CatalogPurposeAction,
  CatalogDocumentPreviewLineKind,
  CatalogTagMatch,
  CatalogWorkKind,
  CatalogRejectionReason,
  type BoardSummary,
  type CatalogFolder as WireFolder,
  type DeletedCatalogFolder as WireDeletedFolder,
  type CatalogFolderItem as WireFolderItem,
  type CatalogHtmlPageSummary as WireHtmlPageSummary,
  type CatalogWorkbookSummary as WireWorkbookSummary,
  type CatalogDocumentSummary as WireDocumentSummary,
  type CatalogPurpose as WirePurpose,
  type CatalogWorkItem as WireWorkItem,
  type CatalogCommandReceipt,
  type GetCatalogCommandReceiptResponse,
  type GetBoardThumbnailResponse,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import type {
  BoardCatalogService,
  CatalogBoardSummary,
  CatalogDocumentPreviewLine,
  CatalogDocumentSummary,
  CatalogFolder,
  CatalogFolderItem,
  CatalogFolderLifecycle,
  CatalogFolderService,
  CatalogHtmlPageSummary,
  CatalogListRequest,
  CatalogPost,
  CatalogProjectService,
  CatalogPurpose,
  CatalogPurposeInput,
  CatalogReceipt,
  CatalogRejectionReason as RejectionReason,
  CatalogSortOrder,
  CatalogTagFilter,
  CatalogWork,
  CatalogWorkItem,
  ObserveCatalogVisibility,
} from './contracts.js';
import { defaultCatalogTagColor } from './contracts.js';
import { watchCatalogChanges } from './directory-watch.js';

type CatalogRequest = ReturnType<typeof createRequest>;

const orders: Readonly<Record<CatalogSortOrder, BoardSortOrder>> = {
  recent: BoardSortOrder.RECENT,
  title: BoardSortOrder.TITLE,
};
const reasons = new Map<CatalogRejectionReason, RejectionReason>([
  [CatalogRejectionReason.INVALID_TITLE, 'invalidTitle'],
  [CatalogRejectionReason.COMMAND_ID_REUSE, 'commandIdReuse'],
  [CatalogRejectionReason.FORBIDDEN, 'forbidden'],
  [CatalogRejectionReason.ENTRY_VERSION_CHANGED, 'entryVersionChanged'],
  [CatalogRejectionReason.STATE_CHANGED, 'stateChanged'],
  [CatalogRejectionReason.INVALID_COMMAND, 'invalidCommand'],
  [CatalogRejectionReason.FOLDER_NOT_FOUND, 'folderNotFound'],
]);

export function readCatalogRejection(reason: CatalogRejectionReason): RejectionReason {
  return reasons.get(reason) ?? 'unknown';
}

function readPurpose(purpose: WirePurpose): CatalogPurpose {
  const { purposeId, name, retired, version, color, affectedWorks } = purpose;

  return {
    purposeId,
    name,
    retired,
    version,
    color: color || defaultCatalogTagColor,
    affectedWorks,
  };
}

type WireEntry = WireHtmlPageSummary | WireDocumentSummary | WireWorkbookSummary;

function readSummary(value: BoardSummary | WireEntry, entryVersion: bigint) {
  const { title, updatedAtMillis, pinned, canManage, folderId, projectId, projectName, purposes } =
    value;

  return {
    title,
    updatedAtMillis,
    pinned,
    entryVersion,
    canManage,
    ...('boardId' in value && !folderId ? {} : { folderId }),
    ...(projectId && { projectId, projectName, purposes: purposes.map(readPurpose) }),
  };
}

export function readBoard(value: BoardSummary): CatalogBoardSummary {
  const { boardId, entryVersion, previewRevision } = value;
  if (!boardId.trim()) {
    throw new Error('Catalog response is missing a board ID.');
  }
  if (entryVersion === undefined) {
    throw new Error('Catalog response is missing a board entry version.');
  }

  return {
    boardId,
    ...readSummary(value, entryVersion),
    ...(previewRevision === undefined ? {} : { previewRevision }),
  };
}

export function listInput(input: CatalogListRequest) {
  return { ...input, order: orders[input.order] };
}

function readEntry(value: WireEntry, id: string) {
  const { entryVersion } = value;
  if (!id.trim() || entryVersion === undefined) {
    throw new Error('目录响应缺少 HTML 页面资料。');
  }

  return readSummary(value, entryVersion);
}

function readHtmlPage(value: WireHtmlPageSummary): CatalogHtmlPageSummary {
  const { headRevision, pageId } = value;
  return { headRevision, pageId, ...readEntry(value, pageId) };
}

function readWorkbook(value: WireWorkbookSummary) {
  const { headRevision, workbookId, preview } = value;
  return { headRevision, ...readEntry(value, workbookId), workbookId, ...(preview && { preview }) };
}

const documentCoverKinds = new Map<number, CatalogDocumentPreviewLine['kind']>([
  [CatalogDocumentPreviewLineKind.HEADING, 'heading'],
  [CatalogDocumentPreviewLineKind.TEXT, 'text'],
  [CatalogDocumentPreviewLineKind.TABLE, 'table'],
  [CatalogDocumentPreviewLineKind.FIGURE, 'figure'],
]);

function readDocument(value: WireDocumentSummary): CatalogDocumentSummary {
  const { headRevision, documentId, preview } = value;
  const summary = readEntry(value, documentId);
  const lines = preview?.lines.flatMap(({ kind, text }) => {
    const lineKind = documentCoverKinds.get(kind);

    return lineKind && text.trim() ? [{ kind: lineKind, text }] : [];
  });

  return { headRevision, ...summary, documentId, ...(lines?.length ? { preview: { lines } } : {}) };
}

function readWork(item: WireWorkItem['item'], missing: string): CatalogWork {
  switch (item.case) {
    case 'board':
      return { kind: 'board', board: readBoard(item.value) };
    case 'htmlPage':
      return { kind: 'htmlPage', page: readHtmlPage(item.value) };
    case 'workbook':
      return { kind: 'workbook', workbook: readWorkbook(item.value) };
    case 'document':
      return { kind: 'document', documentEntry: readDocument(item.value) };
    case undefined:
      throw new Error(missing);
  }
}

const tagMatches = { all: CatalogTagMatch.ALL, any: CatalogTagMatch.ANY };

function writeTagFilter(filter: CatalogTagFilter) {
  return 'untaggedOnly' in filter
    ? { untaggedOnly: true }
    : { ids: [...filter.ids], match: tagMatches[filter.match] };
}

export async function listCatalogWorks(
  request: CatalogRequest,
  input: CatalogListRequest,
  trashed: boolean,
  signal?: AbortSignal,
) {
  const { tagFilter, ...scope } = input;
  const { items, nextCursor, catalogCursor } = await request(
    wireService.method.listWorks,
    {
      ...listInput(scope),
      trashed,
      includeWorkbookPreviews: !trashed && input.includeWorkbooks,
      kinds: input.workKind ? [workKinds[input.workKind]] : [],
      tagFilter: tagFilter && writeTagFilter(tagFilter),
    },
    signal,
  );
  const seen = new Set<string>();
  const works = items.map(({ item, trashedAtMillis }): CatalogWorkItem => {
    const work = { ...readWork(item, '目录响应缺少作品资料。'), trashedAtMillis };
    const key = catalogWorkKey(work);
    if (seen.has(key) || (work.trashedAtMillis !== undefined) !== trashed) {
      throw new Error('目录响应包含重复或状态不符的作品。');
    }

    seen.add(key);
    return work;
  });

  return { items: works, nextCursor, ...(catalogCursor ? { catalogCursor } : {}) };
}

const thumbnailMaxBytes = 128 * 1024;
const thumbnailMime = 'image/svg+xml';
const base64ChunkSize = 8192;

function readThumbnail({ thumbnail }: GetBoardThumbnailResponse, expectedRevision: bigint) {
  if (thumbnail?.revision !== expectedRevision) {
    return;
  }

  const { mimeType, content } = thumbnail;
  if (mimeType !== thumbnailMime || !content.length || content.length > thumbnailMaxBytes) {
    throw new Error('目录缩略图的格式或大小无效。');
  }

  const native = content as Uint8Array & { toBase64?: () => string };
  if (native.toBase64) {
    return 'data:' + thumbnailMime + ';base64,' + native.toBase64();
  }

  let binary = '';
  for (let offset = 0; offset < content.length; offset += base64ChunkSize) {
    const chunk = content.subarray(offset, offset + base64ChunkSize);
    binary += String.fromCharCode(...chunk);
  }

  return 'data:' + thumbnailMime + ';base64,' + btoa(binary);
}

function readBoards(boards: readonly BoardSummary[]): readonly CatalogBoardSummary[] {
  const seen = new Set<string>();

  return boards.map((board) => {
    if (seen.has(board.boardId)) {
      throw new Error('Catalog response contains a duplicate board ID.');
    }

    seen.add(board.boardId);

    return readBoard(board);
  });
}

export function requireCommandId(commandId: string): void {
  if (!commandId.trim()) {
    throw new Error('Catalog command ID is required.');
  }
}

function matchCommandId(actual: string, expected: string): void {
  if (actual !== expected) {
    throw new Error('Catalog response has an unexpected command ID.');
  }
}

export function readCommandOutcome(receipt: CatalogCommandReceipt | undefined, commandId: string) {
  if (receipt === undefined) {
    throw new Error('Catalog response is missing a command receipt.');
  }

  matchCommandId(receipt.commandId, commandId);

  return receipt.outcome;
}

function readReceipt(
  receipt: CatalogCommandReceipt | undefined,
  commandId: string,
): CatalogReceipt {
  const { case: kind, value } = readCommandOutcome(receipt, commandId);

  switch (kind) {
    case 'created':
      return {
        kind,
        commandId,
        board: readBoard(value),
        ...(receipt?.folderId === undefined ? {} : { folderId: receipt.folderId }),
      };
    case 'rejected':
      return { kind, commandId, reason: readCatalogRejection(value.reason) };
    case undefined:
      throw new Error('Catalog receipt is missing a command outcome.');
    case 'changed':
    case 'purged':
      throw new Error('Catalog receipt has an unexpected creation outcome.');
  }
}

export function readReceiptLookup<Receipt>(
  { result }: GetCatalogCommandReceiptResponse,
  commandId: string,
  read: (receipt: CatalogCommandReceipt, commandId: string) => Receipt,
): Receipt | undefined {
  switch (result.case) {
    case 'receipt':
      return read(result.value, commandId);
    case 'notRecorded':
      matchCommandId(result.value.commandId, commandId);

      return undefined;
    case undefined:
      throw new Error('Catalog response is missing a receipt lookup result.');
  }
}

function readFolder(folder: WireFolder | undefined, expectedId?: string): CatalogFolder {
  if (!folder?.folderId.trim() || !folder.name.trim()) {
    throw new Error('目录响应缺少文件夹资料。');
  }
  if (expectedId !== undefined && folder.folderId !== expectedId) {
    throw new Error('目录响应包含意外的文件夹 ID。');
  }

  return {
    folderId: folder.folderId,
    name: folder.name,
    ...(folder.projectId && { projectId: folder.projectId }),
  };
}

function readFolderItem({ item, hasChildFolders }: WireFolderItem): CatalogFolderItem {
  return item.case === 'folder'
    ? { kind: 'folder', folder: readFolder(item.value), hasChildFolders }
    : readWork(item, '目录响应缺少目录项。');
}

function readDeletedFolder(value: WireDeletedFolder | undefined) {
  if (!value?.batchId || !value.counts) {
    throw new Error('缺少文件夹回收记录。');
  }

  return {
    batchId: value.batchId,
    folder: readFolder(value.folder),
    recursive: value.recursive,
    parentFolderId: value.parentFolderId,
    counts: value.counts,
    trashedAtMillis: value.trashedAtMillis,
    originalProjectId: value.originalProjectId,
    originalProjectName: value.originalProjectName,
    originalPath: value.originalPath.map((folder) => readFolder(folder)),
  };
}

function createFolderLifecycle(request: CatalogRequest): CatalogFolderLifecycle {
  const {
    previewFolderDelete,
    deleteFolder,
    listDeletedFolders,
    restoreFolder,
    previewFolderPurge,
    purgeFolder,
  } = wireService.method;

  return {
    async preview(folderId, signal) {
      const { preview } = await request(previewFolderDelete, { folderId }, signal);
      if (!preview?.version || !preview.direct || !preview.recursive) {
        throw new Error('缺少文件夹删除范围。');
      }

      return {
        folder: readFolder(preview.folder, folderId),
        parentFolderId: preview.parentFolderId,
        direct: preview.direct,
        recursive: preview.recursive,
        conflicts: preview.conflicts,
        version: preview.version,
      };
    },
    async delete(input, signal) {
      const { batch, purgedBatchId } = await request(deleteFolder, input, signal);
      if (purgedBatchId !== undefined) {
        if (purgedBatchId !== input.commandId || batch !== undefined) {
          throw new Error('永久删除回执与原回收命令不符。');
        }

        return { purgedBatchId };
      }

      const result = readDeletedFolder(batch);
      if (result.folder.folderId !== input.folderId || result.recursive !== input.recursive) {
        throw new Error('回收记录与要删除的文件夹不符。');
      }

      return result;
    },
    async restore(input, signal) {
      const { folder } = await request(restoreFolder, input, signal);
      return readFolder(folder);
    },
    async previewPurge(input, signal) {
      const { preview } = await request(previewFolderPurge, input, signal);
      if (preview?.batchId !== input.batchId || !preview.counts || !preview.version) {
        throw new Error('缺少该文件夹的永久删除范围。');
      }

      const { batchId, counts, version } = preview;
      const kinds = {
        [CatalogWorkKind.WHITEBOARD]: 'board',
        [CatalogWorkKind.HTML_PAGE]: 'htmlPage',
        [CatalogWorkKind.WORKBOOK]: 'workbook',
        [CatalogWorkKind.DOCUMENT]: 'document',
      } as const;
      const works = preview.works.map(({ title, kind, folderPath }) => {
        if (kind === CatalogWorkKind.UNSPECIFIED || !(kind in kinds)) {
          throw new Error('无法确认删除范围中的作品类型。');
        }

        return { title, kind: kinds[kind], folderPath };
      });

      if (
        works.length !==
        counts.boards + counts.htmlPages + counts.workbooks + (counts.documents ?? 0)
      ) {
        throw new Error('缺少该文件夹的完整作品清单，请重试。');
      }

      return { batchId, counts, version, works };
    },
    async purge(input, signal) {
      const { receipt } = await request(purgeFolder, input, signal);
      if (receipt?.batchId !== input.batchId || !receipt.counts) {
        throw new Error('未确认文件夹永久删除结果。');
      }

      return { batchId: receipt.batchId, counts: receipt.counts };
    },
    async list(input, signal) {
      const { batches, nextCursor, nextOffset } = await request(listDeletedFolders, input, signal);

      return { batches: batches.map(readDeletedFolder), nextCursor, nextOffset };
    },
  };
}

function createCatalogFolderService(request: CatalogRequest): CatalogFolderService {
  const { listFolder, createFolder, renameFolder, moveBoardToFolder } = wireService.method;

  return {
    async listFolder(input, signal) {
      const { path, items, nextOffset } = await request(
        listFolder,
        { ...input, includeWorkbookPreviews: input.includeWorkbooks },
        signal,
      );

      return {
        path: path.map((folder) => readFolder(folder)),
        items: items.map(readFolderItem),
        nextOffset,
      };
    },
    async createFolder(input, signal) {
      const { folder } = await request(createFolder, input, signal);

      return readFolder(folder, input.folderId);
    },
    async renameFolder(input, signal) {
      const { folder } = await request(renameFolder, input, signal);

      return readFolder(folder, input.folderId);
    },
    async moveBoardToFolder(input, signal) {
      await request(moveBoardToFolder, input, signal);
    },
  };
}

const purposeActions = {
  create: CatalogPurposeAction.CREATE,
  update: CatalogPurposeAction.UPDATE,
  attach: CatalogPurposeAction.ATTACH,
  detach: CatalogPurposeAction.DETACH,
  previewRetire: CatalogPurposeAction.PREVIEW_RETIRE,
  retire: CatalogPurposeAction.RETIRE,
  undoRetire: CatalogPurposeAction.UNDO_RETIRE,
} satisfies Record<CatalogPurposeInput['action'], CatalogPurposeAction>;
const workKinds = {
  board: CatalogWorkKind.WHITEBOARD,
  htmlPage: CatalogWorkKind.HTML_PAGE,
  workbook: CatalogWorkKind.WORKBOOK,
  document: CatalogWorkKind.DOCUMENT,
};

function createProjectService(request: CatalogRequest): CatalogProjectService {
  return {
    async resolve(projectId, signal) {
      const { project, purposes } = await request(
        wireService.method.resolveProject,
        { projectId },
        signal,
      );

      return { project, purposes: purposes.map(readPurpose) };
    },
    list: (input, signal) => request(wireService.method.listProjects, input, signal),
    async managePurpose(input, signal) {
      const { purpose, purposes, affectedWorks, created, catalogCursor } = await request(
        wireService.method.managePurpose,
        {
          ...input,
          action: purposeActions[input.action],
          workKind: input.workKind && workKinds[input.workKind],
        },
        signal,
      );

      return {
        purpose: purpose && readPurpose(purpose),
        purposes: purposes.map(readPurpose),
        affectedWorks,
        created,
        catalogCursor,
      };
    },
  };
}

export function createBoardCatalogService(
  post: CatalogPost,
  observeVisibility?: ObserveCatalogVisibility,
) {
  const request = createRequest(post);
  const {
    listBoards,
    waitForBoardCatalogChange,
    createBoard,
    duplicateBoard,
    getCatalogCommandReceipt,
    getBoardThumbnail,
  } = wireService.method;

  return {
    projects: createProjectService(request),
    folders: createCatalogFolderService(request),
    folderLifecycle: createFolderLifecycle(request),
    listWorks(input, signal?: AbortSignal) {
      return listCatalogWorks(request, input, false, signal);
    },
    async listBoards(input, signal?: AbortSignal) {
      const { boards, nextCursor, catalogCursor } = await request(
        listBoards,
        listInput(input),
        signal,
      );

      return {
        boards: readBoards(boards),
        nextCursor,
        ...(catalogCursor ? { catalogCursor } : {}),
      };
    },
    watchChanges(cursor, onChange, signal) {
      watchCatalogChanges(
        async (afterCursor, scope) => {
          const { catalogCursor } = await request(
            waitForBoardCatalogChange,
            { afterCursor },
            scope,
          );

          return catalogCursor;
        },
        cursor,
        onChange,
        signal,
        observeVisibility,
      );
    },
    async getBoardThumbnail(input, signal?: AbortSignal) {
      signal?.throwIfAborted();
      const response = await request(getBoardThumbnail, input, signal);
      signal?.throwIfAborted();
      return readThumbnail(response, input.revision);
    },
    async createBoard({ commandId, tagIds, ...input }, signal?: AbortSignal) {
      requireCommandId(commandId);

      const response = await request(
        createBoard,
        { ...input, commandId, tagIds: tagIds && [...tagIds] },
        signal,
      );

      return readReceipt(response.receipt, commandId);
    },
    async duplicateBoard({ sourceBoardId, commandId }, signal?: AbortSignal) {
      requireCommandId(commandId);
      if (!sourceBoardId.trim()) {
        throw new Error('Catalog source board ID is required.');
      }

      const response = await request(duplicateBoard, { sourceBoardId, commandId }, signal);
      const receipt = readReceipt(response.receipt, commandId);
      if (receipt.kind === 'created' && receipt.board.boardId === sourceBoardId) {
        throw new Error('Catalog duplicate receipt returned the source board ID.');
      }

      return receipt;
    },
    async getReceipt(commandId, signal?: AbortSignal) {
      requireCommandId(commandId);

      const response = await request(getCatalogCommandReceipt, { commandId }, signal);

      return readReceiptLookup(response, commandId, readReceipt);
    },
  } satisfies BoardCatalogService;
}
