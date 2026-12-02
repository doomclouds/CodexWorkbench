const pageProblems = new Map<number, string>([
  [403, '当前用户没有访问此作品的权限。'],
  [404, '找不到这个 HTML 页面或修订。'],
  [409, '作品已有新版本。请先读取最新版本。'],
  [413, 'HTML 源码超过大小限制。'],
]);

export function describePageProblem(error: unknown, fallback: string) {
  if (error instanceof Error && 'status' in error && typeof error.status === 'number') {
    return pageProblems.get(error.status) ?? fallback;
  }

  return fallback;
}
