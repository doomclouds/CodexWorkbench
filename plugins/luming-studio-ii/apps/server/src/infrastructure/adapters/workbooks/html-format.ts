import type { WorkbookScalar } from '../../../modules/workbooks/domain/index.js';
import { cellAlignment, fontSettings, record } from './xlsx-format.js';

const numberFormats = new Map<string, Intl.NumberFormat>();

export function visiblePixels(value: unknown, fallback: number, maximum: number) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.min(value, maximum)
    : fallback;
}

export function workbookCellText(value: WorkbookScalar, cell: Record<string, unknown>) {
  if (typeof value !== 'number') {
    return value === null ? '' : String(value);
  }

  const mask = record(cell.ct).fa;
  if (typeof mask === 'string') {
    return formattedNumber(value, mask) ?? String(value);
  }

  return String(value);
}

function formattedNumber(value: number, mask: string) {
  if (mask === 'yyyy-mm-dd' && value >= 61 && value < 2_958_466) {
    return new Date((Math.floor(value) - 25_569) * 86_400_000).toISOString().slice(0, 10);
  }

  const plainCurrency = mask.replace(/^"([¥$€£])"/u, '$1');
  const decimal = /^([¥$€£]?)(#,##0|0)(?:\.(0{1,10}))?(%?)$/u.exec(plainCurrency);
  if (!decimal) {
    return undefined;
  }

  const [, currency = '', whole = '0', fraction, percent = ''] = decimal;
  const places = fraction?.length ?? 0;
  const key = whole + places + percent;
  let format = numberFormats.get(key);
  if (!format) {
    format = new Intl.NumberFormat('zh-CN', {
      useGrouping: whole === '#,##0',
      minimumFractionDigits: places,
      maximumFractionDigits: places,
      style: percent ? 'percent' : 'decimal',
    });
    numberFormats.set(key, format);
  }

  return (value < 0 ? '-' : '') + currency + format.format(Math.abs(value));
}

export function workbookCellStyle(cell: Record<string, unknown>, value: WorkbookScalar) {
  const font = fontSettings(cell);
  const alignment = cellAlignment(cell, typeof value === 'number');
  const fontFamily =
    font.fontFamily && /^[\p{L}\p{N} _-]{1,64}$/u.test(font.fontFamily)
      ? font.fontFamily
      : undefined;
  const decorations = [
    font.textDecoration?.underline && 'underline',
    font.textDecoration?.strikethrough && 'line-through',
  ].filter(Boolean);

  return [
    font.textColor && 'color:' + font.textColor,
    font.backgroundColor && 'background-color:' + font.backgroundColor,
    fontFamily && "font-family:'" + fontFamily + "'",
    font.fontWeight && 'font-weight:' + font.fontWeight,
    font.fontStyle && 'font-style:' + font.fontStyle,
    font.fontSize && 'font-size:' + Math.min(72, font.fontSize) + 'pt',
    decorations.length && 'text-decoration:' + decorations.join(' '),
    alignment.align && 'text-align:' + alignment.align,
    alignment.alignVertical &&
      'vertical-align:' + alignment.alignVertical.replace('center', 'middle'),
  ]
    .filter(Boolean)
    .join(';');
}
