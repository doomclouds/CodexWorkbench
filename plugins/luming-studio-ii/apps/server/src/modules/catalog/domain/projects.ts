export interface CatalogHostRef {
  readonly hostId: string;
  readonly projectId: string;
  readonly label: string;
  readonly path?: string;
}
export interface ProjectPlacement {
  readonly projectId?: string;
  readonly hostRef?: CatalogHostRef;
  readonly purposeNames?: readonly string[];
  readonly tagIds?: readonly string[];
}
export interface CatalogProject {
  readonly projectId: string;
  readonly name: string;
  readonly hostRef: CatalogHostRef;
  readonly archived: boolean;
}
export interface CatalogPurpose {
  readonly purposeId: string;
  readonly name: string;
  readonly retired: boolean;
  readonly version: bigint;
  readonly color: string;
  readonly affectedWorks?: number;
}
export interface WorkPlacement {
  readonly projectId?: string;
  readonly projectName?: string;
  readonly folderId?: string;
  readonly purposes?: readonly CatalogPurpose[];
  readonly nextTagOffset?: number;
}
export type CatalogTagFilter =
  | { readonly ids: readonly string[]; readonly match: 'all' | 'any' }
  | { readonly untaggedOnly: true };

export interface ProjectScope {
  readonly projectId?: string;
  readonly folderId?: string;
  readonly includeDescendants?: boolean;
  readonly unassignedOnly?: boolean;
  readonly tagFilter?: CatalogTagFilter;
  readonly includeWorkbooks?: boolean;
  readonly includeDocuments?: boolean;
  readonly kinds?: readonly ('board' | 'htmlPage' | 'workbook' | 'document')[];
}
export interface ProjectPageRequest {
  readonly includeArchived?: boolean;
  readonly pageSize: number;
  readonly offset?: number;
}
export interface ProjectLookup {
  readonly projectId?: string;
  readonly hostRef?: CatalogHostRef;
}
export interface ProjectPage {
  readonly projects: readonly CatalogProject[];
  readonly nextOffset?: number;
}
export interface ResolvedProject {
  readonly project?: CatalogProject;
  readonly purposes: readonly CatalogPurpose[];
  readonly hostMetadataChanged?: boolean;
}
export type PurposeAction =
  | 'list'
  | 'enable'
  | 'create'
  | 'update'
  | 'attach'
  | 'detach'
  | 'preview_retire'
  | 'retire'
  | 'undo_retire';
export interface PurposeRequest {
  readonly projectId: string;
  readonly action: PurposeAction;
  readonly purposeId?: string;
  readonly name?: string;
  readonly color?: string;
  readonly workId?: string;
  readonly workKind?: 'board' | 'htmlPage' | 'workbook' | 'document';
  readonly expectedVersion?: bigint;
  readonly commandId?: string;
}
export interface PurposeResult {
  readonly purposes: readonly CatalogPurpose[];
  readonly purpose?: CatalogPurpose;
  readonly affectedWorks: number;
  readonly created?: boolean;
}
