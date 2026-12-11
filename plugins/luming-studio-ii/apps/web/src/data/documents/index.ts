import {
  maxDocumentImageBytes as imageLimit,
  parseDocumentContent as parseContent,
  type DocumentBlock,
  type DocumentSelection,
  type DocumentSource,
} from '@codexworkbench/luming-studio-ii-contracts/documents/model';

export type { DocumentExportFormat, DocumentService, DocumentSnapshot } from './contracts.js';
export type { DocumentReferenceDetails, ReadDocumentSource } from './source-contracts.js';
export { createDocumentService } from './protocol.js';
export { documentTemplateBlocks } from './templates.js';
export const maxDocumentImageBytes = imageLimit;

export function parseDocumentContent(input: unknown) {
  return parseContent(input);
}

export type { DocumentBlock, DocumentSelection, DocumentSource };
