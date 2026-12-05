import {
  acceptsHtmlPageSource,
  htmlPageIdentifier,
  htmlPageRevisionPageSize,
  htmlPageVersion,
  normalizeHtmlPageTitle,
  type ProjectPlacement,
  type HtmlPageChange,
  type HtmlPageEntry,
  type HtmlPageRejection,
  type HtmlPageSnapshot,
} from '../domain/index.js';
import type {
  HtmlNoteDetails,
  HtmlNoteCursor,
  HtmlNotePage,
  HtmlNote,
  NoteCommand,
  HtmlPageRepository,
  HtmlPageRevisionPage,
  HtmlPageWrite,
  HtmlPageWriteResult,
} from '../ports/index.js';

export type { HtmlPageChange, HtmlPageEntry, HtmlPageSnapshot } from '../domain/index.js';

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
    pageId: string,
    revision: bigint,
    source: string,
  ) => Promise<Uint8Array>;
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
export interface HtmlPageApplication {
  thumbnail(actor: HtmlPageActor, pageId: string, revision?: bigint): Promise<Uint8Array>;
  createNote(actor: HtmlPageActor, request: CreateNote): HtmlNote;
  deleteNote(
    actor: HtmlPageActor,
    pageId: string,
    noteId: string,
    commandId: string,
  ): { noteId: string };
  resolveNote(actor: HtmlPageActor, pageId: string, noteId: string, commandId: string): HtmlNote;
  getNote(actor: HtmlPageActor, pageId: string, noteId: string): { note: HtmlNote };
  listNotes(
    actor: HtmlPageActor,
    pageId: string,
    offset: number,
    cursor?: HtmlNoteCursor,
  ): HtmlNotePage;
  create(actor: HtmlPageActor, request: CreatePageRequest): HtmlPageSnapshot;
  get(actor: HtmlPageActor, pageId: string, revision?: bigint): HtmlPageSnapshot;
  save(actor: HtmlPageActor, request: SavePageRequest): HtmlPageSnapshot;
  manage(actor: HtmlPageActor, request: ManagePageRequest): HtmlPageEntry;
  listRevisions(
    actor: HtmlPageActor,
    pageId: string,
    beforeRevision: bigint | undefined,
    pageSize: number,
  ): HtmlPageRevisionPage;
}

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
): HtmlPageApplication {
  function writeContext(actorId: string, commandId: string, input: readonly unknown[]) {
    return {
      actorId,
      commandId: identifier(commandId),
      atMillis: BigInt(services.now()),
      fingerprint: services.fingerprint(JSON.stringify(input)),
    };
  }

  function writeNote(command: NoteCommand) {
    const result = repository.writeNote(command);
    if ('kind' in result) {
      throw new HtmlPageError(result.reason);
    }

    return result;
  }

  return {
    thumbnail(actor, pageId, requested) {
      const page = this.get(actor, pageId, requested);
      if (page.starter) {
        return Promise.resolve(new Uint8Array());
      }

      return services.renderThumbnail(pageId, page.revision, page.source);
    },
    createNote(actor, request) {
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

      return writeNote({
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
      });
    },
    deleteNote(actor, pageId, noteId, commandId) {
      const result = repository.deleteNote({
        ...writeContext(ownerId(actor), commandId, ['delete-note', pageId, noteId]),
        pageId: identifier(pageId),
        noteId: identifier(noteId),
      });

      if ('kind' in result) {
        throw new HtmlPageError(result.reason);
      }

      return result;
    },
    resolveNote(actor, pageId, noteId, commandId) {
      return writeNote({
        ...writeContext(ownerId(actor), commandId, ['resolve-note', pageId, noteId]),
        kind: 'resolve',
        pageId: identifier(pageId),
        noteId: identifier(noteId),
      });
    },
    getNote(actor, pageId, noteId) {
      return required(
        repository.getNote(ownerId(actor), identifier(pageId), identifier(noteId)),
        'notFound',
      );
    },
    listNotes(actor, pageId, offset, cursor) {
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
    create(actor, request) {
      const actorId = ownerId(actor);
      const pageTitle = title(request.title);
      const pageSource = source(request.source);
      const folderId = optionalIdentifier(request.folderId);
      const tagIds = [...new Set(request.tagIds ?? [])].sort();
      const explicitProject = request.projectId || request.hostRef;
      const command: HtmlPageWrite = {
        ...writeContext(actorId, request.commandId, [
          'create',
          pageTitle,
          folderId,
          pageSource,
          ...(request.starter ? [true] : []),
          ...(explicitProject || request.purposeNames?.length || tagIds.length
            ? [
                [
                  request.projectId,
                  request.hostRef?.hostId,
                  request.hostRef?.projectId,
                  [...new Set(request.purposeNames ?? [])].sort(),
                  ...(tagIds.length ? [tagIds] : []),
                ],
              ]
            : []),
        ]),
        kind: 'create',
        projectId: request.projectId,
        hostRef: request.hostRef,
        purposeNames: request.purposeNames,
        tagIds,
        starter: request.starter,
        createPageId: () => identifier(services.newPageId()),
        title: pageTitle,
        folderId,
        source: pageSource,
      };

      return { ...savedSnapshot(repository.write(command)), starter: request.starter };
    },
    get(actor, pageId, atRevision) {
      const result = repository.get(
        ownerId(actor),
        identifier(pageId),
        optionalRevision(atRevision),
      );

      return required(result, 'notFound');
    },
    save(actor, request) {
      const actorId = ownerId(actor);
      const pageId = identifier(request.pageId);
      const expectedRevision = revision(request.expectedRevision);
      const pageSource = source(request.source);
      const command: HtmlPageWrite = {
        ...writeContext(actorId, request.commandId, [
          'save',
          pageId,
          expectedRevision.toString(),
          pageSource,
        ]),
        kind: 'save',
        pageId,
        expectedRevision,
        source: pageSource,
      };

      return savedSnapshot(repository.write(command));
    },
    manage(actor, request) {
      const actorId = ownerId(actor);
      const pageId = identifier(request.pageId);
      const expectedEntryVersion = revision(request.expectedEntryVersion);
      const change = normalizeChange(request.change);
      const command: HtmlPageWrite = {
        ...writeContext(actorId, request.commandId, [
          'manage',
          pageId,
          expectedEntryVersion.toString(),
          change,
        ]),
        kind: 'manage',
        pageId,
        expectedEntryVersion,
        change,
      };

      return accepted(repository.write(command)).entry;
    },
    listRevisions(actor, pageId, beforeRevision, pageSize) {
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
