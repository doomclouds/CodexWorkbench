import {
  canAdvanceVersion,
  type Actor,
  type BoardEditDecision,
  type BoardEditIdentity,
  type BoardHeader,
  type BoardScene,
  type BoardVersionSummary,
  type ExportBoardCommand,
  type ExportBoardFileCommand,
  type ExportBoardResult,
  type ExportRenderCommand,
} from '../domain/index.js';
import type { BoardEditReader, BoardEditRepository } from '../ports/index.js';
import type { BoardChangePublication } from './board-content-changes.js';
import { payloadResults, requireAccess, currentBoard } from './board-read.js';
import { planBoardRestore } from './board-restore.js';
import {
  captureSnapshot,
  renderSnapshot,
  renderExportPng,
  type SvgPngRenderer,
} from './export-board.js';
import { runBoardEdit } from './run-board-edit.js';

export interface BoardHistoryPage {
  readonly currentRevision: bigint;
  readonly versions: readonly BoardVersionSummary[];
  readonly nextBeforeRevision?: bigint;
}

export interface RestoreBoardVersionCommand extends BoardEditIdentity {
  readonly revision: bigint;
  readonly expectedCurrentRevision: bigint;
  readonly scope: ExportBoardCommand['scope'];
}

export type BoardVersionExportResult =
  | Exclude<ExportBoardResult, { kind: 'stale' }>
  | { readonly kind: 'unavailable' };

export type BoardHistoryApplication = ReturnType<typeof createBoardHistoryApplication>;

const defaultPageSize = 20;
const maxPageSize = 50;

function baseline({ title, revision }: BoardHeader): BoardVersionSummary {
  return { title, revision, kind: 'baseline', changedObjectCount: 0 };
}

function readVersion(reader: BoardEditReader, board: BoardHeader, revision: bigint) {
  if (revision < 0n || revision > board.revision) {
    return undefined;
  }

  return (
    reader.getVersion(board.boardId, revision) ??
    (revision === board.revision ? baseline(board) : undefined)
  );
}

function versionPage(
  reader: BoardEditReader,
  board: BoardHeader,
  before: bigint | undefined,
  limit: number,
): BoardHistoryPage {
  const earlierThan = before !== undefined && before <= board.revision ? before : undefined;
  const found = reader.listVersions(board.boardId, earlierThan, limit + 1);
  const versions =
    found.length === 0 && earlierThan === undefined
      ? [readVersion(reader, board, board.revision) ?? baseline(board)]
      : found;
  const page = versions.slice(0, limit);

  return {
    currentRevision: board.revision,
    versions: page,
    nextBeforeRevision: versions.length > limit ? page.at(-1)?.revision : undefined,
  };
}

function restorePlan(
  reader: BoardEditReader,
  board: BoardHeader,
  { expectedCurrentRevision, revision, scope }: RestoreBoardVersionCommand,
): BoardEditDecision {
  if (expectedCurrentRevision !== board.revision) {
    return { kind: 'conflict', boardRevision: board.revision };
  }
  if (!canAdvanceVersion(board.revision) || !readVersion(reader, board, revision)) {
    return { kind: 'rejected', reason: 'versionUnavailable' };
  }

  return planBoardRestore(reader, board, revision, scope);
}

export function createBoardHistoryApplication(
  repository: BoardEditRepository,
  now: () => number,
  renderPng?: SvgPngRenderer,
  boardChanges?: BoardChangePublication,
) {
  function readSaved<T>(
    actor: Actor,
    boardId: string,
    revision: bigint,
    read: (reader: BoardEditReader, board: BoardHeader) => T,
  ) {
    return repository.read((reader) => {
      requireAccess(reader, actor, boardId);
      const version = readVersion(reader, currentBoard(reader, boardId), revision);

      return version && read(reader, { boardId, title: version.title, revision });
    });
  }

  function exportSavedVersion(
    actor: Actor,
    command: ExportRenderCommand,
  ): BoardVersionExportResult {
    const snapshot = readSaved(actor, command.boardId, command.expectedRevision, (reader, board) =>
      captureSnapshot({ kind: 'saved', reader }, command, board),
    );

    if (!snapshot) {
      return { kind: 'unavailable' };
    }

    const result = renderSnapshot(repository, actor, command, snapshot);
    return result.kind === 'stale' ? { kind: 'unavailable' } : result;
  }

  return {
    listVersions(actor: Actor, boardId: string, before?: bigint, limit = defaultPageSize) {
      return repository.read((reader) => {
        requireAccess(reader, actor, boardId);
        const pageSize = Math.max(1, Math.min(maxPageSize, limit || defaultPageSize));

        return versionPage(reader, currentBoard(reader, boardId), before, pageSize);
      });
    },
    getVersionScene(actor: Actor, boardId: string, revision: bigint): BoardScene | undefined {
      return readSaved(actor, boardId, revision, (reader, board) => ({
        board,
        access: { canEdit: false },
        objects: reader.listVersionObjects(boardId, revision),
      }));
    },
    getVersionPayloads(
      actor: Actor,
      boardId: string,
      revision: bigint,
      objectIds: readonly string[],
    ) {
      return readSaved(actor, boardId, revision, (reader) =>
        payloadResults(
          objectIds,
          reader.getVersionPayloads(boardId, revision, [...new Set(objectIds)]),
        ),
      );
    },
    restoreVersion(actor: Actor, command: RestoreBoardVersionCommand, signature: string) {
      const { boardId, commandId, revision } = command;
      const commit = {
        boardId,
        commandId,
        signature,
        kind: 'restore',
        savedAtMillis: now(),
        sourceRevision: revision,
      } as const;

      return runBoardEdit(
        repository,
        actor,
        commit,
        (writer, board) => restorePlan(writer, board, command),
        boardChanges,
      );
    },
    exportVersion(actor: Actor, command: ExportBoardCommand) {
      return exportSavedVersion(actor, command);
    },
    async exportVersionFile(
      actor: Actor,
      command: ExportBoardFileCommand,
    ): Promise<BoardVersionExportResult> {
      const { format } = command;
      if (format === 'zip') {
        return { kind: 'rejected', reason: 'unsupported' };
      }

      const source = exportSavedVersion(actor, { ...command, format });
      if (format !== 'png' || source.kind === 'unavailable') {
        return source;
      }

      const result = await renderExportPng(source, renderPng, () => {
        repository.read((reader) => requireAccess(reader, actor, command.boardId));
      });

      return result.kind === 'stale' ? { kind: 'unavailable' } : result;
    },
  };
}
