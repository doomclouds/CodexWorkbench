import {
  documentTaskDependents as taskDependents,
  maxDocumentImageBytes as imageLimit,
  maxTaskAcceptanceLength as summaryLimit,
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
export const maxTaskAcceptanceLength = summaryLimit;

export function documentTaskDependents(blocks: readonly DocumentBlock[], taskId: string) {
  return taskDependents(blocks, taskId);
}

export function parseDocumentContent(input: unknown) {
  return parseContent(input);
}

export type { DocumentBlock, DocumentSelection, DocumentSource };
