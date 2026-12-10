import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnchoredPopover } from '../AnchoredPopover/AnchoredPopover.js';
import { Button, type ButtonHandle } from '../Button/Button.js';
import { StatusText } from '../StatusText/StatusText.js';
import './WorkExport.css';

export interface WorkExportProps {
  readonly title: string;
  readonly format: string;
  readonly description: string;
  readonly icon?: ReactNode;
  readonly onOpen?: () => void;
  readonly downloadLabel: string;
  readonly onDownload: (signal: AbortSignal) => Promise<string | void>;
}

export function WorkExport({
  title,
  format,
  description,
  icon,
  onOpen,
  downloadLabel,
  onDownload,
}: WorkExportProps) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ readonly message: string; readonly error: boolean }>();
  const closeButton = useRef<ButtonHandle>(null);
  const triggerButton = useRef<HTMLButtonElement>(null);
  const request = useRef<AbortController | undefined>(undefined);

  useEffect(() => () => request.current?.abort(), []);

  function handleClose() {
    request.current?.abort();
    request.current = undefined;
    setAnchor(null);
    setBusy(false);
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

  async function handleDownload() {
    if (request.current) {
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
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
        setBusy(false);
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
        onRequestClose={handleClose}
        initialFocus={() => closeButton.current?.focus()}
        restoreFocus={() => {
          const trigger = triggerButton.current;
          const document = trigger?.ownerDocument;
          if (document?.activeElement === document?.body) {
            trigger?.focus({ preventScroll: true });
          }
        }}
      >
        <section className="work-export">
          <header>
            <h2>{title}</h2>
            <Button ref={closeButton} label="关闭分享" variant="ghost" onActivate={handleClose} />
          </header>
          <div className="work-export__format">
            <strong>{format}</strong>
            <p>{description}</p>
          </div>
          <Button
            label={downloadLabel}
            variant="primary"
            busy={busy}
            onActivate={() => void handleDownload()}
          />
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
