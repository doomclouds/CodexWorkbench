import type { JsonValue } from './model.js';
import { contentFits } from './object-content-edits.js';
import { readSafeSvgImage } from './svg-image.js';

const encoder = new TextEncoder();

export function validateSvgSource(source: JsonValue | undefined) {
  if (typeof source !== 'string' || !source.trim()) {
    return { kind: 'rejected', reason: 'invalidEdit' } as const;
  }

  const data = { source };
  if (!contentFits(data)) {
    return { kind: 'rejected', reason: 'tooLarge' } as const;
  }
  if (!readSafeSvgImage(encoder.encode(source))) {
    return { kind: 'rejected', reason: 'invalidEdit' } as const;
  }

  return { kind: 'updated', data } as const;
}
