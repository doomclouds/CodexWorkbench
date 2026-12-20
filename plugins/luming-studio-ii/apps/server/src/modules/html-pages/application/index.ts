import {
  acceptsHtmlPageSource,
  htmlPageIdentifier,
  htmlPageRevisionPageSize,
  htmlPageVersion,
  normalizeHtmlPageTitle,
  type ProjectPlacement,
  type HtmlPageChange,
  type HtmlPageRejection,
  type HtmlPageSnapshot,
} from '../domain/index.js';
import type {
  HtmlPageRejected,
  HtmlNoteDetails,
  HtmlNoteCursor,
  HtmlPageRepository,
  HtmlPageWriteResult,
} from '../ports/index.js';
import { createHtmlThumbnailRenderer, type CancelIfUnused } from './thumbnail-renderer.js';

export type { HtmlPageEntry, HtmlPageSnapshot } from '../domain/index.js';
export { createHtmlThumbnailRenderer } from './thumbnail-renderer.js';

interface HtmlPageActor {
  readonly id: string;
  readonly kind?: 'human' | 'agent';
  readonly guestScope?: unknown;
}

interface HtmlPageServices {
  readonly now: () => number;
  readonly newPageId: () => string;
  readonly fingerprint: (payload: string) => string;
  readonly renderThumbnail: (
    source: string,
    cancelIfUnused: CancelIfUnused,
  ) => Promise<Uint8Array | undefined>;
}

interface CreatePageRequest extends ProjectPlacement {
  readonly commandId: string;
  readonly title: string;
  readonly folderId?: string;
  readonly source: string;
  readonly starter?: boolean;
}

interface SavePageRequest {
  readonly pageId: string;
  readonly commandId: string;
  readonly expectedRevision?: bigint;
  readonly source: string;
}

interface ManagePageRequest {
  readonly pageId: string;
  readonly commandId: string;
  readonly expectedEntryVersion?: bigint;
  readonly change: HtmlPageChange;
}

type CreateNote = HtmlNoteDetails & {
  commandId: string;
  pageId: string;
  revision?: bigint;
};
export type HtmlPageApplication = ReturnType<typeof createHtmlPageApplication>;

type HtmlPageErrorReason = HtmlPageRejection | 'forbidden' | 'invalid' | 'sourceTooLarge';

export class HtmlPageError extends Error {
  constructor(readonly reason: HtmlPageErrorReason) {
    super(reason);
  }
}

function required<T>(value: T | undefined, reason: HtmlPageErrorReason): T {
  if (value === undefined) {
    throw new HtmlPageError(reason);
  }

  return value;
}

function ownerId(actor: HtmlPageActor) {
  if (actor.kind === 'agent' || actor.guestScope !== undefined) {
    throw new HtmlPageError('forbidden');
  }

  return required(htmlPageIdentifier(actor.id), 'forbidden');
}

function identifier(value: string): string {
  return required(htmlPageIdentifier(value), 'invalid');
}

function optionalIdentifier(value: string | undefined): string | undefined {
  return value === undefined ? undefined : identifier(value);
}

function title(value: string): string {
  return required(normalizeHtmlPageTitle(value), 'invalid');
}

function source(value: string): string {
  if (!acceptsHtmlPageSource(value)) {
    throw new HtmlPageError('sourceTooLarge');
  }

  return value;
}

function revision(value: bigint | undefined): bigint {
  return required(htmlPageVersion(value), 'invalid');
}

function optionalRevision(value: bigint | undefined): bigint | undefined {
  return value === undefined ? undefined : revision(value);
}

function normalizeTargets(targets: HtmlNoteDetails['targets']) {
  if (targets.length > 8) {
    throw new HtmlPageError('invalid');
  }

  return targets.map(({ nodeId, selector, tag, excerpt }) => {
    const validIdentity = nodeId.length <= 128 && selector.length <= 512;
    if (!validIdentity || tag.length > 64 || excerpt.length > 256) {
      throw new HtmlPageError('invalid');
    }

    return { nodeId, selector, tag, excerpt };
  });
}

function normalizeChange(change: HtmlPageChange): HtmlPageChange {
  switch (change.kind) {
    case 'title':
      return { kind: 'title', title: title(change.title) };
    case 'move':
      return {
        kind: 'move',
        folderId: optionalIdentifier(change.folderId),
        ...(change.projectId && { projectId: identifier(change.projectId) }),
      };
    case 'pinned':
    case 'purge':
    case 'restore':
    case 'trash':
      return change;
  }
}

function accepted(result: HtmlPageWriteResult): Exclude<HtmlPageWriteResult, { kind: 'rejected' }> {
  if (result.kind === 'rejected') {
    throw new HtmlPageError(result.reason);
  }

  return result;
}

function savedSnapshot(result: HtmlPageWriteResult): HtmlPageSnapshot {
  const { entry, body } = accepted(result);
  if (!body) {
    throw new Error('The HTML page save receipt is missing its body revision.');
  }

  return { entry, ...body };
}

export function createHtmlPageApplication(
  repository: HtmlPageRepository,
  services: HtmlPageServices,
) {
  const renderThumbnail = createHtmlThumbnailRenderer(services.renderThumbnail);
  function writeContext(actorId: string, commandId: string, input: readonly unknown[]) {
    return {
      actorId,
      commandId: identifier(commandId),
      atMillis: BigInt(services.now()),
      fingerprint: services.fingerprint(JSON.stringify(input)),
    };
  }

  function noteResult<T extends { noteId: string }>(result: T | HtmlPageRejected) {
    if ('kind' in result) {
      throw new HtmlPageError(result.reason);
    }

    return result;
  }

  function get(actor: HtmlPageActor, pageId: string, atRevision?: bigint) {
    return required(
      repository.get(ownerId(actor), identifier(pageId), optionalRevision(atRevision)),
      'notFound',
    );
  }

  return {
    get,
    thumbnail(
      actor: HtmlPageActor,
      pageId: string,
      requested: bigint | undefined,
      disconnected: () => boolean,
    ) {
      const page = get(actor, pageId, requested);
      if (page.starter) {
        return Promise.resolve(new Uint8Array());
      }

      return renderThumbnail(pageId, page.revision, page.source, disconnected);
    },
    createNote(actor: HtmlPageActor, request: CreateNote) {
      const actorId = ownerId(actor);
      const pageId = identifier(request.pageId);
      const version = revision(request.revision);
      const { x, y, width, height, viewportWidth, viewportHeight } = request;
      if (request.scroll && ![request.scroll.x, request.scroll.y].every(Number.isFinite)) {
        throw new HtmlPageError('invalid');
      }

      const details = {
        ...(request.scroll && { scroll: { x: request.scroll.x, y: request.scroll.y } }),
        targets: normalizeTargets(request.targets),
        text: request.text.trim(),
        steps: request.steps.trim(),
        viewportWidth,
        viewportHeight,
        x,
        y,
        width,
        height,
      };
      const validText =
        details.text.length > 0 && details.text.length <= 4000 && details.steps.length <= 4000;
      const validViewport = [viewportWidth, viewportHeight].every(
        (v) => Number.isInteger(v) && v > 0 && v <= 65535,
      );
      const unitCoordinates = [x, y, width, height].every(
        (v) => Number.isFinite(v) && v >= 0 && v <= 1,
      );
      const inViewport =
        unitCoordinates && x + width <= 1 + Number.EPSILON && y + height <= 1 + Number.EPSILON;

      if (!validText || !validViewport || !inViewport) {
        throw new HtmlPageError('invalid');
      }

      return noteResult(
        repository.writeNote({
          ...writeContext(actorId, request.commandId, [
            'create-note',
            pageId,
            version.toString(),
            details,
          ]),
          kind: 'create',
          pageId,
          noteId: identifier(services.newPageId()),
          revision: version,
          details,
        }),
      );
    },
    deleteNote(actor: HtmlPageActor, pageId: string, noteId: string, commandId: string) {
      return noteResult(
        repository.deleteNote({
          ...writeContext(ownerId(actor), commandId, ['delete-note', pageId, noteId]),
          pageId: identifier(pageId),
          noteId: identifier(noteId),
        }),
      );
    },
    resolveNote(actor: HtmlPageActor, pageId: string, noteId: string, commandId: string) {
      return noteResult(
        repository.writeNote({
          ...writeContext(ownerId(actor), commandId, ['resolve-note', pageId, noteId]),
          kind: 'resolve',
          pageId: identifier(pageId),
          noteId: identifier(noteId),
        }),
      );
    },
    getNote(actor: HtmlPageActor, pageId: string, noteId: string) {
      return required(
        repository.getNote(ownerId(actor), identifier(pageId), identifier(noteId)),
        'notFound',
      );
    },
    listNotes(actor: HtmlPageActor, pageId: string, offset: number, cursor?: HtmlNoteCursor) {
      const actorId = ownerId(actor);
      if (cursor) {
        const first = cursor.createdAtMillis === 0n && cursor.noteId === '';
        const validNote = first || htmlPageIdentifier(cursor.noteId) !== undefined;
        if (offset !== 0 || htmlPageVersion(cursor.createdAtMillis) === undefined || !validNote) {
          throw new HtmlPageError('invalid');
        }
      }
      return required(
        repository.listNotes(actorId, identifier(pageId), offset, cursor),
        'notFound',
      );
    },
    create(actor: HtmlPageActor, request: CreatePageRequest): HtmlPageSnapshot {
      const actorId = ownerId(actor);
      const pageTitle = title(request.title);
      const pageSource = source(request.source);
      const folderId = optionalIdentifier(request.folderId);
      const tagIds = [...new Set(request.tagIds ?? [])].sort();
      const { projectId, hostRef, purposeNames, starter } = request;
      const fields: unknown[] = ['create', pageTitle, folderId, pageSource];
      if (starter) {
        fields.push(true);
      }
      const tags = purposeNames?.length || tagIds.length;
      if (projectId || hostRef || tags) {
        fields.push([
          projectId,
          hostRef?.hostId,
          hostRef?.projectId,
          [...new Set(purposeNames ?? [])].sort(),
          ...(tagIds.length ? [tagIds] : []),
        ]);
      }

      const result = repository.write({
        ...writeContext(actorId, request.commandId, fields),
        kind: 'create',
        projectId,
        hostRef,
        purposeNames,
        tagIds,
        starter,
        createPageId: () => identifier(services.newPageId()),
        title: pageTitle,
        folderId,
        source: pageSource,
      });

      return { ...savedSnapshot(result), starter };
    },
    save(actor: HtmlPageActor, request: SavePageRequest) {
      const actorId = ownerId(actor);
      const pageId = identifier(request.pageId);
      const expectedRevision = revision(request.expectedRevision);
      const pageSource = source(request.source);
      const fields = ['save', pageId, expectedRevision.toString(), pageSource];

      return savedSnapshot(
        repository.write({
          ...writeContext(actorId, request.commandId, fields),
          kind: 'save',
          pageId,
          expectedRevision,
          source: pageSource,
        }),
      );
    },
    manage(actor: HtmlPageActor, request: ManagePageRequest) {
      const actorId = ownerId(actor);
      const pageId = identifier(request.pageId);
      const expectedEntryVersion = revision(request.expectedEntryVersion);
      const change = normalizeChange(request.change);
      const fields = ['manage', pageId, expectedEntryVersion.toString(), change];

      return accepted(
        repository.write({
          ...writeContext(actorId, request.commandId, fields),
          kind: 'manage',
          pageId,
          expectedEntryVersion,
          change,
        }),
      ).entry;
    },
    listRevisions(
      actor: HtmlPageActor,
      pageId: string,
      beforeRevision: bigint | undefined,
      pageSize: number,
    ) {
      const result = repository.listRevisions(
        ownerId(actor),
        identifier(pageId),
        optionalRevision(beforeRevision),
        htmlPageRevisionPageSize(pageSize),
      );

      return required(result, 'notFound');
    },
  };
}
