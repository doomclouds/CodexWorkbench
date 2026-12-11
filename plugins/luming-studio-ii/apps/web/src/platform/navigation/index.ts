export type StudioLocation =
  | { readonly kind: 'workbench' }
  | { readonly kind: 'whiteboard'; readonly boardId: string }
  | { readonly kind: 'html-page'; readonly pageId: string }
  | { readonly kind: 'recycle-bin' }
  | { readonly kind: 'document'; readonly documentId: string }
  | { readonly kind: 'workbook'; readonly workbookId: string };
