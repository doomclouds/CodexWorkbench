import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnchoredPopover } from '../AnchoredPopover/AnchoredPopover.js';
import { StatusText } from '../StatusText/StatusText.js';
import './WorkExport.css';

interface WorkExportFormat {
  readonly format: string;
  readonly extension?: string;
  readonly description: string;
  readonly downloadLabel: string;
  readonly onDownload: (signal: AbortSignal) => Promise<string | void>;
}

export interface WorkExportProps {
  readonly title: string;
  readonly historical?: boolean;
  readonly formats: readonly WorkExportFormat[];
  readonly icon?: ReactNode;
  readonly iconOnly?: boolean;
  readonly onOpen?: () => void;
}

export function WorkExport({
  title,
  formats,
  icon,
  iconOnly = false,
  onOpen,
  historical,
}: WorkExportProps) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const [busyFormat, setBusyFormat] = useState<string>();
  const [feedback, setFeedback] = useState<{ readonly message: string; readonly error: boolean }>();
  const firstDownload = useRef<HTMLButtonElement>(null);
  const triggerButton = useRef<HTMLButtonElement>(null);
  const request = useRef<AbortController | undefined>(undefined);

  useEffect(() => () => request.current?.abort(), []);

  function handleClose() {
    request.current?.abort();
    request.current = undefined;
    setAnchor(null);
    setBusyFormat(undefined);
    setFeedback(undefined);
  }

  function handleOpen(button: HTMLButtonElement) {
    if (anchor) {
      handleClose();
      return;
    }

    onOpen?.();
    setAnchor(button);
  }

  async function handleDownload({ format, onDownload }: WorkExportFormat) {
    if (request.current) {
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    setBusyFormat(format);
    setFeedback(undefined);
    try {
      const message = await onDownload(controller.signal);
      if (message && !controller.signal.aborted) {
        setFeedback({ message, error: false });
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        const message = error instanceof Error ? error.message : '下载失败，请重试。';
        setFeedback({ message, error: true });
      }
    } finally {
      if (request.current === controller) {
        request.current = undefined;
        setBusyFormat(undefined);
      }
    }
  }

  return (
    <>
      <button
        ref={triggerButton}
        className="studio-ui-button work-export__trigger"
        data-variant="ghost"
        data-icon-only={iconOnly || undefined}
        aria-label={iconOnly ? '分享' : undefined}
        title={iconOnly ? '分享' : undefined}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={Boolean(anchor)}
        onClick={(event) => handleOpen(event.currentTarget)}
      >
        {icon}
        {!iconOnly && '分享'}
      </button>
      <AnchoredPopover
        open={Boolean(anchor)}
        anchor={anchor}
        placement={iconOnly ? 'right' : 'bottom'}
        align={iconOnly ? 'start' : 'end'}
        arrow
        label="分享与导出"
        dismissOnFocusOutside
        onRequestClose={(reason) => {
          handleClose();
          if (reason === 'escape') {
            triggerButton.current?.focus({ preventScroll: true });
          }
        }}
        initialFocus={() => firstDownload.current?.focus()}
      >
        <section className="work-export" data-side={iconOnly || undefined}>
          <header>
            <h2>{title}</h2>
          </header>
          <div className="work-export__formats">
            <span className="work-export__label">
              {historical ? '正在导出历史版本' : '选择导出格式'}
            </span>
            {formats.map((item, index) => (
              <button
                type="button"
                className="work-export__option"
                key={item.format}
                ref={index === 0 ? firstDownload : null}
                aria-label={item.downloadLabel}
                aria-description={item.description}
                aria-busy={busyFormat === item.format || undefined}
                aria-disabled={busyFormat === item.format || undefined}
                disabled={busyFormat !== undefined && busyFormat !== item.format}
                onClick={() => void handleDownload(item)}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 3v12m-5-5 5 5 5-5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4" />
                </svg>
                <span className="work-export__format">
                  {item.format}
                  <span>{item.description}</span>
                </span>
                <small>{busyFormat === item.format ? '下载中…' : item.extension}</small>
              </button>
            ))}
          </div>
          {feedback && (
            <StatusText
              message={feedback.message}
              tone={feedback.error ? 'error' : 'neutral'}
              announcement={feedback.error ? 'assertive' : 'polite'}
            />
          )}
        </section>
      </AnchoredPopover>
    </>
  );
}
