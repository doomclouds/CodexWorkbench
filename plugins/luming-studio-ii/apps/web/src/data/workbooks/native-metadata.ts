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

type NativeMetadata = Pick<Sheet, (typeof sheetSettings)[number] | 'config' | 'celldata'>;

function pick(source: Record<string, unknown>, keys: readonly string[]) {
  return Object.fromEntries(
    keys.filter((key) => source[key] != null).map((key) => [key, source[key]]),
  );
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function coordinate(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function styleCell(cell: Cell): Cell {
  const format = cell.ct ? { ct: pick(cell.ct, ['fa', 't']) } : {};
  return { ...pick(cell, cellSettings), ...format };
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
