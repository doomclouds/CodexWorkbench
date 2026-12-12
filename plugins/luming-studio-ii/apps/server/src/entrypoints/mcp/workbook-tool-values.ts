import type { MessageInitShape } from '@bufbuild/protobuf';
import type { WorkbookValueSchema } from '@codexworkbench/luming-studio-ii-contracts/workbooks/service';
import * as z from 'zod';

const formulaSchema = z.strictObject({ formula: z.string().min(2).max(8192).startsWith('=') });
export const valueSchema = z
  .union([z.string().max(32_767), z.number(), z.boolean(), z.null(), formulaSchema])
  .describe('字符串按字面保存，数字用 JSON number。公式用 {formula:"=SUM(A2:A8)"}，清空用 null。');
export const workbookInputRows = z
  .array(z.strictObject({ values: z.array(valueSchema).max(128) }))
  .max(10_000);

export function valueToMessage(
  input: z.infer<typeof valueSchema>,
): MessageInitShape<typeof WorkbookValueSchema> {
  if (input === null) {
    return {};
  }
  if (typeof input === 'object') {
    return { formula: input.formula };
  }
  if (typeof input === 'string') {
    return { value: { case: 'text', value: input } };
  }
  if (typeof input === 'number') {
    return { value: { case: 'number', value: input } };
  }

  return { value: { case: 'boolean', value: input } };
}

export function inputRow({ values }: z.infer<typeof workbookInputRows>[number]) {
  return { values: values.map(valueToMessage) };
}
