import {
  acceptsHtmlPageSource,
  htmlPageIdentifier,
  htmlPageRevisionPageSize,
  htmlPageVersion,
  normalizeHtmlPageTitle,
  type HtmlPageChange,
  type HtmlPageEntry,
  type HtmlPageRejection,
  type HtmlPageSnapshot,
} from '../domain/index.js';
import type {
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
}

interface CreatePageRequest {
  readonly commandId: string;
  readonly title: string;
  readonly folderId?: string;
  readonly source: string;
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

export interface HtmlPageApplication {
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

function normalizeChange(change: HtmlPageChange): HtmlPageChange {
  switch (change.kind) {
    case 'title':
      return { kind: 'title', title: title(change.title) };
    case 'move':
      return { kind: 'move', folderId: optionalIdentifier(change.folderId) };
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

  return {
    create(actor, request) {
      const actorId = ownerId(actor);
      const pageTitle = title(request.title);
      const pageSource = source(request.source);
      const folderId = optionalIdentifier(request.folderId);
      const command: HtmlPageWrite = {
        ...writeContext(actorId, request.commandId, ['create', pageTitle, folderId, pageSource]),
        kind: 'create',
        createPageId: () => identifier(services.newPageId()),
        title: pageTitle,
        folderId,
        source: pageSource,
      };

      return savedSnapshot(repository.write(command));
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
