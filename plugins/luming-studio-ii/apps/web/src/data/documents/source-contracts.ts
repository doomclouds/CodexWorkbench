import type { DocumentSource } from '@codexworkbench/luming-studio-ii-contracts/documents/model';

interface SourceDetails {
  readonly title: string;
  readonly revision: string;
}

interface WorkbookReferenceRow {
  readonly index: number;
  readonly cells: readonly string[];
}

interface WorkbookReferenceDetails extends SourceDetails {
  readonly kind: 'workbook';
  readonly sheetName: string;
  readonly address: string;
  readonly columns: readonly string[];
  readonly rows: readonly WorkbookReferenceRow[];
  readonly partial: boolean;
}

interface HtmlReferenceDetails extends SourceDetails {
  readonly kind: 'html';
  readonly selector: string;
  readonly reproduction?: string | undefined;
  readonly preview: string;
}

interface BoardReferenceDetails extends SourceDetails {
  readonly kind: 'whiteboard';
  readonly regionLabel: string;
  readonly image: string;
}

export type DocumentReferenceDetails =
  | WorkbookReferenceDetails
  | HtmlReferenceDetails
  | BoardReferenceDetails;

export type ReadDocumentSource = (
  source: DocumentSource,
  signal: AbortSignal,
) => Promise<DocumentReferenceDetails>;
