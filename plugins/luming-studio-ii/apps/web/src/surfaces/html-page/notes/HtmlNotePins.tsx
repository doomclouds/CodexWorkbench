import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import type {
  HtmlPageNote,
  HtmlPageNoteTarget,
  HtmlPageService,
} from '../../../data/html-pages/index.js';
import type { LocatedHtmlTarget } from '../HtmlPagePreview.js';

import { HtmlNotePinGroups } from './HtmlNotePinGroup.js';

type TargetGroup = readonly HtmlPageNoteTarget[];
type Matches = LocatedHtmlTarget[][];
export type ResolveTargets = (groups: readonly TargetGroup[], reveal: boolean) => Promise<Matches>;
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

      let offset: number | undefined;
      const result: HtmlPageNote[] = [];
      do {
        const page = await service.listNotes(
          { pageId, ...(offset !== undefined ? { offset } : {}) },
          controller.signal,
        );

        if (controller.signal.aborted) {
          return;
        }

        result.push(...page.notes);
        offset = page.nextOffset;
      } while (offset !== undefined);
      unresolved(result.some((note) => !note.resolved));
      setNotes(result.filter((note) => note.revision === revision && note.targets.length));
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
        const matches = await query(
          chunk.map((n) => n.targets),
          false,
        );

        if (!active) {
          return;
        }

        matches.forEach(([first], i) => {
          if (first) {
            next.push({ note: chunk[i]!, rect: first.rect });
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
