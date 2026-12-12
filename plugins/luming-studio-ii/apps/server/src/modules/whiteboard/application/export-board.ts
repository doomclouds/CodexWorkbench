import {
  maxExportFileBytes,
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
import type { BoardEditReader, WhiteboardReader, WhiteboardRepository } from '../ports/index.js';
import { requireAccess } from './board-read.js';
import { byObjectId, objectIds } from './object-index.js';
import { captureExportAssets } from './export-assets.js';

type ExportSource =
  | { kind: 'live'; reader: WhiteboardReader }
  | { kind: 'saved'; reader: BoardEditReader };

type CapturedExport = BoardExportSnapshot | BoardExportRejection | BoardExportStale;

const maxExportObjects = 10000;
const maxSnapshotObjects = 20000;

export function captureSnapshot(
  source: ExportSource,
  command: ExportRenderCommand,
  board: BoardExportSnapshot['board'],
): CapturedExport {
  if (board.revision !== command.expectedRevision) {
    return { kind: 'stale', revision: board.revision };
  }

  const objects =
    source.kind === 'saved'
      ? source.reader.listVersionObjects(command.boardId, board.revision)
      : source.reader.listObjects(command.boardId, maxSnapshotObjects + 1);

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
  const rows =
    source.kind === 'saved'
      ? source.reader.getVersionPayloads(command.boardId, board.revision, ids)
      : source.reader.getPayloads(command.boardId, ids);
  const payloadById = byObjectId(rows);
  const payloads = ids.flatMap((id) => payloadById.get(id) ?? []);
  const assets = captureExportAssets(source.reader, command.boardId, payloads, command.format);
  if ('kind' in assets) {
    return assets;
  }

  return { board, objects: selected, geometry, payloads, assets };
}

export function renderSnapshot(
  repository: WhiteboardRepository,
  actor: Actor,
  command: ExportRenderCommand,
  snapshot: CapturedExport,
): ExportBoardResult {
  if ('kind' in snapshot) {
    return snapshot;
  }

  const file = renderExportFile(snapshot, command);
  if (file.kind === 'file' || file.kind === 'browserPng') {
    repository.read((reader) => requireAccess(reader, actor, command.boardId));
  }

  return file;
}

export type SvgPngRenderer = (svg: string) => Promise<Uint8Array | undefined>;

export async function renderExportPng(
  source: ExportBoardResult,
  render: SvgPngRenderer | undefined,
  assertAccess: () => void,
): Promise<ExportBoardResult> {
  if (source.kind !== 'file') {
    return source;
  }
  if (!render) {
    return { kind: 'rejected', reason: 'unsupported' };
  }

  const content = await render(new TextDecoder().decode(source.content));
  if (!content || !content.byteLength || content.byteLength > maxExportFileBytes) {
    return { kind: 'rejected', reason: 'tooLarge' };
  }

  assertAccess();

  return {
    ...source,
    filename: source.filename.slice(0, -4) + '.png',
    mimeType: 'image/png',
    content,
  };
}
