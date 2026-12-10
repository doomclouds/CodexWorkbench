import { cellAddress, escapeSpreadsheetText, escapeXml } from './xlsx-xml.js';

type Settings = Record<string, unknown>;

interface Alignment {
  readonly horizontal?: 'left' | 'center' | 'right';
  readonly vertical?: 'top' | 'center' | 'bottom';
}

export function record(value: unknown): Settings {
  return value && typeof value === 'object' && !Array.isArray(value) ? { ...value } : {};
}

function coordinate(value: unknown): number {
  return Number.isInteger(value) && Number(value) >= 0 ? Number(value) : 0;
}

function positiveNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

export function nativeMetadata(nativeJson: string | undefined): Settings {
  return nativeJson ? record(JSON.parse(nativeJson)) : {};
}

export function cellSettings(native: Settings) {
  const cells = new Map<string, Settings>();
  if (Array.isArray(native.celldata)) {
    for (const entry of native.celldata) {
      const { r, c, v } = record(entry);
      if (Number.isInteger(r) && Number.isInteger(c)) {
        cells.set(cellAddress(coordinate(r), coordinate(c)), record(v));
      }
    }
  }

  return cells;
}

export function nativeColor(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  if (/^#[0-9a-f]{6}$/iu.test(value)) {
    return value;
  }
  if (/^#[0-9a-f]{3}$/iu.test(value)) {
    return value.replace(/([0-9a-f])/giu, '$1$1');
  }

  const channels = /^rgb\(\s*(\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})\s*\)$/iu.exec(value);
  const parts = channels?.slice(1).map(Number);
  if (parts?.every((part) => part <= 255)) {
    return '#' + parts.map((part) => part.toString(16).padStart(2, '0')).join('');
  }
}

const alignments: Readonly<Record<number, Alignment>> = {
  0: { horizontal: 'center', vertical: 'center' },
  1: { horizontal: 'left', vertical: 'top' },
  2: { horizontal: 'right', vertical: 'bottom' },
};

export function fontSettings(cell: Settings) {
  const textColor = nativeColor(cell.fc);
  const backgroundColor = nativeColor(cell.bg);
  const fontFamily = typeof cell.ff === 'string' ? cell.ff : undefined;
  const fontSize = positiveNumber(cell.fs);
  const underline = cell.un === 1 || cell.un === '1';
  const strikethrough = cell.cl === 1 || cell.cl === '1';

  return {
    ...(textColor && { textColor }),
    ...(backgroundColor && { backgroundColor }),
    ...(fontFamily && { fontFamily }),
    ...(fontSize && { fontSize }),
    ...(cell.bl === 1 && { fontWeight: 'bold' as const }),
    ...(cell.it === 1 && { fontStyle: 'italic' as const }),
    ...(underline && { textDecoration: { underline: true as const, strikethrough } }),
    ...(!underline && strikethrough && { textDecoration: { strikethrough } }),
  };
}

export function cellAlignment(cell: Settings, numeric: boolean) {
  const align = alignments[Number(cell.ht)]?.horizontal;
  const alignVertical = alignments[Number(cell.vt)]?.vertical;
  const rotation = Number(cell.tr);
  const textRotation = [0, 45, -45, 90, -90].includes(rotation) ? rotation : undefined;

  return {
    align: align ?? (numeric ? ('right' as const) : undefined),
    ...(alignVertical && { alignVertical }),
    ...(cell.tb !== undefined && { wrap: Number(cell.tb) === 2 }),
    ...(textRotation !== undefined && { textRotation }),
  };
}

export function cellFormat(cell: Settings): string | undefined {
  const { fa } = record(cell.ct);
  if (typeof fa === 'string' && fa !== 'General') {
    return fa.replace(/^¥(?=[#0])/u, '[$¥-804]');
  }
}

export function standardColumnWidth(native: Settings, column: number, estimatedWidth: number) {
  const config = record(native.config);
  const custom = positiveNumber(record(config.columnlen)[String(column)]);
  return custom === undefined ? estimatedWidth : Math.max(1, Math.min(255, custom / 7));
}

export function rowHeight(native: Settings, row: number, estimatedHeight: number) {
  const config = record(native.config);
  const pixels = positiveNumber(record(config.rowlen)[String(row)]);
  return pixels === undefined ? estimatedHeight : Math.min(409, pixels * 0.75);
}

export function frozenOptions(native: Settings, hasNative: boolean) {
  const frozen = record(native.frozen);
  const range = record(frozen.range);
  const { type } = frozen;
  const topRows = type === 'row' || type === 'both';
  const leftColumns = type === 'column' || type === 'both';
  const fixedRowRange = type === 'rangeRow' || type === 'rangeBoth';
  const fixedColumnRange = type === 'rangeColumn' || type === 'rangeBoth';

  return {
    stickyRowsCount: frozenCount(!hasNative || topRows, fixedRowRange, range.row_focus),
    stickyColumnsCount: frozenCount(leftColumns, fixedColumnRange, range.column_focus),
  };
}

function frozenCount(first: boolean, useRange: boolean, count: unknown) {
  if (first) {
    return 1;
  }

  return useRange ? coordinate(count) + 1 : undefined;
}

export function mergedCell(native: Settings, row: number, column: number) {
  const { rs, cs } = record(
    record(record(native.config).merge)[String(row) + '_' + String(column)],
  );

  return { rowSpan: positiveNumber(rs), columnSpan: positiveNumber(cs) };
}

function validationFormula(value: string): string | undefined {
  const range = /^(?:(?:'[^']+'|[^!,=]+)!)?\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?$/iu;
  const formula = value.replace(/^=/u, '');
  if (range.test(formula)) {
    return formula;
  }

  const options = value.split(',').filter(Boolean).join(',');
  if (options.length > 0 && options.length <= 255) {
    return '"' + options.replaceAll('"', '""') + '"';
  }
}

export function dropdowns(native: Settings): string {
  const rules = new Map<string, string[]>();
  for (const [key, entry] of Object.entries(record(native.dataVerification))) {
    const position = /^(\d+)_(\d+)$/u.exec(key);
    const rule = record(entry);
    if (!position || rule.type !== 'dropdown' || typeof rule.value1 !== 'string') {
      continue;
    }

    const formula = validationFormula(rule.value1);
    if (!formula || rule.type2) {
      continue;
    }

    const template =
      '<dataValidation type="list" allowBlank="1" showDropDown="0" showErrorMessage="' +
      String(Number(Boolean(rule.prohibitInput))) +
      '" sqref="__RANGE__"><formula1>' +
      escapeXml(escapeSpreadsheetText(formula)) +
      '</formula1></dataValidation>';
    const address = validationAddress(position);
    if (!address) {
      continue;
    }

    const existing = rules.get(template) ?? [];
    existing.push(address);
    rules.set(template, existing);
  }

  return validationMarkup(rules);
}

function validationAddress(position: RegExpExecArray) {
  const row = Number(position[1]);
  const column = Number(position[2]);
  if (row < 1_048_576 && column < 16_384) {
    return cellAddress(row, column);
  }
}

function validationMarkup(rules: ReadonlyMap<string, readonly string[]>) {
  const entries = [];
  for (const [template, cells] of rules) {
    for (let offset = 0; offset < cells.length; offset += 128) {
      entries.push(template.replace('__RANGE__', cells.slice(offset, offset + 128).join(' ')));
    }
  }

  return entries.length
    ? '<dataValidations count="' +
        String(entries.length) +
        '">' +
        entries.join('') +
        '</dataValidations>'
    : '';
}
