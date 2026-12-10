import type { ReactNode, Ref } from 'react';
import './WorkNoteTools.css';

export interface WorkNoteToolsProps {
  annotationIcon: ReactNode;
  listIcon: ReactNode;
  active: boolean;
  open: boolean;
  onAnnotate?: ((anchor: HTMLButtonElement) => void) | undefined;
  onList?: ((anchor: HTMLButtonElement) => void) | undefined;
  unresolved?: boolean | undefined;
  shortcut?: string;
  hideAnnotation?: boolean;
  hideList?: boolean;
  unavailable?: string;
  annotationRef?: Ref<HTMLButtonElement> | undefined;
  annotationHint?: string;
  annotationLabel?: string;
}

export function WorkNoteTools({
  annotationIcon,
  listIcon,
  active,
  open,
  onAnnotate,
  onList,
  unresolved,
  shortcut,
  hideAnnotation,
  hideList,
  unavailable = '当前作品暂未提供此操作',
  annotationRef,
  annotationHint,
  annotationLabel = '备注',
}: WorkNoteToolsProps) {
  const hint = shortcut ? '备注（' + shortcut + '）：点击目标添加备注' : '备注：点击目标添加备注';

  return (
    <div className="work-note-tools">
      {!hideAnnotation && (
        <button
          ref={annotationRef}
          type="button"
          className="work-note-tools__annotation"
          aria-label={annotationLabel}
          title={onAnnotate ? (annotationHint ?? hint) : unavailable}
          aria-keyshortcuts={shortcut}
          aria-pressed={active}
          disabled={!onAnnotate}
          onPointerDown={(event) => {
            if (event.button === 0) {
              event.preventDefault();
            }
          }}
          onClick={(event) => onAnnotate?.(event.currentTarget)}
        >
          {annotationIcon}
        </button>
      )}
      {!hideList && (
        <button
          type="button"
          className="work-note-tools__list"
          aria-label="备注列表"
          aria-description={unresolved ? '有未解决备注' : undefined}
          aria-expanded={open}
          title={onList ? '备注列表' : unavailable}
          disabled={!onList}
          onClick={(event) => onList?.(event.currentTarget)}
        >
          {listIcon}
          {unresolved && <span className="work-note-tools__dot" aria-hidden="true" />}
        </button>
      )}
    </div>
  );
}
