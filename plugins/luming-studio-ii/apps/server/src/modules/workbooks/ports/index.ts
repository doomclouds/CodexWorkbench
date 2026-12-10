import type { WorkbookEntryChange, WorkbookSheet, WorkbookSnapshot } from '../domain/index.js';

interface WriteContext {
  readonly actorId: string;
  readonly commandId: string;
  readonly fingerprint: string;
  readonly atMillis: bigint;
}

export interface CreateWorkbook extends WriteContext {
  readonly title: string;
  readonly folderId?: string | undefined;
  readonly projectId?: string | undefined;
  readonly tagIds: readonly string[];
  readonly initialize: () => {
    readonly workbookId: string;
    readonly sheets: readonly WorkbookSheet[];
  };
}

export interface WriteWorkbook extends WriteContext {
  readonly workbookId: string;
  readonly expectedRevision: bigint;
  readonly update: (sheets: readonly WorkbookSheet[]) => readonly WorkbookSheet[];
}

export interface ManageWorkbook extends WriteContext {
  readonly workbookId: string;
  readonly expectedEntryVersion: bigint;
  readonly change: WorkbookEntryChange;
}

export interface WorkbookRepository {
  create(command: CreateWorkbook): WorkbookSnapshot;
  get(actorId: string, workbookId: string, revision?: bigint): WorkbookSnapshot;
  update(command: WriteWorkbook): WorkbookSnapshot;
  manage(command: ManageWorkbook): WorkbookSnapshot;
}
