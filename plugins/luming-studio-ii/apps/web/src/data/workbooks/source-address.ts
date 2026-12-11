import {
  addressBounds,
  cellAddress,
} from '@codexworkbench/luming-studio-ii-contracts/workbooks/address';

export function readWorkbookAddress(address: string) {
  return addressBounds(address);
}

export function workbookColumnName(index: number) {
  return cellAddress(0, index).slice(0, -1);
}
