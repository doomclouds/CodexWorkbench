import { CatalogQueryError } from './cursor.js';

const maxPageSize = 100;
export const maxCatalogOffset = 0xff_ff_ff_ff;

export function validateCatalogPagination(pageSize: number, offset: number | undefined) {
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > maxPageSize) {
    throw new CatalogQueryError('The catalog page size is out of range.');
  }

  const invalidRange = offset !== undefined && (offset < 0 || offset > maxCatalogOffset);
  if (invalidRange || (offset !== undefined && !Number.isInteger(offset))) {
    throw new CatalogQueryError('The catalog offset is out of range.');
  }
}
