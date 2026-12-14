import type { Cell, CellWithRowAndCol, Sheet, SheetConfig } from '@fortune-sheet/core';

const sheetSettings = [
  'frozen',
  'dataVerification',
  'filter',
  'filter_select',
  'luckysheet_conditionformat_save',
  'luckysheet_alternateformat_save',
  'defaultRowHeight',
  'defaultColWidth',
  'showGridLines',
  'zoomRatio',
] as const;

const layoutSettings = [
  'merge',
  'rowlen',
  'columnlen',
  'rowhidden',
  'colhidden',
  'customHeight',
  'customWidth',
  'borderInfo',
] as const;

const cellSettings = [
  'bl',
  'it',
  'ff',
  'fs',
  'fc',
  'ht',
  'vt',
  'tb',
  'cl',
  'un',
  'tr',
  'mc',
  'bg',
] as const;

const runSettings = ['bl', 'it', 'ff', 'fs', 'fc', 'cl', 'un'] as const;
const graphemes = new Intl.Segmenter();

type NativeMetadata = Pick<Sheet, (typeof sheetSettings)[number] | 'config' | 'celldata'>;

function pick(source: Record<string, unknown>, keys: readonly string[]) {
  const result: Record<string, unknown> = {};
  for (const key of keys) {
    const value = source[key];
    if (value != null) {
      result[key] = value;
    }
  }
  return result;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function coordinate(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function inlineRuns(format: Cell['ct']): Record<string, unknown>[] {
  const runs: unknown = format?.s;
  return format?.t === 'inlineStr' && Array.isArray(runs) ? runs.filter(record) : [];
}

function nativeLineBreaks(text: string) {
  return text.replace(/\r\n?/gu, '\n');
}

export function inlineCellText(cell: Cell): string | undefined {
  if (cell.ct?.t !== 'inlineStr') {
    return undefined;
  }

  const parts = inlineRuns(cell.ct).flatMap(({ v }) => (typeof v === 'string' ? [v] : []));
  return parts.length ? nativeLineBreaks(parts.join('')) : undefined;
}

function characters(text: string) {
  return Array.from(graphemes.segment(text), ({ segment }) => segment);
}

function inlineStyle(format: Cell['ct']) {
  return inlineRuns(format).flatMap((run) => {
    const length =
      typeof run.v === 'string' ? characters(nativeLineBreaks(run.v)).length : run.length;

    return coordinate(length) && length > 0 ? [{ ...pick(run, runSettings), length }] : [];
  });
}

export function restoreInlineCellFormat(format: Cell['ct'], text: string): Cell['ct'] {
  const parts = characters(text);
  let offset = 0;
  const runs = inlineStyle(format).flatMap(({ length, ...style }) => {
    const end = Math.min(parts.length, offset + length);
    const v = parts.slice(offset, end).join('');
    offset = end;
    return v ? [{ ...style, v }] : [];
  });

  if (!runs.length) {
    return { fa: '@', t: 's' };
  }

  if (offset < parts.length) {
    runs.push({ v: parts.slice(offset).join('') });
  }

  return { ...format, s: runs };
}

export function styleCell(cell: Cell): Cell {
  const style = pick(cell, cellSettings);
  if (cell.ct) {
    const ct = pick(cell.ct, ['fa', 't']);
    if (cell.ct.t === 'inlineStr') {
      const runs = inlineStyle(cell.ct);
      if (runs.length) {
        ct.s = runs;
      }
    }
    style.ct = ct;
  }
  return style;
}

function styleEntries(entries: unknown): CellWithRowAndCol[] {
  if (!Array.isArray(entries)) {
    return [];
  }

  return entries.flatMap((entry: unknown) => {
    if (!record(entry)) {
      return [];
    }

    const { r, c, v: style } = entry;
    if (!coordinate(r) || !coordinate(c) || !record(style)) {
      return [];
    }

    const v = styleCell(style);
    return Object.keys(v).length ? [{ r, c, v }] : [];
  });
}

function metadata(source: Record<string, unknown>, styles: CellWithRowAndCol[]): NativeMetadata {
  const layout = record(source.config) ? pick(source.config, layoutSettings) : {};
  const settings = pick(source, sheetSettings);
  const config: SheetConfig | undefined = Object.keys(layout).length ? layout : undefined;
  return {
    ...settings,
    ...(config ? { config } : {}),
    ...(styles.length ? { celldata: styles } : {}),
  };
}

export function readNativeMetadata(json: string | undefined): NativeMetadata {
  if (!json) {
    return {};
  }

  const decoded: unknown = JSON.parse(json);
  if (!record(decoded)) {
    throw new Error('工作表的格式配置无效。');
  }

  return metadata(decoded, styleEntries(decoded.celldata));
}

export function saveNativeMetadata(sheet: Sheet, styles: CellWithRowAndCol[]): string {
  return JSON.stringify(metadata(sheet, styles));
}
