import { usePreviewDismiss } from '../use-preview-dismiss.js';
import { useLayoutEffect, useRef, useState } from 'react';
import type { HtmlPageNote } from '../../../data/html-pages/index.js';
import { ActionMenu } from '../../../ui/base/index.js';
import type { LocatedHtmlTarget } from '../HtmlPagePreview.js';

export interface HtmlNotePin {
  note: HtmlPageNote;
  rect: LocatedHtmlTarget['rect'];
}

interface Props {
  pins: readonly HtmlNotePin[];
  selected: string | undefined;
  onOpen: (note: HtmlPageNote, anchor: HTMLButtonElement) => void;
}

function placement(rect: LocatedHtmlTarget['rect']) {
  return {
    left: rect.x * 100 + '%',
    top: rect.y * 100 + '%',
    width: rect.width * 100 + '%',
    height: rect.height * 100 + '%',
  };
}

function PinGroup({ pins, selected, onOpen }: Props) {
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
  const open = Boolean(trigger);
  usePreviewDismiss(trigger, () => setTrigger(null));
  const first = pins[0];
  if (!first) {
    return null;
  }

  const multiple = pins.length > 1;
  const label = multiple ? pins.length + ' 条备注' : '备注 · ' + first.note.text;
  const active = pins.find((pin) => pin.note.noteId === selected);
  return (
    <>
      {active && (
        <span
          aria-hidden="true"
          className="html-note-pin-highlight"
          style={placement(active.rect)}
        />
      )}
      <div className="html-note-pin-position" style={placement(first.rect)}>
        <button
          type="button"
          className="html-note-pin"
          aria-label={label}
          title={label}
          aria-haspopup={multiple ? 'menu' : undefined}
          aria-expanded={multiple ? open : undefined}
          onClick={(event) => {
            if (multiple) {
              setTrigger(open ? null : event.currentTarget);
            } else {
              onOpen(first.note, event.currentTarget);
            }
          }}
        >
          {multiple ? pins.length + ' 条' : '我'}
        </button>
        {multiple && (
          <ActionMenu
            open={open}
            anchor={trigger}
            label="此处的备注"
            items={pins.map(({ note }) => ({ id: note.noteId, label: note.text }))}
            onRequestClose={() => setTrigger(null)}
            onAction={(id) => {
              const target = pins.find(({ note }) => note.noteId === id);
              setTrigger(null);
              if (target && trigger) {
                onOpen(target.note, trigger);
              }
            }}
          />
        )}
      </div>
    </>
  );
}

export function HtmlNotePinGroups({ pins, selected, onOpen }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const layer = root.current;
    if (!layer) {
      return;
    }

    const measure = () => setSize({ width: layer.clientWidth, height: layer.clientHeight });
    measure();
    if (typeof ResizeObserver === 'undefined') {
      return;
    }

    const observer = new ResizeObserver(measure);
    observer.observe(layer);
    return () => observer.disconnect();
  }, []);
  const groups: HtmlNotePin[][] = [];
  for (const pin of pins) {
    const group = groups.find(
      ([first]) =>
        first &&
        Math.abs(first.rect.x - pin.rect.x) * size.width < 26 &&
        Math.abs(first.rect.y - pin.rect.y) * size.height < 26,
    );

    if (group) {
      group.push(pin);
    } else {
      groups.push([pin]);
    }
  }
  return (
    <div ref={root} className="html-note-pin-layer">
      {groups.map((group) => (
        <PinGroup key={group[0]?.note.noteId} pins={group} selected={selected} onOpen={onOpen} />
      ))}
    </div>
  );
}
