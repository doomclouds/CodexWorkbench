export function checkRevision(value: number) {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error('Expected a positive revision.');
  }

  return value;
}
