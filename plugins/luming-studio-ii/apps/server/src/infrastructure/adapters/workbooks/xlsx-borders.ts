import { maxWorkbookColumns, maxWorkbookRows } from '../../../modules/workbooks/domain/index.js';
import { nativeColor, record } from './xlsx-format.js';

const sides = ['left', 'right', 'top', 'bottom'] as const;

type Side = (typeof sides)[number];
type EdgeSet = Readonly<Partial<Record<Side, boolean>>>;

const sideKeys = { left: 'l', right: 'r', top: 't', bottom: 'b' } as const;
const sharedSides = {
  left: { row: 0, column: -1, opposite: 'right' },
  right: { row: 0, column: 1, opposite: 'left' },
  top: { row: -1, column: 0, opposite: 'bottom' },
  bottom: { row: 1, column: 0, opposite: 'top' },
} as const;
const styleNames = [
  undefined,
  'thin',
  'hair',
  'dotted',
  'dashed',
  'dashDot',
  'dashDotDot',
  'double',
  'medium',
  'mediumDashed',
  'mediumDashDot',
  'mediumDashDotDot',
  'slantDashDot',
  'thick',
] as const;

type BorderStyle = Exclude<(typeof styleNames)[number], undefined>;
export interface Border {
  readonly color: string;
  readonly style: BorderStyle;
}
type Edges = Partial<Record<Side | 'diagonal', Border | null>>;
type Span = readonly [number, number];

type ApplyBorder = (edges: EdgeSet, side: Side) => boolean;

const presets: Readonly<Record<string, ApplyBorder>> = {
  'border-all': () => true,
  'border-none': () => true,
  'border-outside': (edges, side) => Boolean(edges[side]),
  'border-inside': (edges, side) => !edges[side],
  'border-top': (edges, side) => side === 'top' && Boolean(edges.top),
  'border-bottom': (edges, side) => side === 'bottom' && Boolean(edges.bottom),
  'border-left': (edges, side) => side === 'left' && Boolean(edges.left),
  'border-right': (edges, side) => side === 'right' && Boolean(edges.right),
  'border-horizontal': (edges, side) => (side === 'top' || side === 'bottom') && !edges[side],
  'border-vertical': (edges, side) => (side === 'left' || side === 'right') && !edges[side],
};

interface Rule {
  readonly rows: Span;
  readonly columns: Span;
  readonly edges: (row: number, column: number) => Edges;
}

function isIndex(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function parseSpan(value: unknown): Span | undefined {
  if (!Array.isArray(value) || value.length !== 2) {
    return undefined;
  }

  const [first, last] = value as unknown[];
  if (isIndex(first) && isIndex(last)) {
    return [Math.min(first, last), Math.max(first, last)];
  }
}

function border(style: unknown, color: unknown): Border | null {
  const index = typeof style === 'number' || typeof style === 'string' ? Number(style) : -1;
  const name = styleNames[index];
  return name ? { color: nativeColor(color) ?? '#000000', style: name } : null;
}

function cellRule(value: unknown): Rule | undefined {
  const input = record(value);
  const { row_index: row, col_index: column } = input;
  if (!isIndex(row) || !isIndex(column)) {
    return undefined;
  }

  const overrides: Edges = Object.fromEntries(
    sides.map((side) => {
      const { style, color } = record(input[sideKeys[side]]);
      return [side, border(style, color)];
    }),
  );

  if ('s' in input) {
    const { style, color } = record(input.s);
    overrides.diagonal = border(style, color);
  }

  return oneCell(row, column, overrides);
}

function oneCell(row: number, column: number, edges: Edges): Rule {
  return { rows: [row, row], columns: [column, column], edges: () => edges };
}

function rangeRule(type: string, value: unknown, line: Border | null): Rule | undefined {
  const selection = record(value);
  const rows = parseSpan(selection.row);
  const columns = parseSpan(selection.column);
  if (type === 'border-slash') {
    const row = isIndex(selection.row_focus) ? selection.row_focus : rows?.[0];
    const column = isIndex(selection.column_focus) ? selection.column_focus : columns?.[0];
    return row === undefined || column === undefined
      ? undefined
      : oneCell(row, column, { diagonal: line });
  }
  if (!rows || !columns || !Object.hasOwn(presets, type)) {
    return undefined;
  }

  const applies = presets[type]!;
  return {
    rows,
    columns,
    edges(row, column) {
      const perimeter = {
        left: column === columns[0],
        right: column === columns[1],
        top: row === rows[0],
        bottom: row === rows[1],
      };
      const edges: Edges = {};
      for (const side of sides) {
        if (applies(perimeter, side)) {
          edges[side] = line;
        }
      }
      if (type === 'border-none') {
        edges.diagonal = null;
      }
      return edges;
    },
  };
}

function parseRules(native: Record<string, unknown>): Rule[] {
  const { borderInfo } = record(native.config);
  if (!Array.isArray(borderInfo)) {
    return [];
  }

  return borderInfo.flatMap((item) => {
    const rule = record(item);
    if (rule.rangeType === 'cell') {
      const single = cellRule(rule.value);
      return single ? [single] : [];
    }
    if (
      rule.rangeType === 'range' &&
      typeof rule.borderType === 'string' &&
      Array.isArray(rule.range)
    ) {
      const type = rule.borderType;
      const line = type === 'border-none' ? null : border(rule.style, rule.color);
      return rule.range.flatMap((item: unknown) => rangeRule(type, item, line) ?? []);
    }

    return [];
  });
}

function inside(value: number, bounds: Span) {
  return value >= bounds[0] && value <= bounds[1];
}

function within(rule: Rule, row: number, column: number) {
  return inside(row, rule.rows) && inside(column, rule.columns);
}

function sharedEdge(rule: Rule, row: number, column: number, side: Side) {
  const neighbor = sharedSides[side];
  const neighborRow = row + neighbor.row;
  const neighborColumn = column + neighbor.column;
  if (within(rule, neighborRow, neighborColumn)) {
    return rule.edges(neighborRow, neighborColumn)[neighbor.opposite];
  }
}

function cellEdges(rules: readonly Rule[], row: number, column: number): Edges {
  const result: Edges = {};
  for (const rule of rules) {
    const own = within(rule, row, column) ? rule.edges(row, column) : {};
    if ('diagonal' in own) {
      result.diagonal = own.diagonal ?? null;
    }
    for (const side of sides) {
      const shared = side in result ? sharedEdge(rule, row, column, side) : undefined;
      const changed = side in own ? own[side] : shared;
      if (changed !== undefined) {
        result[side] = changed;
      }
    }
  }

  return result;
}

function excelEdges(edges: Edges) {
  return {
    ...('left' in edges && {
      leftBorderStyle: edges.left?.style,
      leftBorderColor: edges.left?.color,
    }),
    ...('right' in edges && {
      rightBorderStyle: edges.right?.style,
      rightBorderColor: edges.right?.color,
    }),
    ...('top' in edges && { topBorderStyle: edges.top?.style, topBorderColor: edges.top?.color }),
    ...('bottom' in edges && {
      bottomBorderStyle: edges.bottom?.style,
      bottomBorderColor: edges.bottom?.color,
    }),
  };
}

export function sheetBorders(native: Record<string, unknown>) {
  const rules = parseRules(native);
  const positions = diagonalPositions(rules);
  const row = (rowIndex: number) => {
    const rowRules = rules.filter(({ rows }) => rowIndex >= rows[0] - 1 && rowIndex <= rows[1] + 1);
    return (column: number) => {
      const cell = cellEdges(rowRules, rowIndex, column);
      return { edges: excelEdges(cell), diagonal: cell.diagonal };
    };
  };

  return { row, positions };
}

function diagonalPositions(rules: readonly Rule[]) {
  const positions = new Map<number, Set<number>>();
  for (const rule of rules) {
    const [firstRow, lastRow] = rule.rows;
    const [firstColumn, lastColumn] = rule.columns;
    const oneCell = firstRow === lastRow && firstColumn === lastColumn;
    const withinLimits = firstRow <= maxWorkbookRows && firstColumn < maxWorkbookColumns;
    if (!oneCell || !withinLimits || !rule.edges(firstRow, firstColumn).diagonal) {
      continue;
    }

    const columns = positions.get(firstRow) ?? new Set<number>();
    columns.add(firstColumn);
    positions.set(firstRow, columns);
  }

  return positions;
}
