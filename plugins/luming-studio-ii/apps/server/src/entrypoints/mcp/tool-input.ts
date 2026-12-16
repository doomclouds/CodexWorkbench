import * as z from 'zod';

const identifierPatterns = new Set([
  /^[^\p{Cc}]+$/u.source,
  /^[A-Za-z0-9_-]{1,128}$/u.source,
  /^[\p{L}\p{N}_-]{1,128}$/u.source,
]);

const revisionPattern = /^(?:0|[1-9][0-9]{0,19})$/u.source;

function compactField(field: z.core.JSONSchema.BaseSchema) {
  if (typeof field.pattern === 'string' && identifierPatterns.has(field.pattern)) {
    delete field.pattern;
    delete field.minLength;
    delete field.maxLength;
  }
  if (field.pattern === revisionPattern) {
    delete field.pattern;
  }
  if (field.type === 'integer' && field.maximum === Number.MAX_SAFE_INTEGER) {
    delete field.maximum;
  }
}

export function toolInput<T extends z.ZodObject>(
  validation: T,
  discovery: z.ZodObject = validation,
): T {
  const shape = z.toJSONSchema(discovery, {
    target: 'draft-07',
    io: 'input',
    override: ({ jsonSchema }) => compactField(jsonSchema),
  });

  return validation.meta(shape);
}
