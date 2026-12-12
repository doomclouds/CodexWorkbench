import type { CatalogContentEntry, CatalogEntryChange } from '../../catalog/domain/index.js';

export type { ProjectPlacement } from '../../catalog/domain/index.js';

export interface HtmlPageEntry extends CatalogContentEntry {
  readonly pageId: string;
}

export interface HtmlPageSnapshot {
  readonly entry: HtmlPageEntry;
  readonly revision: bigint;
  readonly source: string;
  readonly starter?: boolean;
}

export interface HtmlPageRevision {
  readonly revision: bigint;
  readonly updatedAtMillis: bigint;
}

export type HtmlPageChange = CatalogEntryChange;

export type HtmlPageRejection =
  | 'notFound'
  | 'folderNotFound'
  | 'versionConflict'
  | 'commandConflict'
  | 'invalidLifecycle';

export const maxHtmlPageSourceBytes = 900 * 1024;
export const maxHtmlPageVersion = (1n << 63n) - 1n;
const maximumTitleLength = 200;
const maximumIdentifierLength = 128;
const maximumRevisionPageSize = 100;
const defaultRevisionPageSize = 20;
const controlCharacters = /\p{Cc}/u;
const sourceEncoder = new TextEncoder();

export function htmlPageIdentifier(value: string): string | undefined {
  return value.trim() && value.length <= maximumIdentifierLength && !controlCharacters.test(value)
    ? value
    : undefined;
}

export function normalizeHtmlPageTitle(value: string): string | undefined {
  const title = value.trim();
  return title && title.length <= maximumTitleLength && !controlCharacters.test(title)
    ? title
    : undefined;
}

export function acceptsHtmlPageSource(value: string): boolean {
  return (
    value.length <= maxHtmlPageSourceBytes &&
    sourceEncoder.encode(value).byteLength <= maxHtmlPageSourceBytes
  );
}

export function htmlPageVersion(value: bigint | undefined): bigint | undefined {
  return value !== undefined && value >= 0n && value <= maxHtmlPageVersion ? value : undefined;
}

export function htmlPageRevisionPageSize(value: number): number {
  return value === 0 ? defaultRevisionPageSize : Math.min(value, maximumRevisionPageSize);
}
