import type {
  Workbook,
  WorkbookSelectionRange,
  WorkbookSelectionTarget,
  WorkbookScalar,
  WorkbookSheetSnapshot,
} from '../../data/workbooks/index.js';
import { chartCellAddress, chartRangeAddress } from './chart-range.js';

export interface WorkbookContextDraft extends WorkbookSelectionTarget {
  readonly workbookId: string;
  readonly workbookTitle: string;
  readonly sheetName: string;
  readonly revision: bigint;
  readonly addresses: readonly string[];
  readonly text: string;
  readonly preview: string;
  readonly previewTruncated: boolean;
}

type WorkbookContextSelection = Omit<WorkbookContextDraft, 'text'>;

const previewByteLimit = 2048;
const previewRangeLimit = 4;
const previewRows = 6;
const previewColumns = 8;
const previewCellCharacters = 80;
const previewCellBytes = 192;
const graphemes = new Intl.Segmenter();
const utf8 = new TextEncoder();

export function contextRangeAddress(range: WorkbookSelectionRange) {
  if (range.startRow === range.endRow && range.startColumn === range.endColumn) {
    return chartCellAddress({ row: range.startRow, column: range.startColumn });
  }

  return chartRangeAddress(range);
}

function contextCell(sheet: WorkbookSheetSnapshot, row: number, column: number): WorkbookScalar {
  if (row === 0) {
    return sheet.columns[column]?.name ?? null;
  }

  const cell = sheet.rows[row - 1]?.values[column] ?? null;
  return cell && typeof cell === 'object' ? cell.value : cell;
}

function shortenCell(value: WorkbookScalar) {
  if (typeof value !== 'string') {
    return { value, truncated: false };
  }
  if (
    value.length <= previewCellCharacters &&
    utf8.encode(JSON.stringify(value)).byteLength <= previewCellBytes
  ) {
    return { value, truncated: false };
  }

  const parts: string[] = [];
  let bytes = 0;
  for (const { segment } of graphemes.segment(value)) {
    const encoded = utf8.encode(JSON.stringify(segment)).byteLength - 2;
    if (parts.length === previewCellCharacters || bytes + encoded > previewCellBytes) {
      return { value: parts.join('') + '…', truncated: true };
    }

    parts.push(segment);
    bytes += encoded;
  }

  return { value, truncated: false };
}

function readPreviewRows(sheet: WorkbookSheetSnapshot, range: WorkbookSelectionRange) {
  const height = range.endRow - range.startRow + 1;
  const width = range.endColumn - range.startColumn + 1;
  const rows = Array.from({ length: Math.min(height, previewRows) }, (_, row) =>
    Array.from({ length: Math.min(width, previewColumns) }, (_, column) =>
      shortenCell(contextCell(sheet, range.startRow + row, range.startColumn + column)),
    ),
  );

  return {
    rows: rows.map((row) => row.map(({ value }) => value)),
    truncated:
      height > previewRows ||
      width > previewColumns ||
      rows.some((row) => row.some(({ truncated }) => truncated)),
  };
}

function encodePreview(sheet: WorkbookSheetSnapshot, ranges: readonly WorkbookSelectionRange[]) {
  const blocks: string[] = [];
  const excerpts: string[] = [];
  let bytes = 0;
  let previewTruncated = ranges.length > previewRangeLimit;
  for (const range of ranges.slice(0, previewRangeLimit)) {
    const samples = readPreviewRows(sheet, range);
    previewTruncated ||= samples.truncated;
    const prefix = contextRangeAddress(range);
    const firstRow = samples.rows[0];
    const firstLine = firstRow ? prefix + '\n' + JSON.stringify(firstRow) : prefix;
    const firstBytes = utf8.encode(firstLine).byteLength + 2;
    if (bytes + firstBytes > previewByteLimit) {
      previewTruncated = true;
      break;
    }

    const block = [firstLine];
    bytes += firstBytes;
    for (const row of samples.rows.slice(1)) {
      const line = JSON.stringify(row);
      const next = utf8.encode(line).byteLength + 1;
      if (bytes + next > previewByteLimit) {
        previewTruncated = true;
        break;
      }

      block.push(line);
      bytes += next;
    }

    blocks.push(block.join('\n'));
    excerpts.push(
      ...samples.rows.flatMap((row) =>
        row.filter((value) => value !== null && value !== '').map(String),
      ),
    );
  }

  const excerpt = shortenCell(excerpts.slice(0, 4).join(' · ').replace(/\s+/gu, ' ')).value;
  return {
    preview: blocks.join('\n\n'),
    previewTruncated,
    excerpt: typeof excerpt === 'string' ? excerpt : '',
  };
}

export function selectWorkbookContext(
  workbook: Workbook,
  source: readonly WorkbookSheetSnapshot[],
  target: WorkbookSelectionTarget,
):
  | {
      readonly selection: WorkbookContextSelection;
      readonly label: string;
      readonly excerpt: string;
    }
  | undefined {
  const sheet = source.find(({ sheetId }) => sheetId === target.sheetId);
  if (!sheet || !target.ranges.length) {
    return;
  }

  const addresses = target.ranges.map(contextRangeAddress);
  const { preview, previewTruncated, excerpt } = encodePreview(sheet, target.ranges);
  return {
    selection: {
      ...target,
      workbookId: workbook.workbookId,
      workbookTitle: workbook.title,
      sheetName: sheet.name,
      revision: workbook.revision,
      addresses,
      preview,
      previewTruncated,
    },
    label: sheet.name + ' · ' + addresses.join('、'),
    excerpt,
  };
}
