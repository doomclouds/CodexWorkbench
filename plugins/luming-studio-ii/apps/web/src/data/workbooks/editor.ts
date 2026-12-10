import { renameFormulaSheetReferences as renameReferences } from '@codexworkbench/luming-studio-ii-contracts/workbooks/formula-references';

export {
  buildNativeWorkbook,
  readNativeCellValue,
  readNativeWorkbook,
  replaceFromNativeWorkbook,
} from './native.js';

export function renameFormulaSheetReferences(
  formula: string,
  renamedSheets: ReadonlyMap<string, string>,
) {
  return renameReferences(formula, renamedSheets);
}
