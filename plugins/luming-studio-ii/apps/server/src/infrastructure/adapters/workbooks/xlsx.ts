import writeXlsxFile, { type Feature, type Row } from 'write-excel-file/universal-single-thread';
import type {
  WorkbookCell,
  WorkbookFormulaCell,
  WorkbookScalar,
  WorkbookSheet,
  WorkbookSnapshot,
} from '../../../modules/workbooks/domain/index.js';
import { sheetBorders, type Border } from './xlsx-borders.js';
import { nativeCharts } from './xlsx-charts.js';
import { nativeDiagonals } from './xlsx-diagonals.js';
import {
  cellAlignment,
  cellSettings,
  dropdowns,
  fontSettings,
  frozenOptions,
  mergedCell,
  nativeMetadata,
  cellFormat,
  rowHeight,
  standardColumnWidth,
} from './xlsx-format.js';
import { cellAddress, escapeSpreadsheetText, escapeXml, excelFormula } from './xlsx-xml.js';

const wideCharacter =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Extended_Pictographic}\u3000-\u303f\uff01-\uff60]/u;
const titleStyle = {
  fontWeight: 'bold',
  backgroundColor: '#263748',
  textColor: '#FFFFFF',
  rightBorderStyle: 'thin',
  rightBorderColor: '#425465',
  alignVertical: 'center',
  wrap: true,
} as const;
const dataStyle = {
  textColor: '#243447',
  bottomBorderStyle: 'thin',
  bottomBorderColor: '#E3EAF0',
  rightBorderStyle: 'thin',
  rightBorderColor: '#E3EAF0',
  alignVertical: 'center',
  wrap: true,
} as const;

function formula(cell: WorkbookCell): cell is WorkbookFormulaCell {
  return cell !== null && typeof cell === 'object';
}

function displayLines(cell: WorkbookCell): string[] {
  const value = formula(cell) ? cell.value : cell;

  return value === null ? [] : String(value).split(/\r\n|\r|\n/u);
}

function textWidth(line: string): number {
  let width = 0;
  for (const character of line) {
    if (character === '\t') {
      width += 4;
    } else {
      width += wideCharacter.test(character) ? 2 : 1;
    }
  }

  return width;
}

function measureColumnWidths(sheet: WorkbookSheet): number[] {
  const twoColumns = sheet.columns.length === 2;
  const minimumWidth = twoColumns ? 22 : 13;
  return sheet.columns.map(({ name }, index) => {
    const wideSecondColumn = twoColumns && index === 1;
    const widthLimit = wideSecondColumn ? 64 : 52;
    let widest = textWidth(name);
    for (const row of sheet.rows) {
      for (const line of displayLines(row.values[index] ?? null)) {
        widest = Math.max(widest, textWidth(line));
      }
      if (widest >= widthLimit) {
        break;
      }
    }
    const widthFloor = wideSecondColumn ? 51 : minimumWidth;

    return Math.min(widthLimit, Math.max(widthFloor, Math.ceil(widest * 1.08 + 4)));
  });
}

function measureRowHeight(values: readonly WorkbookCell[], widths: number[], header: boolean) {
  let lines = 1;
  values.forEach((value, index) => {
    const usableWidth = widths[index]! - 4;
    const wrapped = displayLines(value).reduce(
      (count, line) => count + Math.max(1, Math.ceil(textWidth(line) / usableWidth)),
      0,
    );
    lines = Math.max(lines, wrapped);
  });

  return Math.min(390, (header ? 32 : 25) + (lines - 1) * 16);
}

function cellValue(cell: WorkbookCell, format: string | undefined) {
  if (formula(cell)) {
    return { value: excelFormula(cell.formula), type: 'Formula' as const, format };
  }
  if (typeof cell === 'string') {
    return { value: escapeSpreadsheetText(cell), format: format === '@' ? format : undefined };
  }
  if (typeof cell === 'boolean') {
    return { value: cell };
  }
  if (cell === null && format === '@') {
    return { type: String, format };
  }

  return { value: cell ?? undefined, type: Number, format };
}

function styledSheet(sheet: WorkbookSheet, native: ReturnType<typeof nativeMetadata>) {
  const cells = cellSettings(native);
  const borders = sheetBorders(native);
  const diagonals = new Map<string, Border>();
  const widths = measureColumnWidths(sheet).map((width, column) =>
    standardColumnWidth(native, column, width),
  );

  function styledRow(values: readonly WorkbookCell[], rowIndex: number): Row {
    const header = rowIndex === 0;
    const rowBorders = borders.row(rowIndex);
    const height = rowHeight(native, rowIndex, measureRowHeight(values, widths, header));
    const style = header
      ? titleStyle
      : { ...dataStyle, backgroundColor: rowIndex % 2 === 1 ? '#FFFFFF' : '#F2F5F8' };

    const cellsWithDiagonals = [...values];
    for (const column of borders.positions.get(rowIndex) ?? []) {
      if (column >= values.length && rowBorders(column).diagonal) {
        cellsWithDiagonals[column] = null;
      }
    }
    return cellsWithDiagonals.map((cell, column) => {
      const address = cellAddress(rowIndex, column);
      const settings = cells.get(address) ?? {};
      const { edges, diagonal } = rowBorders(column);
      if (diagonal) {
        diagonals.set(address, diagonal);
      }
      const format = cellFormat(settings);
      const value = formula(cell) ? cell.value : cell;
      return {
        ...style,
        ...edges,
        ...fontSettings(settings),
        ...cellAlignment(settings, typeof value === 'number'),
        ...mergedCell(native, rowIndex, column),
        ...cellValue(cell, format),
        height: column === 0 ? height : undefined,
      };
    });
  }

  const rowCount = Math.max(sheet.rows.length, ...borders.positions.keys());
  const data = [
    styledRow(
      sheet.columns.map(({ name }) => name),
      0,
    ),
    ...Array.from({ length: rowCount }, (_, index) =>
      styledRow(sheet.rows[index]?.values ?? [], index + 1),
    ),
  ];

  return {
    diagonals,
    options: {
      sheet: sheet.name,
      ...frozenOptions(native, sheet.nativeJson !== undefined),
      showGridLines: native.showGridLines === true || native.showGridLines === 1,
      columns: widths.map((width) => ({ width })),
      data,
    },
  };
}

function cacheXml(formulas: ReadonlyMap<string, WorkbookScalar>, xml: string) {
  if (!formulas.size) {
    return xml;
  }

  return xml.replace(
    /<c r="([A-Z]+[0-9]+)"([^>]*)>(<f>[\s\S]*?<\/f>)<\/c>/gu,
    (markup, address: string, attributes: string, expression: string) => {
      const value = formulas.get(address);
      if (value === undefined || value === null) {
        return markup;
      }

      return (
        '<c r="' +
        address +
        '"' +
        attributes +
        cacheType(value) +
        '>' +
        expression +
        '<v>' +
        cacheValue(value) +
        '</v></c>'
      );
    },
  );
}

function cacheType(value: Exclude<WorkbookScalar, null>) {
  if (typeof value === 'string') {
    return ' t="str"';
  }

  return typeof value === 'boolean' ? ' t="b"' : '';
}

function cacheValue(value: Exclude<WorkbookScalar, null>) {
  if (typeof value === 'string') {
    return escapeXml(escapeSpreadsheetText(value));
  }

  return typeof value === 'boolean' ? String(Number(value)) : String(value);
}

function sheetFormulas(sheet: WorkbookSheet) {
  const formulas = new Map<string, WorkbookScalar>();
  sheet.rows.forEach(({ values }, row) => {
    values.forEach((cell, column) => {
      if (formula(cell)) {
        formulas.set(cellAddress(row + 1, column), cell.value);
      }
    });
  });

  return formulas;
}

function workbookFeatures(
  sheets: readonly WorkbookSheet[],
  settings: readonly ReturnType<typeof nativeMetadata>[],
  diagonals: readonly ReadonlyMap<string, Border>[],
): Feature<ArrayBuffer | Blob> {
  const charts = nativeCharts(sheets);
  const diagonal = nativeDiagonals(diagonals);
  const formulas = sheets.map(sheetFormulas);
  return {
    files: {
      transform: {
        '[Content_Types].xml': { insert: () => charts.contentTypes },
        'xl/styles.xml': {
          transform(content) {
            return diagonal
              .styles(content)
              .replace(
                '<cellXfs ',
                '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs ',
              )
              .replace(
                '</cellXfs>',
                '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>',
              );
          },
        },
        'xl/workbook.xml': {
          transformElementAttributes(tag, attributes) {
            if (tag === 'calcPr') {
              return { calcMode: 'auto', fullCalcOnLoad: 1 };
            }

            const name = attributes.name;
            return tag === 'sheet' && typeof name === 'string'
              ? { ...attributes, name: escapeSpreadsheetText(name) }
              : attributes;
          },
        },
        'xl/worksheets/sheet{id}.xml': {
          transform(content, _sheet, { sheetIndex }) {
            const validation = dropdowns(settings[sheetIndex]!);
            const result = cacheXml(formulas[sheetIndex]!, content);
            return validation
              ? result.replace(/<(?:pageMargins|pageSetup|drawing)\b/u, (tag) => validation + tag)
              : result;
          },
        },
        'xl/drawings/drawing{id}.xml': {
          insert: (_sheet, { sheetIndex }) => charts.drawing(sheetIndex),
        },
        'xl/drawings/_rels/drawing{id}.xml.rels': {
          insert: (_sheet, { sheetIndex }) => charts.drawingRelationships(sheetIndex),
        },
      },
      write: {
        files: (_sheets, archive) => ({
          ...charts.files(),
          ...diagonal.worksheets((name) => archive.read(name)),
        }),
      },
    },
  };
}

export async function exportWorkbookXlsx(snapshot: WorkbookSnapshot): Promise<Uint8Array> {
  const settings = snapshot.sheets.map(({ nativeJson }) => nativeMetadata(nativeJson));
  const styled = snapshot.sheets.map((sheet, index) => styledSheet(sheet, settings[index]!));
  const workbook = writeXlsxFile(
    styled.map(({ options }) => options),
    {
      features: [
        workbookFeatures(
          snapshot.sheets,
          settings,
          styled.map(({ diagonals }) => diagonals),
        ),
      ],
      fontFamily: 'Arial',
      fontSize: 11,
    },
  );

  return new Uint8Array(await workbook.toArrayBuffer());
}
