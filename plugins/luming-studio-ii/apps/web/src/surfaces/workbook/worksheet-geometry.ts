import type { WorkbookChart } from '../../data/workbooks/index.js';

type ChartPosition = WorkbookChart['position'];
type DimensionMap = Readonly<Record<string, number>>;

export interface WorksheetViewport {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface WorksheetPoint {
  readonly x: number;
  readonly y: number;
}

interface AxisSettings {
  readonly count: number;
  readonly length: number;
  readonly frozenCount: number;
  readonly sizes?: DimensionMap | undefined;
  readonly hidden?: DimensionMap | undefined;
}

export interface WorksheetRowLayout {
  readonly sheetId: string;
  readonly zoom: number;
  readonly edges: readonly number[];
}

interface WorksheetAxis {
  readonly offsets: readonly number[];
  readonly frozenCount: number;
  readonly frozenSize: number;
}

interface WorksheetConfig {
  readonly rowlen?: DimensionMap | undefined;
  readonly columnlen?: DimensionMap | undefined;
  readonly rowhidden?: DimensionMap | undefined;
  readonly colhidden?: DimensionMap | undefined;
}

interface FrozenRange {
  readonly row_focus: number;
  readonly column_focus: number;
}

interface FrozenCells {
  readonly type: string;
  readonly range?: FrozenRange | undefined;
}

type WorksheetRow = readonly unknown[];

export interface WorksheetSheet {
  readonly data?: readonly WorksheetRow[] | undefined;
  readonly row?: number | undefined;
  readonly column?: number | undefined;
  readonly zoomRatio?: number | undefined;
  readonly defaultRowHeight?: number | undefined;
  readonly defaultColWidth?: number | undefined;
  readonly config?: WorksheetConfig | undefined;
  readonly frozen?: FrozenCells | undefined;
}

interface WorksheetAxes {
  readonly columns: WorksheetAxis;
  readonly rows: WorksheetAxis;
  readonly scale: number;
}

export const worksheetGrid = {
  rows: 40,
  columns: 20,
  rowHeight: 27,
  columnWidth: 112,
};

function measureAxis(
  settings: AxisSettings,
  scale: number,
  renderedEdges?: readonly number[],
): WorksheetAxis {
  const offsets = [0];
  let size = 0;
  for (let index = 0; index < settings.count; index += 1) {
    const rendered = renderedEdges?.[index];
    if (rendered !== undefined) {
      size = rendered;
    } else if (settings.hidden?.[index] == null) {
      const length = settings.sizes?.[index] || settings.length;
      size += Math.round((length + 1) * scale);
    }

    offsets.push(size);
  }

  const frozenCount = Math.min(settings.frozenCount, settings.count);
  return { offsets, frozenCount, frozenSize: offsets[frozenCount] ?? 0 };
}

function frozenCount(frozen: WorksheetSheet['frozen'], axis: 'row' | 'column') {
  if (!frozen) {
    return 0;
  }

  const type = frozen.type.toLowerCase();
  if (!type.endsWith(axis) && !type.endsWith('both')) {
    return 0;
  }

  const lastFrozen = axis === 'row' ? frozen.range?.row_focus : frozen.range?.column_focus;
  return (lastFrozen ?? 0) + 1;
}

export function measureWorksheetAxes(
  sheet: WorksheetSheet,
  rowLayout?: WorksheetRowLayout,
): WorksheetAxes {
  const { config, data } = sheet;
  const scale = sheet.zoomRatio || 1;
  return {
    columns: measureAxis(
      {
        count: data?.[0]?.length || sheet.column || worksheetGrid.columns,
        length: sheet.defaultColWidth || worksheetGrid.columnWidth,
        frozenCount: frozenCount(sheet.frozen, 'column'),
        sizes: config?.columnlen,
        hidden: config?.colhidden,
      },
      scale,
    ),
    rows: measureAxis(
      {
        count: data?.length || sheet.row || worksheetGrid.rows,
        length: sheet.defaultRowHeight || worksheetGrid.rowHeight,
        frozenCount: frozenCount(sheet.frozen, 'row'),
        sizes: config?.rowlen,
        hidden: config?.rowhidden,
      },
      scale,
      scale === rowLayout?.zoom ? rowLayout.edges : undefined,
    ),
    scale,
  };
}

function axisPoint(
  axis: WorksheetAxis,
  index: number,
  offset: number,
  scroll: number,
  scale: number,
) {
  const origin = axis.offsets[index];
  if (
    origin === undefined ||
    index >= axis.offsets.length - 1 ||
    origin === axis.offsets[index + 1]
  ) {
    return;
  }

  const scrollOffset = index < axis.frozenCount ? 0 : scroll;
  return origin + offset * scale - axis.frozenSize - scrollOffset;
}

function findCell(offsets: readonly number[], location: number) {
  let first = 0;
  let last = offsets.length;
  while (first < last) {
    const center = Math.floor((first + last) / 2);
    if ((offsets[center] ?? Infinity) <= location) {
      first = center + 1;
    } else {
      last = center;
    }
  }

  const index = first - 1;
  if (index >= 0 && index < offsets.length - 1) {
    return index;
  }
}

function axisPosition(axis: WorksheetAxis, point: number, scroll: number, scale: number) {
  const location = point + axis.frozenSize + scroll;
  const index = findCell(axis.offsets, location);
  if (index !== undefined) {
    const offset = Math.max(0, location - (axis.offsets[index] ?? 0)) / scale;
    return { index, offset };
  }
}

export function worksheetChartGeometry(
  { columns, rows, scale }: WorksheetAxes,
  bounds: WorksheetViewport,
  scroll: WorksheetPoint,
) {
  const viewport = {
    left: bounds.left + columns.frozenSize,
    top: bounds.top + rows.frozenSize,
    width: Math.max(0, bounds.width - columns.frozenSize),
    height: Math.max(0, bounds.height - rows.frozenSize),
    scale,
  };

  return {
    viewport,
    minimumPosition: { row: rows.frozenCount, column: columns.frozenCount },
    getCellPosition(this: void, { row, column, offsetX = 0, offsetY = 0 }: ChartPosition) {
      const x = axisPoint(columns, column, offsetX, scroll.x, scale);
      const y = axisPoint(rows, row, offsetY, scroll.y, scale);
      if (x !== undefined && y !== undefined) {
        return { x, y };
      }
    },
    getPositionAt(this: void, { x, y }: WorksheetPoint): ChartPosition | undefined {
      const withinWidth = x >= 0 && x < viewport.width;
      const withinHeight = y >= 0 && y < viewport.height;
      if (!withinWidth || !withinHeight) {
        return;
      }

      const column = axisPosition(columns, x, scroll.x, scale);
      const row = axisPosition(rows, y, scroll.y, scale);
      if (column && row) {
        return {
          row: row.index,
          column: column.index,
          offsetX: column.offset,
          offsetY: row.offset,
        };
      }
    },
  };
}
