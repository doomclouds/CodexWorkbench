declare module '@fortune-sheet/formula-parser' {
  export function columnLabelToIndex(label: string): number;

  export interface CellAddress {
    readonly row: { readonly index: number };
    readonly column: { readonly index: number };
    readonly sheetName?: string | null;
  }

  interface ParseOptions {
    readonly sheetId: string;
  }

  type SupplyValue = (value: unknown) => void;

  export class Parser {
    on(
      event: 'callCellValue',
      read: (cell: CellAddress, options: ParseOptions, supply: SupplyValue) => void,
    ): this;
    on(
      event: 'callRangeValue',
      read: (
        first: CellAddress,
        last: CellAddress,
        options: ParseOptions,
        supply: SupplyValue,
      ) => void,
    ): this;
    parse(expression: string, options: ParseOptions): { error: string | null; result: unknown };
  }
}
