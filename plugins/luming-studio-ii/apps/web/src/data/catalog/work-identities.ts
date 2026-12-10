import type { CatalogWork } from './contracts.js';

export function catalogWorkSummary(work: CatalogWork) {
  if (work.kind === 'board') {
    return work.board;
  }

  return work.kind === 'htmlPage' ? work.page : work.workbook;
}

export function catalogWorkId(work: CatalogWork) {
  const entry = catalogWorkSummary(work);

  if ('boardId' in entry) {
    return entry.boardId;
  }

  return 'pageId' in entry ? entry.pageId : entry.workbookId;
}

export function catalogWorkKey(work: CatalogWork) {
  return work.kind + ':' + catalogWorkId(work);
}

export const catalogWorkLabels = {
  board: '白板',
  htmlPage: 'HTML 页面',
  workbook: '表格工作簿',
} as const satisfies Record<CatalogWork['kind'], string>;
