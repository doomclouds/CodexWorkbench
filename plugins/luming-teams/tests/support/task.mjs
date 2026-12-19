export function request(memberId, requestId, changes = {}) {
  return {
    memberId,
    requestId,
    title: '检查缩放',
    objective: '确认渲染范围',
    instructions: '检查窄窗布局',
    scope: { access: 'read-only', paths: ['src'] },
    references: [{ kind: 'file', path: 'src/view.ts' }],
    acceptanceCriteria: [
      { id: 'layout', description: '检查视口' },
      { id: 'focus', description: '确认焦点' },
    ],
    ...changes,
  };
}

export function verdict(revision, decision = 'accept') {
  return {
    decision,
    expectedRevision: revision,
    summary: '已复核',
    checks: [
      { criterionId: 'layout', result: 'passed', reason: '核对尺寸' },
      {
        criterionId: 'focus',
        result: decision === 'accept' ? 'passed' : 'failed',
        reason: '检查键盘焦点',
      },
    ],
    evidence: [{ kind: 'inspection', description: '独立比对视口和焦点顺序' }],
    ...(decision === 'reject' ? { feedback: '请补充验证' } : {}),
  };
}
