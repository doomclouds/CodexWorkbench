import type { CatalogWork } from '../../data/catalog/index.js';

export function workKey(work: CatalogWork) {
  return work.kind === 'board' ? 'board:' + work.board.boardId : 'htmlPage:' + work.page.pageId;
}
