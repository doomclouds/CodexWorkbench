import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import type {
  HtmlPageNote,
  HtmlNotePagePosition,
  HtmlPageService,
} from '../../../data/html-pages/index.js';
import type { LocatedHtmlTarget } from '../HtmlPagePreview.js';

import { HtmlNotePinGroups } from './HtmlNotePinGroup.js';

type PinRect = LocatedHtmlTarget['rect'] | undefined;
export type ResolveTargets = (
  notes: readonly HtmlPageNote[],
  reveal: boolean,
) => Promise<PinRect[]>;
export type WatchLayout = (listener: () => void) => (() => void) | undefined;
interface Pin {
  note: HtmlPageNote;
  rect: LocatedHtmlTarget['rect'];
}

export function HtmlNotePins({
  pageId,
  revision,
  service,
  version,
  resolve,
  watchLayout,
  selected,
  hidden,
  onOpen,
  onUnresolvedChange,
}: {
  pageId: string;
  revision: bigint;
  service: HtmlPageService;
  version: number;
  resolve: ResolveTargets;
  watchLayout: WatchLayout;
  selected: string | undefined;
  hidden: boolean;
  onOpen: (note: HtmlPageNote, anchor: HTMLButtonElement) => void;
  onUnresolvedChange?: ((value: boolean) => void) | undefined;
}) {
  const [all, setNotes] = useState<HtmlPageNote[]>([]);
  const [pins, setPins] = useState<Pin[]>([]);
  const notes = useMemo(
    () => all.filter((note) => !note.resolved || note.noteId === selected),
    [all, selected],
  );
  const query = useEffectEvent(resolve);
  const subscribe = useEffectEvent(watchLayout);
  const unresolved = useEffectEvent((value: boolean) => onUnresolvedChange?.(value));
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      if (!service.listNotes) {
        return;
      }

      let position: HtmlNotePagePosition | undefined;
      const result: HtmlPageNote[] = [];
      do {
        const page = await service.listNotes({ pageId, position }, controller.signal);

        if (controller.signal.aborted) {
          return;
        }

        result.push(...page.notes);
        position = page.next;
      } while (position);
      unresolved(result.some((note) => !note.resolved));
      setNotes(
        result.filter((note) => note.revision === revision && (note.targets.length || note.scroll)),
      );
    }
    load().catch((cause: unknown) => {
      if (!controller.signal.aborted && cause instanceof Error) {
        setNotes([]);
      }
    });

    return () => controller.abort();
  }, [pageId, revision, service, version]);
  useEffect(() => {
    if (!notes.length || hidden) {
      return;
    }

    let active = true;
    let busy = false;
    let dirty = false;
    async function update() {
      const next: Pin[] = [];
      for (let i = 0; i < notes.length; i += 32) {
        const chunk = notes.slice(i, i + 32);
        const matches = await query(chunk, false);

        if (!active) {
          return;
        }

        matches.forEach((rect, i) => {
          if (rect) {
            next.push({ note: chunk[i]!, rect });
          }
        });
      }
      setPins(next);
    }
    function tick() {
      if (!active) {
        return;
      }

      if (busy) {
        dirty = true;
        return;
      }
      busy = true;
      dirty = false;
      update()
        .catch((cause: unknown) => {
          if (active && cause instanceof Error) {
            setPins([]);
          }
        })
        .finally(() => {
          busy = false;
          if (dirty) {
            tick();
          }
        });
    }
    const unsubscribe = subscribe(tick);
    tick();
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [notes, hidden]);

  return hidden || !pins.length ? null : (
    <HtmlNotePinGroups
      pins={pins.filter((pin) => notes.includes(pin.note))}
      selected={selected}
      onOpen={onOpen}
    />
  );
}
