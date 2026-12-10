import type { ReactNode } from 'react';
import './WorkHeaderNotice.css';

export interface WorkHeaderNoticeProps {
  readonly children: ReactNode;
}

export function WorkHeaderNotice({ children }: WorkHeaderNoticeProps) {
  return (
    <div className="work-header-notice" role="status">
      {children}
    </div>
  );
}
