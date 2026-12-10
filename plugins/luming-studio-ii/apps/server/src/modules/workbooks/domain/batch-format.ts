import type {
  WorkbookBorderStyle,
  WorkbookNumberStyle,
  WorkbookRangeFormat,
} from './batch-model.js';
import { WorkbookError } from './error.js';

const numberFormats = {
  general: { fa: 'General', t: 'g' },
  text: { fa: '@', t: 's' },
  date: { fa: 'yyyy-mm-dd', t: 'n' },
} as const;
const borderStyles = { thin: '1', dotted: '3', dashed: '4', medium: '8', thick: '13' };
const horizontal = { left: '1', center: '0', right: '2' };
const vertical = { top: '1', center: '0', bottom: '2' };
const wrapping = { clip: '0', overflow: '1', wrap: '2' };

function formatNumber(format: WorkbookNumberStyle) {
  const { kind, decimalPlaces, currencySymbol } = format;
  if (currencySymbol !== undefined && kind !== 'currency') {
    throw new WorkbookError('invalid', '币种只适用于货币格式。');
  }

  if (kind === 'general' || kind === 'text' || kind === 'date') {
    if (decimalPlaces !== undefined) {
      throw new WorkbookError('invalid', '此单元格格式不支持小数位。');
    }

    return numberFormats[kind];
  }

  const places = decimalPlaces ?? (kind === 'number' ? 0 : 2);
  if (!Number.isInteger(places) || places < 0 || places > 10) {
    throw new WorkbookError('invalid', '小数位必须在 0 到 10 之间。');
  }

  const currency = currencySymbol ?? '¥';
  if (!['¥', '$', '€', '£'].includes(currency)) {
    throw new WorkbookError('invalid', '不支持指定的货币符号。');
  }

  const whole = kind === 'percent' ? '0' : '#,##0';
  const fraction = places ? '.' + '0'.repeat(places) : '';
  const prefix = kind === 'currency' ? currency : '';
  const suffix = kind === 'percent' ? '%' : '';
  return { fa: prefix + whole + fraction + suffix, t: 'n' };
}

function color(value: string) {
  if (!/^#[a-f\d]{6}$/iu.test(value)) {
    throw new WorkbookError('invalid', '颜色须使用 #RRGGBB。');
  }

  return value.toLowerCase();
}

function fontFamily(value: string) {
  const name = value.trim();
  if (!/^[\p{L}\p{N} _-]{1,64}$/u.test(name)) {
    throw new WorkbookError('invalid', '字体名称无效。');
  }

  return name;
}

function fontSize(value: number) {
  if (!Number.isInteger(value) || value < 8 || value > 72) {
    throw new WorkbookError('invalid', '字号必须在 8 到 72 之间。');
  }

  return value;
}

function mapField<Input, Value>(
  input: Input | undefined,
  key: string,
  value: (input: Input) => Value,
) {
  return input === undefined ? {} : { [key]: value(input) };
}

export function nativeCellFormat(style: WorkbookRangeFormat) {
  return {
    ...mapField(style.numberFormat, 'ct', formatNumber),
    ...mapField(style.fontFamily, 'ff', (name) => (name === '' ? undefined : fontFamily(name))),
    ...mapField(style.fontSize, 'fs', fontSize),
    ...mapField(style.bold, 'bl', Number),
    ...mapField(style.italic, 'it', Number),
    ...mapField(style.underline, 'un', Number),
    ...mapField(style.textColor, 'fc', (value) => (value === '' ? undefined : color(value))),
    ...mapField(style.fillColor, 'bg', (value) => (value === '' ? undefined : color(value))),
    ...mapField(style.horizontalAlign, 'ht', (align) => horizontal[align]),
    ...mapField(style.verticalAlign, 'vt', (align) => vertical[align]),
    ...mapField(style.wrap, 'tb', (wrap) => wrapping[wrap]),
  };
}

export function nativeBorder(border: WorkbookBorderStyle) {
  return {
    rangeType: 'range',
    borderType: 'border-' + (border.preset === 'diagonal' ? 'slash' : border.preset),
    color: border.color === undefined ? '#000000' : color(border.color),
    style: borderStyles[border.lineStyle ?? 'thin'],
  };
}
