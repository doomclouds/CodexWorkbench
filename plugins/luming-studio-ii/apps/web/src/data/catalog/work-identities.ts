import type { CatalogWork } from './contracts.js';

export function catalogWorkSummary(work: CatalogWork) {
  if (work.kind === 'board') {
    return work.board;
  }

  switch (work.kind) {
    case 'htmlPage':
      return work.page;
    case 'workbook':
      return work.workbook;
    case 'document':
      return work.documentEntry;
  }
}

export function catalogWorkId(work: CatalogWork) {
  const entry = catalogWorkSummary(work);

  if ('boardId' in entry) {
    return entry.boardId;
  }
  if ('pageId' in entry) {
    return entry.pageId;
  }
  if ('workbookId' in entry) {
    return entry.workbookId;
  }

  return entry.documentId;
}

export function catalogWorkKey(work: CatalogWork) {
  return work.kind + ':' + catalogWorkId(work);
}

export const catalogWorkLabels = {
  board: '白板',
  htmlPage: 'HTML 页面',
  workbook: '表格工作簿',
  document: '文档',
} as const satisfies Record<CatalogWork['kind'], string>;
