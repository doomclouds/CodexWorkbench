import { addressBounds } from '@codexworkbench/luming-studio-ii-contracts/workbooks/address';
import * as z from 'zod';
import { invalidArgument } from './errors.js';

export function bounds(address: string) {
  const result = addressBounds(address);
  if (!result) {
    throw invalidArgument('请输入有效的单元格地址或范围，例如 E8 或 A1:E8。');
  }

  return result;
}

export const workbookAddress = z
  .string()
  .trim()
  .max(30)
  .refine((value) => Boolean(addressBounds(value)))
  .describe('A1 地址或矩形范围，例如 E8、A1:E8。第 1 行是表头。');
export const workbookSingleCell = workbookAddress.refine((value) => !value.includes(':'));
