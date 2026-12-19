export function isFullyQualifiedPath(path: string, separator: '/' | '\\'): boolean {
  if (separator === '/') {
    return path.startsWith('/');
  }

  const windowsPath = path.replaceAll('\\', '/');

  return /^[A-Za-z]:\//u.test(windowsPath) || /^\/\/[^/]+\/[^/]+/u.test(windowsPath);
}
