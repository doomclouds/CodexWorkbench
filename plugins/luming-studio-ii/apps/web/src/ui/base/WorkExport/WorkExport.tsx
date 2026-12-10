import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnchoredPopover } from '../AnchoredPopover/AnchoredPopover.js';
import { Button, type ButtonHandle } from '../Button/Button.js';
import { StatusText } from '../StatusText/StatusText.js';
import './WorkExport.css';

interface WorkExportFormat {
  readonly format: string;
  readonly description: string;
  readonly downloadLabel: string;
  readonly onDownload: (signal: AbortSignal) => Promise<string | void>;
}

export interface WorkExportProps {
  readonly title: string;
  readonly formats: readonly WorkExportFormat[];
  readonly icon?: ReactNode;
  readonly onOpen?: () => void;
}

export function WorkExport({ title, formats, icon, onOpen }: WorkExportProps) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const [busyFormat, setBusyFormat] = useState<string>();
  const [feedback, setFeedback] = useState<{ readonly message: string; readonly error: boolean }>();
  const firstDownload = useRef<ButtonHandle>(null);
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
        type="button"
        aria-haspopup="dialog"
        aria-expanded={Boolean(anchor)}
        onClick={(event) => handleOpen(event.currentTarget)}
      >
        {icon}
        分享
      </button>
      <AnchoredPopover
        open={Boolean(anchor)}
        anchor={anchor}
        placement="bottom"
        align="end"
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
        <section className="work-export">
          <header>
            <h2>{title}</h2>
          </header>
          {formats.map((item, index) => (
            <div className="work-export__option" key={item.format}>
              <div className="work-export__format">
                <strong>{item.format}</strong>
                <p>{item.description}</p>
              </div>
              <Button
                ref={index === 0 ? firstDownload : null}
                label={item.downloadLabel}
                variant="primary"
                busy={busyFormat === item.format}
                disabled={busyFormat !== undefined && busyFormat !== item.format}
                onActivate={() => void handleDownload(item)}
              />
            </div>
          ))}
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
