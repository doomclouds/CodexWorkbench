export type DecimalShift = -1 | 1;

interface DecimalMask {
  readonly fa?: string | undefined;
  readonly t?: string | undefined;
}

interface DecimalCell {
  readonly ct?: DecimalMask | undefined;
}

type DecimalRow<Cell extends DecimalCell> = readonly (Cell | null)[];

interface DecimalRange {
  readonly row: readonly number[];
  readonly column: readonly number[];
}

interface DecimalEdit {
  readonly row: number;
  readonly column: number;
  readonly format: string;
}

const literal = /"[^"]*"|\\[\s\S]|[_*][\s\S]|\[[^\]]*\]/gu;
const separators = /"[^"]*"|\\[\s\S]|[_*][\s\S]|\[[^\]]*\]|;/gu;
const numericPart = /[#0?](?:[#0?,]*[#0?])?(?:\.([#0?]*))?|\.([#0?]+)/u;
const decimalLimit = 30;

function sectionsOf(format: string) {
  const sections: string[] = [];
  let start = 0;
  for (const token of format.matchAll(separators)) {
    if (token[0] === ';') {
      sections.push(format.slice(start, token.index));
      start = token.index + 1;
    }
  }

  sections.push(format.slice(start));
  return sections;
}

function decimalsIn(value: number) {
  const [mantissa, exponent = '0'] = String(value).split('e');
  const fraction = mantissa?.split('.')[1] ?? '';
  return Math.max(0, fraction.length - Number(exponent));
}

function generalMask(value: number, shift: DecimalShift) {
  const existing = decimalsIn(value);
  if (existing > decimalLimit || (existing === 0 && shift < 0)) {
    return;
  }

  const count = Math.min(decimalLimit, existing + shift);
  return count ? '0.' + '0'.repeat(count) : '0';
}

function changeSection(section: string, shift: DecimalShift) {
  const syntax = section.replace(literal, (token) => {
    const elapsedTime = /^\[[hms]+\]$/iu.test(token);
    return elapsedTime ? token : ' '.repeat(token.length);
  });

  if (/[ymdhs@/]/iu.test(syntax)) {
    return section;
  }

  const part = numericPart.exec(syntax);
  if (!part) {
    return section;
  }

  const point = part[0].indexOf('.');
  const fraction = part[1] ?? part[2] ?? '';
  if (fraction.length >= decimalLimit && shift > 0) {
    return section;
  }

  const changed = shift > 0 ? fraction + '0' : fraction.slice(0, -1);
  const start = part.index;
  const integerEnd = point < 0 ? part[0].length : point;
  const integer = section.slice(start, start + integerEnd);
  const number = integer + (changed ? '.' + changed : '');
  return section.slice(0, start) + (number || '0') + section.slice(start + part[0].length);
}

export function shiftDecimalMask(format: string, value: number, shift: DecimalShift) {
  if (!Number.isFinite(value)) {
    return;
  }
  if (format.toLowerCase() === 'general') {
    return generalMask(value, shift);
  }

  const updated = sectionsOf(format)
    .map((section) => changeSection(section, shift))
    .join(';');

  return updated === format ? undefined : updated;
}

function formatFor<Cell extends DecimalCell>(
  cell: Cell,
  shift: DecimalShift,
  read: (cell: Cell) => unknown,
) {
  const mask = cell.ct;
  const value = read(cell);
  const textOrOtherType = mask?.t && mask.t !== 'n' && mask.t !== 'g';
  if (typeof value !== 'number' || textOrOtherType) {
    return;
  }

  return shiftDecimalMask(mask?.fa ?? 'General', value, shift);
}

interface DecimalInput<Cell extends DecimalCell> {
  readonly data: readonly DecimalRow<Cell>[];
  readonly ranges: readonly DecimalRange[];
  readonly shift: DecimalShift;
  readonly read: (cell: Cell) => unknown;
}

export function buildDecimalEdits<Cell extends DecimalCell>({
  data,
  ranges,
  shift,
  read,
}: DecimalInput<Cell>): DecimalEdit[] {
  const updates = new Map<string, DecimalEdit>();
  for (const range of ranges) {
    const [firstRow = 0, lastRow = firstRow] = range.row;
    for (let row = firstRow; row <= lastRow && row < data.length; row += 1) {
      const current = data[row];
      if (current) {
        collectRowEdits(current, row, range.column, shift, read, updates);
      }
    }
  }

  return [...updates.values()];
}

function collectRowEdits<Cell extends DecimalCell>(
  current: DecimalRow<Cell>,
  row: number,
  range: readonly number[],
  shift: DecimalShift,
  read: (cell: Cell) => unknown,
  updates: Map<string, DecimalEdit>,
) {
  const [firstColumn = 0, lastColumn = firstColumn] = range;
  for (let column = firstColumn; column <= lastColumn && column < current.length; column += 1) {
    const cell = current[column];
    const format = cell ? formatFor(cell, shift, read) : undefined;
    if (format) {
      updates.set(row + ':' + column, { row, column, format });
    }
  }
}
