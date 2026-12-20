import {
  Circle,
  CircleAlert,
  CircleCheck,
  CircleStop,
  KeyRound,
  LoaderCircle,
  TriangleAlert,
} from 'lucide-react';
import type { ProviderState } from '../../../contracts/provider-state.ts';
import { StatusText } from '../../ui/index.ts';
import { dateLabel } from '../../ui/task-display.tsx';

const statusDisplay = {
  unknown: { label: '尚未检测', tone: 'muted', icon: Circle },
  checking: { label: '正在检测', tone: 'link', icon: LoaderCircle },
  ready: { label: '最近可用', tone: 'success', icon: CircleCheck },
  auth: { label: '需要认证', tone: 'warning', icon: KeyRound },
  partial: { label: '部分可用', tone: 'warning', icon: TriangleAlert },
  failed: { label: '连接失败', tone: 'danger', icon: CircleAlert },
  disabled: { label: '已停用', tone: 'muted', icon: CircleStop },
} as const;

export type ConnectionState = keyof typeof statusDisplay;

export function ConnectionStatus({ connection = 'unknown' }: { connection?: ConnectionState }) {
  const { tone, label, icon: Icon } = statusDisplay[connection];
  return (
    <StatusText tone={tone} className="teams-admin-fields__diagnostic-state">
      <Icon
        aria-hidden="true"
        className={connection === 'checking' ? 'teams-ui-spinner' : undefined}
      />
      {label}
    </StatusText>
  );
}

export function ServiceTime({ timestamp }: { timestamp: number }) {
  return <time dateTime={new Date(timestamp).toISOString()}>{dateLabel(timestamp)}</time>;
}

export function ServiceTimes({ service }: { service?: ProviderState }) {
  return (
    <div className="teams-admin-fields__service-times">
      <span>
        最近检测{' '}
        {service?.checkedAt === undefined ? '暂无' : <ServiceTime timestamp={service.checkedAt} />}
      </span>
      <span>
        最近确认可用{' '}
        {service?.lastSuccessAt === undefined ? (
          '暂无'
        ) : (
          <ServiceTime timestamp={service.lastSuccessAt} />
        )}
      </span>
      <span>
        最近成功执行{' '}
        {service?.lastTaskAt === undefined ? (
          '暂无'
        ) : (
          <ServiceTime timestamp={service.lastTaskAt} />
        )}
      </span>
    </div>
  );
}
