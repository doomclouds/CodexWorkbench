import type { WorkbookFindRange } from './find.js';

export interface WorkbookNote {
  readonly noteId: string;
  readonly workbookId: string;
  readonly sheetId: string;
  readonly revision: bigint;
  readonly ranges: readonly WorkbookFindRange[];
  readonly text: string;
  readonly createdAtMillis: bigint;
}
