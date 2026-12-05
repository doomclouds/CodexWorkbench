import type { ReactNode } from 'react';
import './NotePanelHeading.css';

export interface NotePanelHeadingProps {
  title: string;
  icon: ReactNode;
  closeIcon: ReactNode;
  onClose: () => void;
}

export function NotePanelHeading({ title, icon, closeIcon, onClose }: NotePanelHeadingProps) {
  return (
    <header className="note-panel-heading">
      {icon}
      <h2>{title}</h2>
      <button type="button" aria-label={'关闭' + title} onClick={onClose}>
        {closeIcon}
      </button>
    </header>
  );
}
