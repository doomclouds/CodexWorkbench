export function normalizeSectionTitle(title: unknown): string | undefined {
  return typeof title === 'string' ? title.trim() || undefined : undefined;
}
