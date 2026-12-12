import {
  renderExportFile,
  selectExportObjects,
  selectExportRectangle,
  type Actor,
  type BoardExportRejection,
  type BoardExportSnapshot,
  type BoardExportStale,
  type ExportRenderCommand,
  type ExportBoardResult,
} from '../domain/index.js';
import type { WhiteboardReader, WhiteboardRepository } from '../ports/index.js';
import { currentBoard, requireAccess } from './board-read.js';
import { byObjectId, objectIds } from './object-index.js';
import { captureExportAssets } from './export-assets.js';

type CapturedExport = BoardExportSnapshot | BoardExportRejection | BoardExportStale;

const maxExportObjects = 10000;
const maxSnapshotObjects = 20000;

function captureSnapshot(
  reader: WhiteboardReader,
  command: ExportRenderCommand,
  board: BoardExportSnapshot['board'],
): CapturedExport {
  if (board.revision !== command.expectedRevision) {
    return { kind: 'stale', revision: board.revision };
  }

  const objects = reader.listObjects(command.boardId, maxSnapshotObjects + 1);
  if (objects.length > maxSnapshotObjects) {
    return { kind: 'rejected', reason: 'tooLarge' };
  }

  const geometry = byObjectId(objects);
  const selected = command.rectangle
    ? selectExportRectangle(objects, geometry, command.rectangle)
    : selectExportObjects(objects, geometry, command.scope);

  if ('kind' in selected) {
    return selected;
  }
  if (selected.length > maxExportObjects) {
    return { kind: 'rejected', reason: 'tooLarge' };
  }

  const ids = objectIds(selected);
  const rows = reader.getPayloads(command.boardId, ids);
  const payloadById = byObjectId(rows);
  const payloads = ids.flatMap((id) => payloadById.get(id) ?? []);
  const assets = captureExportAssets(reader, command.boardId, payloads, command.format);
  if ('kind' in assets) {
    return assets;
  }

  return { board, objects: selected, geometry, payloads, assets };
}

export function executeBoardExport(
  repository: Pick<WhiteboardRepository, 'read'>,
  actor: Actor,
  command: ExportRenderCommand,
): ExportBoardResult {
  const snapshot = repository.read((reader) => {
    requireAccess(reader, actor, command.boardId);

    return captureSnapshot(reader, command, currentBoard(reader, command.boardId));
  });

  if ('kind' in snapshot) {
    return snapshot;
  }

  const file = renderExportFile(snapshot, command);
  if (file.kind === 'file' || file.kind === 'browserPng') {
    repository.read((reader) => requireAccess(reader, actor, command.boardId));
  }

  return file;
}
