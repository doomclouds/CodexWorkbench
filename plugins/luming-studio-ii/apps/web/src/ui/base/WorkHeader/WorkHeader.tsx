import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import './WorkHeader.css';

interface TitleEditor {
  readonly draft: string;
  readonly saving: boolean;
  readonly change: (value: string) => void;
  readonly submit: (retry?: boolean) => void;
  readonly discard: () => void;
}

export interface WorkHeaderProps {
  readonly leading?: ReactNode;
  readonly title: string;
  readonly titleEditor?: TitleEditor;
  readonly titleLabel?: string;
  readonly status?: ReactNode;
  readonly actions?: ReactNode;
}

const titleLimit = 200;

function WorkTitle({
  title,
  titleEditor,
  titleLabel,
}: Pick<WorkHeaderProps, 'title' | 'titleEditor' | 'titleLabel'>) {
  const skipBlur = useRef(false);

  function handleTitleBlur() {
    if (skipBlur.current) {
      skipBlur.current = false;
      return;
    }

    titleEditor?.submit();
  }

  function handleTitleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || !titleEditor || titleEditor.saving) {
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      skipBlur.current = true;
      titleEditor.submit(true);
      event.currentTarget.blur();
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      skipBlur.current = true;
      titleEditor.discard();
      event.currentTarget.blur();
    }
  }

  return (
    <input
      className="work-header__name"
      type="text"
      aria-label={titleLabel ?? '作品名称'}
      title={title}
      maxLength={titleLimit}
      value={titleEditor?.draft ?? title}
      readOnly={!titleEditor || titleEditor.saving}
      onChange={(event) => titleEditor?.change(event.currentTarget.value)}
      onBlur={handleTitleBlur}
      onKeyDown={handleTitleKeyDown}
    />
  );
}

export function WorkHeader({
  leading,
  title,
  titleEditor,
  titleLabel,
  status,
  actions,
}: WorkHeaderProps) {
  return (
    <header className="work-header">
      <div className="work-header__identity">
        {leading}
        <h1 className="work-header__heading" aria-label={title}>
          <span className="work-header__text">{title}</span>
          <WorkTitle title={title} titleEditor={titleEditor} titleLabel={titleLabel} />
        </h1>
        {status}
      </div>
      {actions && <div className="work-header__actions">{actions}</div>}
    </header>
  );
}
