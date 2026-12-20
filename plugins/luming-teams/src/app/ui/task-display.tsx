import {
  CircleAlert,
  CircleCheck,
  CircleStop,
  CircleX,
  Clock,
  LoaderCircle,
  TriangleAlert,
} from 'lucide-react';
import type { TaskStatus } from '../../contracts/task.ts';
import { StatusText } from './controls.tsx';

export const taskStatusDisplay = {
  queued: { label: '排队中', tone: 'muted', icon: Clock },
  running: { label: '执行中', tone: 'link', icon: LoaderCircle },
  submitted: { label: '待验收', tone: 'warning', icon: Clock },
  accepted: { label: '验收通过', tone: 'success', icon: CircleCheck },
  rejected: { label: '验收未通过', tone: 'danger', icon: CircleX },
  failed: { label: '执行失败', tone: 'danger', icon: CircleAlert },
  cancelled: { label: '已取消', tone: 'muted', icon: CircleStop },
  interrupted: { label: '已中断', tone: 'warning', icon: TriangleAlert },
} as const;

export function TaskStatusText({ status }: { status: TaskStatus }) {
  const { label, tone, icon: Icon } = taskStatusDisplay[status];

  return (
    <StatusText tone={tone}>
      <Icon aria-hidden="true" className={status === 'running' ? 'teams-ui-spinner' : undefined} />
      {label}
    </StatusText>
  );
}

export function dateLabel(timestamp: number) {
  return new Intl.DateTimeFormat('zh-CN', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(timestamp);
}
