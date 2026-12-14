import * as z from 'zod';
import {
  artifactIdentifier,
  artifactVersion,
  decimalRevision,
  modelVersion,
  studioId,
} from '../artifact-tool-input.js';
import { invalidArgument } from '../errors.js';

export const workUriPrefix = 'studio://works/';
export const workReferenceSchema = z.object({
  kind: z.enum(['document', 'workbook']),
  id: artifactIdentifier,
  revision: artifactVersion,
});

const contextPath = z.tuple([workReferenceSchema.shape.kind, studioId, decimalRevision]);

export function parseWorkUri(uri: string) {
  const path = uri.startsWith(workUriPrefix) && uri.slice(workUriPrefix.length).split('/');
  const result = contextPath.safeParse(path);
  if (!result.success) {
    throw invalidArgument('请提供包含作品类型、ID 和保存版次的 Studio 文档或工作簿链接。');
  }

  const [kind, id, revision] = result.data;
  modelVersion(revision);
  return kind === 'document' ? { documentId: id, revision } : { workbookId: id, revision };
}
