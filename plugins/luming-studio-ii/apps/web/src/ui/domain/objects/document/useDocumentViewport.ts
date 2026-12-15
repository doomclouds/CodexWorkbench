import { useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { ScrollRegionHandle, ScrollRegionPosition } from '../../../base/index.js';
import type {
  DocumentActivity,
  DocumentBlock,
  DocumentContent,
  DocumentNoteSource,
  DocumentObjectProps,
} from './contracts.js';
import { DocumentCanvasReadingPaper } from './document-presentation.js';
import { blockText, flattenBlocks } from './model.js';

const emptyPosition: ScrollRegionPosition = { left: 0, top: 0 };
export const nativeControl = '[contenteditable],input,textarea,select,button,a[href]';

function blockAt(root: HTMLElement, id: string) {
  const candidates = root.querySelectorAll<HTMLElement>('[data-document-read-block],[data-id]');

  return Array.from(candidates).find(
    (element) => (element.dataset.documentReadBlock ?? element.dataset.id) === id,
  );
}

interface HeadingAnchor {
  readonly id: string;
  readonly heading: HTMLElement;
}

function* headingAnchors(paper: HTMLElement) {
  for (const heading of paper.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6')) {
    const block = heading.closest<HTMLElement>('[data-document-read-block],[data-id]');
    const id = block?.dataset.documentReadBlock ?? block?.dataset.id;
    if (id) {
      yield { heading, id };
    }
  }
}

function headingAtScroll(
  paper: HTMLElement,
  region: HTMLElement,
  headings: readonly HeadingAnchor[] | undefined,
) {
  const atBottom =
    region.scrollTop > 0 && region.scrollHeight - region.clientHeight - region.scrollTop <= 1;
  const top = region.getBoundingClientRect().top + 1;
  if (!headings) {
    let current: string | undefined;
    for (const { heading, id } of headingAnchors(paper)) {
      if (current !== undefined && !atBottom && heading.getBoundingClientRect().top > top) {
        break;
      }

      current = id;
    }

    return current;
  }
  if (atBottom) {
    return headings.at(-1)?.id;
  }

  let start = 0;
  let end = headings.length;
  while (end - start > 1) {
    const middle = Math.floor((start + end) / 2);
    const entry = headings[middle];
    if (entry && entry.heading.getBoundingClientRect().top <= top) {
      start = middle;
    } else {
      end = middle;
    }
  }

  return headings[start]?.id;
}

function useOutlineTracking(headings: readonly DocumentBlock[]) {
  const selectedId = useRef<string | undefined>(undefined);
  const highlight = useRef<((id?: string) => void) | undefined>(undefined);
  const attachOutline = useCallback(
    (node: HTMLElement | null) => {
      if (!node) {
        highlight.current = undefined;
        return;
      }

      const buttons = node.querySelectorAll('button');
      const links = new Map(headings.map(({ id }, index) => [id, buttons[index]]));
      let active = node.querySelector<HTMLButtonElement>('button[aria-current]');
      const select = (id?: string) => {
        const next = (id && links.get(id)) || buttons[0] || null;
        if (active !== next) {
          active?.removeAttribute('aria-current');
          next?.setAttribute('aria-current', 'location');
          active = next;
        }
      };
      highlight.current = select;
      select(selectedId.current);
    },
    [headings],
  );

  const setHeadingId = useCallback((id?: string) => {
    selectedId.current = id;
    highlight.current?.(id);
  }, []);

  return { attachOutline, setHeadingId };
}

function blockSearch(blocks: readonly DocumentBlock[], find: string) {
  const target = find.trim().toLocaleLowerCase();

  return target
    ? blocks.filter((block) => blockText(block).toLocaleLowerCase().includes(target))
    : [];
}

function notePosition(root: HTMLElement, first: HTMLElement, requested?: { x: number; y: number }) {
  const owner = root.closest('.studio-document-surface') ?? root;
  const bounds = owner.getBoundingClientRect();
  const block = first.getBoundingClientRect();
  if (bounds.width <= 0 || bounds.height <= 0) {
    return undefined;
  }

  const unit = (value: number) => Math.max(0, Math.min(1, value));
  const point = requested ?? { x: block.right, y: block.top + Math.min(6, block.height / 2) };

  return {
    u: unit((point.x - bounds.left) / bounds.width),
    v: unit((point.y - bounds.top) / bounds.height),
  };
}

function firstSelectedText(sequence: TreeWalker, range: Range) {
  const { startContainer, startOffset } = range;
  let before = startContainer;
  if (startContainer.nodeType === Node.ELEMENT_NODE && startOffset > 0) {
    before = startContainer.childNodes.item(startOffset - 1);
    while (before.lastChild) {
      before = before.lastChild;
    }
  }
  sequence.currentNode = before;

  return startContainer.nodeType === Node.TEXT_NODE ? startContainer : sequence.nextNode();
}

function selectionBlocks(root: HTMLElement, range: Range) {
  const blocks = new Map<string, HTMLElement>();
  const sequence = root.ownerDocument.createTreeWalker(
    range.commonAncestorContainer,
    NodeFilter.SHOW_TEXT,
  );

  for (
    let text = firstSelectedText(sequence, range);
    text && range.intersectsNode(text);
    text = sequence.nextNode()
  ) {
    if (!text.textContent?.trim()) {
      continue;
    }

    const block = text.parentElement?.closest<HTMLElement>('[data-document-read-block]');
    const id = block?.dataset.documentReadBlock;
    if (block && id) {
      blocks.set(id, block);
    }
  }

  return blocks;
}

function documentSelection(root: HTMLElement, version: number): DocumentNoteSource | undefined {
  const selection = root.ownerDocument.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) {
    return undefined;
  }

  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) {
    return undefined;
  }

  const selected = selectionBlocks(root, range);
  const first = selected.values().next().value;
  const point = first && notePosition(root, first);
  const blockIds = Array.from(selected.keys());
  const quote = selection.toString().trim();

  return blockIds.length && quote && point ? { blockIds, quote, version, ...point } : undefined;
}

export function useDocumentViewport(
  mode: DocumentActivity['mode'],
  value: DocumentContent,
  version: number,
  nativeBlockRequest?: DocumentObjectProps['nativeBlockRequest'],
  focused = false,
  openingEditor = false,
) {
  const body = useRef<HTMLDivElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  const publishPaper = useContext(DocumentCanvasReadingPaper);
  const publishReadingPaper = focused ? publishPaper : undefined;
  const attachPaper = useCallback(
    (node: HTMLDivElement | null) => {
      body.current = node;
      publishReadingPaper?.(node);
    },
    [publishReadingPaper],
  );
  const scroll = useRef<ScrollRegionHandle>(null);
  const position = useRef({ inline: emptyPosition, expanded: emptyPosition });
  const previousMode = useRef(mode);
  const selection = useRef<DocumentNoteSource | undefined>(undefined);
  const [selectionVersion, setSelectionVersion] = useState<number>();
  const [find, setFind] = useState('');
  const [index, setIndex] = useState(0);
  const anchors = useRef<readonly HeadingAnchor[] | undefined>(undefined);
  const headingJump = useRef<number | undefined>(undefined);
  const { blocks, headings } = useMemo(() => {
    const blocks = flattenBlocks(value.blocks);

    return { blocks, headings: blocks.filter((block) => block.type === 'heading') };
  }, [value.blocks]);
  const { attachOutline, setHeadingId } = useOutlineTracking(headings);
  useLayoutEffect(() => {
    const paper = body.current;
    anchors.current =
      focused && mode === 'read' && paper ? Array.from(headingAnchors(paper)) : undefined;
  }, [focused, mode, headings]);
  const matches = useMemo(() => blockSearch(blocks, find), [blocks, find]);
  const matchIndex = index % Math.max(1, matches.length);
  const currentId = matches[matchIndex]?.id;
  const matchingIds = useMemo(() => new Set(matches.map((block) => block.id)), [matches]);
  const expanded = mode !== 'inline';
  const selectedSource = nativeBlockRequest?.id;
  const sourceSequence = nativeBlockRequest?.sequence;

  useLayoutEffect(() => {
    if (selectedSource && sourceSequence !== undefined && body.current) {
      blockAt(body.current, selectedSource)?.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedSource, sourceSequence]);

  useLayoutEffect(() => {
    if (previousMode.current === mode) {
      return;
    }

    const continuesInline = previousMode.current === 'inline' && openingEditor;
    previousMode.current = mode;
    const target = expanded && !continuesInline ? 'expanded' : 'inline';
    scroll.current?.scrollTo(position.current[target]);
  }, [expanded, mode, openingEditor]);

  useLayoutEffect(() => {
    if (currentId && body.current) {
      blockAt(body.current, currentId)?.scrollIntoView({ block: 'nearest' });
    }
  }, [currentId, expanded, mode]);

  function handleScroll(positionNow: ScrollRegionPosition) {
    const view = expanded ? 'expanded' : 'inline';
    const movedVertically = position.current[view].top !== positionNow.top;
    const followsOutline = focused && movedVertically;
    position.current[view] = positionNow;
    const paper = body.current;
    const region = paper?.parentElement;
    if (followsOutline && paper && region) {
      const jump = headingJump.current;
      headingJump.current = undefined;
      if (jump === undefined || Math.abs(positionNow.top - jump) > 1) {
        setHeadingId(headingAtScroll(paper, region, anchors.current));
      }
    }
  }

  function handleFind(valueNow: string) {
    setFind(valueNow);
    setIndex(0);
  }

  function advance(direction: number) {
    const count = matches.length;
    if (count) {
      setIndex((current) => (current + direction + count) % count);
    }
  }

  const reveal = useCallback(
    (id: string) => {
      const paper = body.current;
      const block = paper && blockAt(paper, id);
      if (!block) {
        return;
      }

      const region = paper.parentElement;
      if (!focused || !region) {
        block.scrollIntoView({ block: 'nearest' });
        return;
      }

      const offset = block.getBoundingClientRect().top - region.getBoundingClientRect().top;
      const top = Math.max(
        0,
        Math.min(region.scrollTop + offset, region.scrollHeight - region.clientHeight),
      );
      setHeadingId(id);
      headingJump.current = top !== region.scrollTop ? top : undefined;
      scroll.current?.scrollTo({ top });
    },
    [focused, setHeadingId],
  );

  function captureSelection() {
    const element = body.current;
    selection.current = element ? documentSelection(element, version) : undefined;
    setSelectionVersion(selection.current?.version);
  }

  function firstVisibleBlock() {
    const paper = body.current;
    const region = paper?.parentElement;
    if (!paper || !region) {
      return undefined;
    }

    const { top, bottom } = region.getBoundingClientRect();
    const blocks = paper.querySelectorAll<HTMLElement>('[data-document-read-block]');
    const first = Array.from(blocks).find((block) => {
      const bounds = block.getBoundingClientRect();
      return bounds.bottom > top && bounds.top < bottom;
    });

    return first?.dataset.documentReadBlock;
  }

  function readSelection() {
    return selection.current?.version === version ? selection.current : undefined;
  }

  function noteForBlock(
    id: string,
    requested?: { x: number; y: number },
  ): DocumentNoteSource | undefined {
    const root = body.current;
    const node = root && blockAt(root, id);
    const block = blocks.find((candidate) => candidate.id === id);
    if (!root || !node || !block) {
      return undefined;
    }

    const point = notePosition(root, node, requested);

    return point && { blockIds: [id], quote: blockText(block), version, ...point };
  }

  function handleSelectAll(event: KeyboardEvent<HTMLDivElement>) {
    const command = event.ctrlKey || event.metaKey;
    const read = mode !== 'edit' && event.key.toLowerCase() === 'a';
    if (!command || !read || event.altKey) {
      return;
    }

    const target = event.target;
    const element = body.current?.querySelector('.studio-document-reading');
    const controlled = target instanceof Element && target.closest(nativeControl);
    if (!element || controlled) {
      return;
    }

    const { ownerDocument } = element;
    const range = ownerDocument.createRange();
    range.selectNodeContents(element);
    const current = ownerDocument.getSelection();
    current?.removeAllRanges();
    current?.addRange(range);
    event.preventDefault();
    event.stopPropagation();
    captureSelection();
  }

  return {
    body,
    attachPaper,
    scroll,
    readSelection,
    noteForBlock,
    canAnnotate: selectionVersion === version,
    find,
    matches,
    currentId,
    matchIndex,
    matchingIds,
    searchField,
    headings,
    attachOutline,
    handleScroll,
    handleFind,
    advance,
    reveal,
    captureSelection,
    firstVisibleBlock,
    handleSelectAll,
  };
}
