const structuredFields = ['config', 'frozen', 'dataVerification', 'filter', 'filter_select'];
const listFields = [
  'celldata',
  'luckysheet_conditionformat_save',
  'luckysheet_alternateformat_save',
];
const numberFields = ['defaultRowHeight', 'defaultColWidth', 'zoomRatio'];
const fieldNames = new Set([...structuredFields, ...listFields, ...numberFields, 'showGridLines']);
const configFields = new Set([
  'merge',
  'rowlen',
  'columnlen',
  'rowhidden',
  'colhidden',
  'customHeight',
  'customWidth',
  'borderInfo',
]);
const cellFields = new Set([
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
  'ct',
  'bg',
]);
const cellEntryFields = new Set(['r', 'c', 'v']);
const cellFormatFields = new Set(['fa', 't', 's']);
const inlineRunFields = new Set(['length', 'bl', 'it', 'ff', 'fs', 'fc', 'cl', 'un']);
const dangerousKeys = new Set(['__proto__', 'constructor', 'prototype']);

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasOnly(value: Record<string, unknown>, keys: ReadonlySet<string>) {
  return Object.keys(value).every((key) => keys.has(key));
}

function validJsonValue(value: unknown, depth: number): boolean {
  if (depth >= 24) {
    return false;
  }
  if (Array.isArray(value)) {
    return value.every((item: unknown) => validJsonValue(item, depth + 1));
  }

  if (record(value)) {
    for (const key of Object.keys(value)) {
      if (dangerousKeys.has(key) || !validJsonValue(value[key], depth + 1)) {
        return false;
      }
    }

    return true;
  }

  return typeof value !== 'number' || Number.isFinite(value);
}

function coordinate(value: unknown, limit: number) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < limit;
}

function validInlineRun(value: unknown) {
  return (
    record(value) &&
    hasOnly(value, inlineRunFields) &&
    typeof value.length === 'number' &&
    Number.isSafeInteger(value.length) &&
    value.length > 0
  );
}

function validCellFormat(value: unknown) {
  if (!record(value) || !hasOnly(value, cellFormatFields)) {
    return false;
  }

  const { t, s } = value;
  return s === undefined || (t === 'inlineStr' && Array.isArray(s) && s.every(validInlineRun));
}

function validCellStyle(value: unknown, rowLimit: number, columnLimit: number) {
  if (!record(value) || !hasOnly(value, cellEntryFields)) {
    return false;
  }

  const { r, c, v } = value;
  const validPosition = coordinate(r, rowLimit) && coordinate(c, columnLimit);
  if (!validPosition || !record(v) || !hasOnly(v, cellFields)) {
    return false;
  }

  return v.ct === undefined || validCellFormat(v.ct);
}

function validLayout(data: unknown, rowLimit: number, columnLimit: number) {
  if (!record(data) || !hasOnly(data, fieldNames) || !validJsonValue(data, 0)) {
    return false;
  }
  if (!structuredFields.every((key) => data[key] === undefined || record(data[key]))) {
    return false;
  }
  if (!listFields.every((key) => data[key] === undefined || Array.isArray(data[key]))) {
    return false;
  }
  if (!numberFields.every((key) => data[key] === undefined || typeof data[key] === 'number')) {
    return false;
  }

  const { config, celldata, showGridLines } = data;
  const validConfig = !record(config) || hasOnly(config, configFields);
  const validStyles =
    !Array.isArray(celldata) ||
    celldata.every((style: unknown) => validCellStyle(style, rowLimit, columnLimit));
  const validGridlines =
    showGridLines === undefined ||
    typeof showGridLines === 'boolean' ||
    showGridLines === 0 ||
    showGridLines === 1;

  return validConfig && validStyles && validGridlines;
}

export function normalizeLayout(source: string | undefined, rowLimit: number, columnLimit: number) {
  if (source === undefined) {
    return undefined;
  }

  try {
    const parsed: unknown = JSON.parse(source);
    return validLayout(parsed, rowLimit, columnLimit) ? JSON.stringify(parsed) : undefined;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }

    throw error;
  }
}
