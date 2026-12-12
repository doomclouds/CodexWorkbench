export function navigationTarget<T>(
  items: readonly T[],
  current: number,
  key: string,
  orientation: 'horizontal' | 'vertical' = 'horizontal',
): T | undefined {
  const vertical = orientation === 'vertical';
  if (key === 'Home') {
    return items[0];
  }
  if (key === 'End') {
    return items.at(-1);
  }
  if (key === (vertical ? 'ArrowUp' : 'ArrowLeft')) {
    return items.at(current > 0 ? current - 1 : -1);
  }
  if (key === (vertical ? 'ArrowDown' : 'ArrowRight')) {
    return items[current + 1] ?? items[0];
  }

  return undefined;
}
