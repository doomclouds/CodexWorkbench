import type {
  Actor,
  BoardScene,
  CommandReceipt,
  ExportBoardCommand,
  ExportBoardFileCommand,
  ExportBoardResult,
  ExportRenderCommand,
  MoveCommand,
  PayloadResult,
} from '../domain/index.js';
import { readSafeSvgImage, validateSvgSource } from '../domain/index.js';
import type { WhiteboardReader, WhiteboardRepository } from '../ports/index.js';
import { publishBoardContentChange, type BoardChangePublication } from './board-content-changes.js';
import { payloadResults, requireAccess, currentBoard } from './board-read.js';
import {
  captureSnapshot,
  renderSnapshot,
  renderExportPng,
  type SvgPngRenderer,
} from './export-board.js';
import { executeMove } from './move-objects.js';
import { createSvgPreviewReader, type SvgPreviewCache } from './svg-previews.js';

export { createBoardBackup } from './export-backup.js';
export { prepareBoardAsset, readArchivedSvgImage } from './prepare-board-image.js';
export { agentWriteBounds } from './agent-board-write-scope.js';
export {
  createBoardAgentWriteApplication,
  maximumAgentBoardWriteOperations,
  type BoardAgentWriteApplication,
} from './agent-board-write.js';

export { BoardSuggestionError, createBoardSuggestionApplication } from './board-suggestions.js';
export { hasBoardSuggestionAssetReference } from './suggestion-asset-references.js';
export type { BoardContentChange } from './board-content-changes.js';
export type { BoardSuggestionApplication } from './board-suggestions.js';
export type {
  BoardReviewActor,
  BoardReviewOrigin,
  BoardReviewSource,
  BoardSuggestion,
  BoardSuggestionEdit,
  BoardSuggestionOptionDraft,
  BoardSuggestionOperation,
  BoardSuggestionPreview,
} from '../domain/index.js';
export type { BoardCreationAttachment } from '../domain/index.js';
export type {
  BoardEditReceipt,
  BoardEditRejection,
  BoardObject,
  BoardScene,
  BoardVersionSummary,
  ContentOperation,
  CommandReceipt,
  ConnectorDetail,
  ConnectorEndpoint,
  ConnectorHead,
  ConnectorPort,
  ExportBoardCommand,
  ExportBoardFileCommand,
  ExportBoardResult,
  Geometry,
  GeometryDetail,
  GeometryLayerDirection,
  GeometryObjectChange,
  GeometryOperation,
  GeometryTransformKind,
  ImageOperation,
  VideoOperation,
  JsonObject,
  JsonValue,
  MoveCommand,
  MoveRejectionReason,
  MoveTarget,
  PayloadRecord,
  PayloadResult,
  Point,
  TodoContentEdit,
  TodoContentPlacement,
  TodoContentSource,
} from '../domain/index.js';
export { createBoardEditorApplication, type BoardEditorApplication } from './board-editor.js';
export {
  createBoardHistoryApplication,
  type BoardHistoryApplication,
  type BoardVersionExportResult,
  type RestoreBoardVersionCommand,
} from './board-history.js';
export { WhiteboardAccessError } from './board-read.js';
export { isSvgPreviewEdge, svgPreviewEdges } from './svg-previews.js';
export type { SvgPreviewTarget } from './svg-previews.js';

export function isWhiteboardSvgSource(source: string): boolean {
  return validateSvgSource(source).kind === 'updated';
}

export function readWhiteboardSvgImage(source: string) {
  return readSafeSvgImage(new TextEncoder().encode(source));
}

export type WhiteboardApplication = ReturnType<typeof createWhiteboardApplication>;

interface WhiteboardApplicationOptions {
  readonly boardChanges?: BoardChangePublication;
  readonly svgPreviewCache?: SvgPreviewCache;
  readonly renderPng?: SvgPngRenderer;
  readonly exportArchive?: (
    actor: Actor,
    command: ExportBoardFileCommand,
  ) => Promise<ExportBoardResult>;
}

const maxPayloadPageIds = 192;
const maxPayloadPageBytes = 512 * 1_024;
const legacyPayloadPageIds = 48;

function readPayloadResults(
  reader: WhiteboardReader,
  boardId: string,
  objectIds: readonly string[],
): readonly PayloadResult[] {
  if (!objectIds.length) {
    return [];
  }

  return payloadResults(objectIds, reader.getPayloads(boardId, [...new Set(objectIds)]));
}

function payloadPageSize(
  reader: WhiteboardReader,
  boardId: string,
  objectIds: readonly string[],
  maximumBytes: number,
) {
  const limit = Math.min(objectIds.length, maxPayloadPageIds);
  if (!reader.payloadByteSize) {
    return Math.min(limit, legacyPayloadPageIds);
  }

  const budget = BigInt(Math.min(maxPayloadPageBytes, maximumBytes));
  if (limit <= 1 || reader.payloadByteSize(boardId, objectIds.slice(0, limit)) <= budget) {
    return limit;
  }

  let first = 1;
  let end = limit;
  while (end - first > 1) {
    const middle = Math.floor((first + end) / 2);
    if (reader.payloadByteSize(boardId, objectIds.slice(0, middle)) <= budget) {
      first = middle;
    } else {
      end = middle;
    }
  }

  return first;
}

export function createWhiteboardApplication(
  repository: WhiteboardRepository,
  now?: () => number,
  { boardChanges, renderPng, exportArchive, svgPreviewCache }: WhiteboardApplicationOptions = {},
) {
  function exportBoard(actor: Actor, command: ExportRenderCommand) {
    const snapshot = repository.read((reader) => {
      requireAccess(reader, actor, command.boardId);
      return captureSnapshot(
        { kind: 'live', reader },
        command,
        currentBoard(reader, command.boardId),
      );
    });

    return renderSnapshot(repository, actor, command, snapshot);
  }

  return {
    ...(svgPreviewCache && { getSvgPreviews: createSvgPreviewReader(repository, svgPreviewCache) }),
    getBoardScene(actor: Actor, boardId: string, allowTrashedOwner = false): BoardScene {
      return repository.read((reader) => {
        const access = requireAccess(reader, actor, boardId, allowTrashedOwner);
        const board = currentBoard(reader, boardId);

        return {
          board,
          access,
          objects: reader.listObjects(boardId),
          customColors: reader.getBoardCustomColors(boardId),
        };
      });
    },
    getObjectPayloads(
      actor: Actor,
      boardId: string,
      objectIds: readonly string[],
      allowTrashedOwner = false,
    ) {
      return repository.read((reader) => {
        requireAccess(reader, actor, boardId, allowTrashedOwner);
        return readPayloadResults(reader, boardId, objectIds);
      });
    },
    getObjectPayloadPage(
      actor: Actor,
      boardId: string,
      objectIds: readonly string[],
      maximumBytes: number,
      allowTrashedOwner = false,
    ): { results: readonly PayloadResult[]; deferredObjectIds: readonly string[] } {
      return repository.read((reader) => {
        requireAccess(reader, actor, boardId, allowTrashedOwner);
        const size = payloadPageSize(reader, boardId, objectIds, maximumBytes);

        return {
          results: readPayloadResults(reader, boardId, objectIds.slice(0, size)),
          deferredObjectIds: objectIds.slice(size),
        };
      });
    },
    moveObjects(actor: Actor, command: MoveCommand) {
      const receipt = repository.write((writer) => executeMove(writer, actor, command, now));

      return publishBoardContentChange(receipt, boardChanges);
    },
    getCommandReceipt(
      actor: Actor,
      boardId: string,
      commandId: string,
    ): CommandReceipt | undefined {
      return repository.read((reader) => {
        requireAccess(reader, actor, boardId);

        return reader.getReceipt(boardId, actor.id, commandId)?.receipt;
      });
    },
    exportBoard: (actor: Actor, command: ExportBoardCommand) => exportBoard(actor, command),
    async exportBoardFile(
      actor: Actor,
      command: ExportBoardFileCommand,
    ): Promise<ExportBoardResult> {
      const { format } = command;
      if (format === 'zip') {
        return exportArchive?.(actor, command) ?? { kind: 'rejected', reason: 'unsupported' };
      }

      const source = exportBoard(actor, { ...command, format });
      if (format === 'png') {
        return renderExportPng(source, renderPng, () => {
          repository.read((reader) => requireAccess(reader, actor, command.boardId));
        });
      }

      return source;
    },
  };
}
