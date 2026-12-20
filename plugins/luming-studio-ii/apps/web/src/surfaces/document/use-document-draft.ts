import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import type { DocumentService, DocumentSnapshot } from '../../data/documents/index.js';

interface DraftOptions {
  readonly initial: DocumentSnapshot;
  readonly service: DocumentService;
  readonly createId: () => string;
  readonly readOnly: boolean;
}

type BodyAttempt = Parameters<DocumentService['save']>[0];
type TitleAttempt = Parameters<DocumentService['rename']>[0];
type Blocks = DocumentSnapshot['blocks'];

function draftBody(
  blocks: Blocks,
  previousHeadings?: readonly Extract<Blocks[number], { kind: 'heading' }>[],
  previousOrder?: readonly string[],
) {
  const headings = blocks.filter((block) => block.kind === 'heading');
  const unchanged =
    headings.length === previousHeadings?.length &&
    headings.every((heading, index) => heading === previousHeadings[index]);

  const order = blocks.map(({ id }) => id);
  const orderUnchanged =
    order.length === previousOrder?.length &&
    order.every((id, index) => id === previousOrder[index]);

  return {
    blocks,
    headings: unchanged ? previousHeadings : headings,
    order: orderUnchanged ? previousOrder : order,
  };
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '保存失败，请重试。';
}

export function useDocumentDraft({ initial, service, createId, readOnly }: DraftOptions) {
  const [saved, setSaved] = useState(initial);
  const [{ blocks, headings, order }, setBody] = useState(() => draftBody(initial.blocks));
  const setBlocks = useCallback((update: (current: Blocks) => Blocks) => {
    setBody((current) => draftBody(update(current.blocks), current.headings, current.order));
  }, []);
  const [title, setTitle] = useState(initial.title);
  const [pendingTitle, setPendingTitle] = useState(initial.title);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | undefined>(undefined);
  const bodyAttempt = useRef<BodyAttempt | undefined>(undefined);
  const titleAttempt = useRef<TitleAttempt | undefined>(undefined);
  const bodyChanged = blocks !== saved.blocks;
  const titleChanged = pendingTitle !== saved.title;
  const dirty = bodyChanged || title !== saved.title || titleChanged;

  useEffect(() => () => request.current?.abort(), []);

  async function save() {
    const hasBody = bodyChanged || bodyAttempt.current;
    const hasTitle = titleChanged || titleAttempt.current;
    const changed = hasBody || hasTitle;
    if (readOnly || request.current || !changed) {
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    let snapshot = saved;
    try {
      if (hasBody) {
        const command = bodyAttempt.current ?? {
          documentId: saved.documentId,
          expectedRevision: saved.revision,
          commandId: createId(),
          blocks,
        };
        bodyAttempt.current = command;
        snapshot = await service.save(command, controller.signal);
        if (!controller.signal.aborted) {
          bodyAttempt.current = undefined;
          setSaved({ ...snapshot, blocks: command.blocks });
        }
      }
      if (hasTitle) {
        const command = titleAttempt.current ?? {
          documentId: saved.documentId,
          expectedEntryVersion: snapshot.entryVersion,
          title: pendingTitle,
          commandId: createId(),
        };
        titleAttempt.current = command;
        const renamed = await service.rename(command, controller.signal);
        if (!controller.signal.aborted) {
          titleAttempt.current = undefined;
          setSaved((known) => ({
            ...known,
            title: renamed.title,
            entryVersion: renamed.entryVersion,
          }));
        }
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(errorMessage(failure));
      }
    } finally {
      request.current = undefined;
      if (!controller.signal.aborted) {
        setBusy(false);
      }
    }
  }

  const saveLater = useEffectEvent(save);

  useEffect(() => {
    const changed = bodyChanged || titleChanged;
    const blocked = readOnly || Boolean(error) || busy;
    if (blocked || !changed) {
      return;
    }

    const timer = setTimeout(() => void saveLater(), 600);

    return () => clearTimeout(timer);
  }, [readOnly, error, busy, bodyChanged, titleChanged, blocks, pendingTitle]);

  function submitTitle() {
    const replacement = title.trim();
    if (replacement) {
      setTitle(replacement);
      setPendingTitle(replacement);
    } else {
      setTitle(pendingTitle);
    }
  }

  return {
    saved,
    blocks,
    headings,
    order,
    setBlocks,
    dirty,
    busy,
    error,
    retry: save,
    titleEditor: {
      draft: title,
      saving: false,
      change: setTitle,
      submit: submitTitle,
      discard: () => setTitle(pendingTitle),
    },
  };
}
