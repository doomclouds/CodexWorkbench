import type { PlanEntry, SessionNotification } from '@agentclientprotocol/sdk';

const reportLimit = 1000;
const statusLabels: Record<PlanEntry['status'], string> = {
  pending: '待处理',
  in_progress: '进行中',
  completed: '已完成',
};

function limit(text: string) {
  const cleaned = text.replaceAll('\0', '').toWellFormed().trim();
  return cleaned.length <= reportLimit
    ? cleaned
    : `${cleaned.slice(0, reportLimit - 1).toWellFormed()}…`;
}

function summarize(entries: PlanEntry[]) {
  if (entries.length === 0) {
    return '';
  }

  const completed = entries.filter((entry) => entry.status === 'completed').length;
  const inProgress = entries.filter((entry) => entry.status === 'in_progress').length;
  const items = entries.map((entry) => {
    const content = entry.content.trim().replace(/\s+/gu, ' ');
    return `${statusLabels[entry.status]} ${content}`;
  });

  return `计划（已完成 ${completed}/${entries.length}，进行中 ${inProgress}）\n${items.join('\n')}`;
}

export function createPlanTracker() {
  const plans = new Map<string | null, string>();
  let lastReport: string | undefined;

  function report(text: string) {
    if (text === lastReport) {
      return;
    }

    lastReport = text;
    return text;
  }

  function replace(id: string | null, text: string) {
    const next = limit(text);
    const previous = plans.get(id);
    if (previous === next || (!previous && !next)) {
      return;
    }

    plans.set(id, next);
    return report(next || '计划已清空');
  }

  function observe(update: SessionNotification['update']): string | undefined {
    if (
      update.sessionUpdate !== 'plan' &&
      update.sessionUpdate !== 'plan_update' &&
      update.sessionUpdate !== 'plan_removed'
    ) {
      return;
    }

    switch (update.sessionUpdate) {
      case 'plan':
        return replace(null, summarize(update.entries));
      case 'plan_update': {
        const plan = update.plan;
        return replace(
          plan.planId,
          plan.type === 'items' ? summarize(plan.entries) : plan.content.trim(),
        );
      }
      case 'plan_removed': {
        const previous = plans.get(update.planId);
        if (!plans.delete(update.planId)) {
          return;
        }

        return report(previous ? limit(`计划已移除\n${previous}`) : '计划已移除');
      }
    }
  }

  return { observe };
}
