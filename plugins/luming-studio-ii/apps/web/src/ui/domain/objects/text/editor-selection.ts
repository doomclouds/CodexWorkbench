import { readDocument } from './editor-document.js';
import { cleanText } from './editor-model.js';
import type { DocumentText, SelectionOffsets, TextRecord } from './editor-model.js';

export function selectionOffsets(
  root: HTMLElement,
  value: DocumentText,
): SelectionOffsets | undefined {
  const selection = root.ownerDocument.getSelection();
  if (!selection?.rangeCount) {
    return;
  }

  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) {
    return;
  }

  const offset = (node: Node, at: number) => {
    const record = value.records.find((record) => record.node === node);
    if (record) {
      return record.start + cleanText((node.textContent ?? '').slice(0, at)).length;
    }

    for (const candidate of value.records) {
      const probe = root.ownerDocument.createRange();
      probe.selectNodeContents(candidate.node);
      if (probe.comparePoint(node, at) <= 0) {
        return candidate.start;
      }
    }
    return value.length;
  };

  return {
    start: offset(range.startContainer, range.startOffset),
    end: offset(range.endContainer, range.endOffset),
  };
}

export function restoreSelection(root: HTMLElement, offsets: SelectionOffsets) {
  const value = readDocument(root);
  const point = (at: number): [Node, number] => {
    const empty = value.records.find(
      (record) =>
        record.start === at && record.end === at && record.node.textContent?.includes('\u200b'),
    );

    if (empty) {
      return [empty.node, 1];
    }

    const record = value.records.find((record) => at >= record.start && at <= record.end);
    if (record) {
      return [record.node, Math.min(record.node.length, at - record.start)];
    }

    const index = Math.max(
      0,
      value.starts.findLastIndex((start) => start <= at),
    );

    return [value.lines[index]?.element ?? root, 0];
  };
  const range = root.ownerDocument.createRange();
  range.setStart(...point(offsets.start));
  range.setEnd(...point(offsets.end));
  const selection = root.ownerDocument.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

export function selectedRecords(
  { records }: DocumentText,
  { start, end }: SelectionOffsets,
  caret?: Node | null,
) {
  const collapsed = start === end;
  if (collapsed && caret) {
    const focused = records.find(({ node }) => node === caret);
    if (focused) {
      return [focused];
    }
  }

  return records.filter((record) =>
    collapsed
      ? record.start <= start && record.end >= start
      : record.start < end && record.end > start,
  );
}

function wholeLink(records: TextRecord[], run: TextRecord, href: string) {
  const index = records.indexOf(run);
  let { start, end } = run;
  for (let i = index - 1; records[i]?.end === start && records[i]?.run.href === href; i--) {
    start = records[i]!.start;
  }
  for (let i = index + 1; records[i]?.start === end && records[i]?.run.href === href; i++) {
    end = records[i]!.end;
  }

  return { start, end };
}

export function selectedLink(
  value: DocumentText,
  selection: SelectionOffsets,
  caret?: Node | null,
) {
  const records = selectedRecords(value, selection, caret);
  const first = records[0];
  const href = first?.run.href;
  if (!first || !href || !records.every(({ run }) => run.href === href)) {
    return undefined;
  }

  const range =
    selection.start === selection.end ? wholeLink(value.records, first, href) : undefined;

  return { href, selection: range ?? selection };
}
