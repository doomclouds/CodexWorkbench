import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Button } from '../Button/Button.js';
import './WorkHeader.css';

interface TitleEditor {
  readonly draft: string;
  readonly saving: boolean;
  readonly change: (value: string) => void;
  readonly submit: (retry?: boolean) => void;
  readonly discard: () => void;
}

export interface WorkHeaderProps {
  readonly floating?: boolean;
  readonly leading?: ReactNode;
  readonly toolbar?: ReactNode;
  readonly toolbarOverlay?: boolean;
  readonly onBack?: () => void;
  readonly title: string;
  readonly titleEditor?: TitleEditor;
  readonly titleLabel?: string;
  readonly revision?: bigint | undefined;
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

function WorkHeaderBack({ onBack }: { readonly onBack: () => void }) {
  return (
    <span className="work-header__back">
      <Button
        label="返回工作台"
        icon={
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m12 19-7-7 7-7" />
            <path d="M19 12H5" />
          </svg>
        }
        iconOnly
        variant="ghost"
        onActivate={onBack}
      />
    </span>
  );
}

export function WorkHeader({
  floating,
  leading,
  toolbar,
  toolbarOverlay,
  onBack,
  title,
  titleEditor,
  titleLabel,
  revision,
  status,
  actions,
}: WorkHeaderProps) {
  return (
    <header
      className="work-header"
      data-floating={floating || undefined}
      data-toolbar-overlay={toolbarOverlay || undefined}
    >
      <div className="work-header__identity" data-floating-group={floating || undefined}>
        {onBack && <WorkHeaderBack onBack={onBack} />}
        {leading}
        {floating && (
          <span className="work-header__brand" aria-hidden="true">
            Studio
          </span>
        )}
        <h1 className="work-header__heading" aria-label={title}>
          <span className="work-header__text">{title}</span>
          <WorkTitle title={title} titleEditor={titleEditor} titleLabel={titleLabel} />
        </h1>
        {revision === undefined ? (
          status
        ) : (
          <span className="work-header__revision" aria-label={'当前版本 r' + revision}>
            r{String(revision)}
          </span>
        )}
      </div>
      {(toolbarOverlay || toolbar) && (
        <div className="work-header__toolbar" data-work-toolbar="">
          {toolbar}
        </div>
      )}
      {actions && (
        <div className="work-header__actions" data-floating-group={floating || undefined}>
          {actions}
        </div>
      )}
    </header>
  );
}
