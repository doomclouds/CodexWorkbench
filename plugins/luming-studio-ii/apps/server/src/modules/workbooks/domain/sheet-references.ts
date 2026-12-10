import { renameFormulaSheetReferences } from '@codexworkbench/luming-studio-ii-contracts/workbooks/formula-references';
import type { WorkbookCell, WorkbookSheet } from './model.js';

function keptFormula(
  value: WorkbookCell,
  previous: WorkbookCell | undefined,
  names: ReadonlyMap<string, string>,
): WorkbookCell {
  if (!value || typeof value !== 'object') {
    return value;
  }
  if (!previous || typeof previous !== 'object' || previous.formula !== value.formula) {
    return value;
  }

  const formula = renameFormulaSheetReferences(value.formula, names);
  return formula === value.formula ? value : { formula, value: null };
}

function retargetSheet(
  sheet: WorkbookSheet,
  previous: WorkbookSheet,
  names: ReadonlyMap<string, string>,
): WorkbookSheet {
  const oldOffsets = new Map(previous.columns.map(({ columnId }, index) => [columnId, index]));
  const oldRows = new Map(previous.rows.map(({ rowId, values }) => [rowId, values]));
  const offsets = sheet.columns.map(({ columnId }) => oldOffsets.get(columnId));
  return {
    ...sheet,
    rows: sheet.rows.map((row) => {
      const before = oldRows.get(row.rowId);
      if (!before) {
        return row;
      }

      return {
        ...row,
        values: row.values.map((value, index) => {
          const offset = offsets[index];
          return keptFormula(value, offset === undefined ? undefined : before[offset], names);
        }),
      };
    }),
  };
}

export function retargetRenamedSheets(
  previous: readonly WorkbookSheet[],
  sheets: readonly WorkbookSheet[],
): readonly WorkbookSheet[] {
  const oldById = new Map(previous.map((sheet) => [sheet.sheetId, sheet]));
  const names = new Map<string, string>();
  for (const { sheetId, name } of sheets) {
    const oldSheet = oldById.get(sheetId);
    if (oldSheet && oldSheet.name !== name) {
      names.set(oldSheet.name.toLowerCase(), name);
    }
  }
  if (!names.size) {
    return sheets;
  }

  return sheets.map((sheet) => {
    const oldSheet = oldById.get(sheet.sheetId);
    return oldSheet ? retargetSheet(sheet, oldSheet, names) : sheet;
  });
}
