import { useEffect, useRef, useState } from 'react';
import { ArrowUp, X } from 'lucide-react';
import type { HtmlPageContextTarget } from '../../data/html-pages/index.js';
import { AnchoredPopover, Button, StatusText, WorkNoteComposer } from '../../ui/base/index.js';
import {
  useHtmlTargetSelection,
  unavailableSelection,
  type LocateTargets,
  type Selection,
} from './HtmlTargetSelection.js';
import './html-context.css';

type Viewport = { readonly width: number; readonly height: number };

export interface HtmlPageContextDraft {
  readonly text: string;
  readonly area: Selection['area'];
  readonly viewport: Viewport;
  readonly scroll: Readonly<Selection['scroll']>;
  readonly targets: readonly HtmlPageContextTarget[];
}

interface Props {
  readonly collapsed: boolean;
  readonly anchor: HTMLButtonElement;
  readonly layout: string;
  readonly opening: number;
  readonly locate: LocateTargets;
  readonly switchingVersion: boolean;
  readonly onBeginAttach: () => boolean;
  readonly onAttach?: ((draft: HtmlPageContextDraft) => Promise<void>) | undefined;
  readonly onCancel: () => void;
  readonly onAttached: () => void;
  readonly onDismiss: () => void;
  readonly onStatusChange: (status: 'empty' | 'draft') => void;
}

const maxLength = 4000;
const unavailable = '当前窗口不支持附加到 Codex，请在 Codex 中打开此作品。';

function toDraft(
  { area, viewportWidth, viewportHeight, scroll, targets }: Selection,
  text: string,
) {
  return {
    text,
    area,
    viewport: { width: viewportWidth, height: viewportHeight },
    scroll,
    targets: targets.map(({ tag, selector, nodeId, excerpt }) => ({
      tag,
      selector,
      nodeId,
      excerpt,
    })),
  };
}

function targetDetails({ targets }: Selection) {
  return {
    label:
      targets.map(({ tag, nodeId }) => [tag, nodeId].filter(Boolean).join(' · ')).join('、') ||
      '页面选区',
    excerpt: targets
      .map(({ excerpt }) => excerpt)
      .filter(Boolean)
      .join(' · '),
  };
}

function notice(available: boolean, busy: boolean, error: string) {
  if (!available) {
    return <StatusText message={unavailable} />;
  }
  if (busy) {
    return <StatusText message="正在附加到 Codex…" busy announcement="polite" />;
  }

  return error ? <StatusText message={error} tone="error" announcement="assertive" /> : null;
}

export function HtmlContextRequest({
  collapsed,
  anchor,
  layout,
  opening,
  locate,
  switchingVersion,
  onBeginAttach,
  onAttach,
  onCancel,
  onAttached,
  onDismiss,
  onStatusChange,
}: Props) {
  const { selection, overlay, reselect, relocating, needsSelection, validateSelection } =
    useHtmlTargetSelection(locate, layout, opening, !collapsed, onDismiss);
  const [pointAnchor, setPointAnchor] = useState<HTMLSpanElement | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const active = useRef(false);
  const request = text.trim();

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  async function handleAttach() {
    const validSelection = selection && !needsSelection;
    if (!validSelection || !onAttach || !onBeginAttach()) {
      return;
    }

    setBusy(true);
    setError('');
    try {
      const confirmed = await validateSelection();
      if (!active.current) {
        return;
      }
      if (!confirmed) {
        throw new Error('原选区已无法确定，请重新选择。');
      }

      await onAttach(toDraft(confirmed, request));
      if (active.current) {
        onAttached();
      }
    } catch (cause) {
      if (active.current) {
        onStatusChange('draft');
        setError(cause instanceof Error ? cause.message : '未能附加到 Codex，请重试。');
      }
    } finally {
      if (active.current) {
        setBusy(false);
      }
    }
  }

  function handleChange(value: string) {
    setText(value);
    onStatusChange(value.trim() ? 'draft' : 'empty');
  }

  if (collapsed) {
    return null;
  }

  return (
    <>
      {overlay}
      {selection && (
        <span
          ref={setPointAnchor}
          className="html-context-point"
          aria-hidden="true"
          style={{
            left: `clamp(var(--studio-ui-space-2), ${selection.release.x * 100}%, 100% - var(--studio-ui-space-2))`,
            top: `max(${selection.area.y * 100}%, ${selection.release.y * 100}% - 48px)`,
            bottom: `max(${(1 - selection.area.y - selection.area.height) * 100}%, ${(1 - selection.release.y) * 100}% - 48px)`,
          }}
        />
      )}
      {selection && pointAnchor && (
        <AnchoredPopover
          open
          label="附加页面内容"
          anchor={needsSelection && !relocating ? anchor : pointAnchor}
          portalRoot={pointAnchor.closest<HTMLElement>('.studio-html-page')}
          placement="bottom"
          align="start"
          initialFocus={() =>
            panel.current?.querySelector('textarea')?.focus({ preventScroll: true })
          }
          onRequestClose={(reason) => {
            if (reason === 'escape') {
              onDismiss();
            }
          }}
        >
          <div ref={panel} className="html-context-request work-note-composer-popover">
            <WorkNoteComposer
              formless
              target={{
                ...targetDetails(selection),
                closeIcon: <X size={15} />,
                closeLabel: '关闭上下文',
                onClose: onDismiss,
              }}
              notice={
                <>
                  {notice(Boolean(onAttach), busy, error)}
                  {switchingVersion && (
                    <StatusText message="正在切换版本，请稍候。" announcement="polite" />
                  )}
                  {relocating && <StatusText message="正在核对原选区…" announcement="polite" />}
                  {needsSelection && !relocating && (
                    <StatusText
                      message={selection.unavailable ?? unavailableSelection}
                      announcement="polite"
                    />
                  )}
                </>
              }
              extra={
                needsSelection &&
                !relocating && (
                  <Button
                    label="重新选择"
                    disabled={busy}
                    onActivate={() => {
                      setError('');
                      reselect();
                    }}
                  />
                )
              }
              submitIcon={<ArrowUp size={20} aria-hidden="true" />}
              maximumLength={maxLength}
              label="修改要求"
              placeholder="输入修改要求…"
              submitLabel="附加到草稿"
              value={text}
              onChange={handleChange}
              onCancel={onCancel}
              onSubmit={() => void handleAttach()}
              disabled={busy}
              submitDisabled={!onAttach || needsSelection || switchingVersion}
            />
          </div>
        </AnchoredPopover>
      )}
    </>
  );
}
