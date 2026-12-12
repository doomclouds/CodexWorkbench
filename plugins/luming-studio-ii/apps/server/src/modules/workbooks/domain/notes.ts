import type { WorkbookRange } from './model.js';

export interface WorkbookNote {
  readonly noteId: string;
  readonly workbookId: string;
  readonly sheetId: string;
  readonly revision: bigint;
  readonly ranges: readonly WorkbookRange[];
  readonly text: string;
  readonly createdAtMillis: bigint;
}
