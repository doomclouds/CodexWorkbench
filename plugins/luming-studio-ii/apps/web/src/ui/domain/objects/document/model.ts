import type { DocumentBlock, DocumentContent, DocumentDraft, DocumentJson } from './contracts.js';

export const untitledDocument = '未命名文档';
export const documentTitleLimit = 200;
export const documentTreeDepth = 64;
const archiveDocumentAsset =
  /^\/studio-archive-assets\/[A-Za-z0-9_-]{1,128}\/[A-Za-z0-9_-]{1,128}$/u;

export const emptyDocument: DocumentContent = {
  schemaVersion: 1,
  blocks: [{ id: 'paragraph', type: 'paragraph', props: {}, content: '', children: [] }],
};

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function sameValue(left: unknown, right: unknown, depth = 0): boolean {
  if (left === right) {
    return true;
  }
  if (depth === documentTreeDepth) {
    return false;
  }
  if (Array.isArray(left) && Array.isArray(right)) {
    return (
      left.length === right.length &&
      left.every((value, index) => sameValue(value, right[index], depth + 1))
    );
  }
  if (!isRecord(left) || !isRecord(right)) {
    return false;
  }

  const keys = Object.keys(left);

  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && sameValue(left[key], right[key], depth + 1))
  );
}

export function sameDocument(left: DocumentContent, right: DocumentContent) {
  return sameValue(left.blocks, right.blocks, 0);
}

export function sameDraft(left: DocumentDraft, right: DocumentDraft) {
  return left.title === right.title && sameDocument(left.document, right.document);
}

export function groupDocumentBlocks(blocks: readonly DocumentBlock[], mode: 'reader' | 'html') {
  const groups: (DocumentBlock | DocumentBlock[])[] = [];
  for (const block of blocks) {
    const list = block.type === 'bulletListItem' || block.type === 'numberedListItem';
    const task = mode === 'html' && block.type === 'checkListItem';
    if (!list && !task) {
      groups.push(block);
      continue;
    }

    const previous = groups.at(-1);
    if (Array.isArray(previous) && previous[0]?.type === block.type) {
      previous.push(block);
    } else {
      groups.push([block]);
    }
  }

  return groups;
}

export function flattenBlocks(blocks: readonly DocumentBlock[]): DocumentBlock[] {
  return blocks.flatMap((block) => [block, ...flattenBlocks(block.children ?? [])]);
}

export function inlineText(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(inlineText).join('');
  }
  if (isRecord(value)) {
    return inlineText(value.text ?? value.content);
  }

  return '';
}

export function tableRows(content: DocumentJson | undefined) {
  if (!isRecord(content) || !Array.isArray(content.rows)) {
    return [];
  }

  return content.rows.filter(isRecord).map((row) => (Array.isArray(row.cells) ? row.cells : []));
}

export function documentHeaderRows(content: DocumentJson | undefined) {
  return isRecord(content) ? Number(content.headerRows) || 0 : 0;
}

const alignments = ['left', 'right', 'center', 'justify'] as const;

export function documentAlignment(block: DocumentBlock) {
  return alignments.find((alignment) => alignment === block.props.textAlignment);
}

const inlineColors = {
  gray: '#62666d',
  brown: '#825747',
  red: '#9e303b',
  orange: '#ac571c',
  yellow: '#805d13',
  green: '#22674c',
  blue: '#31687f',
  purple: '#634997',
  pink: '#9b497a',
} as const;

export function documentColor(value: unknown) {
  if (typeof value === 'string' && Object.hasOwn(inlineColors, value)) {
    return inlineColors[value as keyof typeof inlineColors];
  }
}

export function documentHeadingLevel(block: DocumentBlock): number {
  const level = Number(block.props.level);

  return Number.isFinite(level) ? Math.max(1, Math.min(6, Math.trunc(level))) : 1;
}

export function documentListStart(block: DocumentBlock): number | undefined {
  const value = Number(block.props.start);

  return Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

export function documentCellSpan(cell: unknown, dimension: 'colspan' | 'rowspan') {
  if (!isRecord(cell) || !isRecord(cell.props)) {
    return undefined;
  }

  const value = cell.props[dimension];
  const valid = typeof value === 'number' && Number.isInteger(value);

  return valid && value > 1 && value <= 100 ? value : undefined;
}

export function blockText(block: DocumentBlock) {
  if (block.type === 'image') {
    return inlineText(block.props.caption ?? block.props.name).trim();
  }
  if (block.type === 'table') {
    return tableRows(block.content)
      .map((cells) => cells.map(inlineText).join('\t'))
      .join('\n');
  }

  return inlineText(block.content).trim();
}

export function documentText(document: DocumentContent) {
  return flattenBlocks(document.blocks).map(blockText).filter(Boolean).join('\n');
}

export function safeDocumentLink(value: unknown) {
  if (typeof value !== 'string' || !/^https?:\/\//iu.test(value)) {
    return undefined;
  }

  const url = URL.parse(value);
  if (url && !url.username && !url.password) {
    return url.href;
  }
}

export function inlineSerializer(
  plain: (text: string) => string,
  styled: (text: string, styles: Record<string, unknown>) => string,
  link: (url: string, body: string) => string,
) {
  return function serialize(value: unknown): string {
    if (typeof value === 'string') {
      return plain(value);
    }
    if (Array.isArray(value)) {
      return value.map(serialize).join('');
    }
    if (!isRecord(value)) {
      return '';
    }

    if (value.type === 'link') {
      const href = safeDocumentLink(value.href);
      const body = serialize(value.content);

      return href ? link(href, body) : body;
    }

    return typeof value.text === 'string'
      ? styled(value.text, isRecord(value.styles) ? value.styles : {})
      : serialize(value.content);
  };
}

export function safeDocumentImage(value: unknown) {
  if (typeof value !== 'string') {
    return undefined;
  }
  if (/^data:image\/(?:png|jpeg|webp|gif|avif);base64,[a-z0-9+/=]+$/iu.test(value)) {
    return value;
  }
  if (value.startsWith('blob:') && URL.canParse(value)) {
    return value;
  }

  return safeDocumentLink(value);
}

export function safeResolvedDocumentImage(value: unknown) {
  if (typeof value === 'string' && /^data:image\/svg\+xml;base64,[a-z0-9+/=]+$/iu.test(value)) {
    return value;
  }

  return safeDocumentImage(value);
}

export function isPrivateDocumentAssetSource(source: string) {
  if (archiveDocumentAsset.test(source)) {
    return true;
  }

  const url = safeDocumentLink(source) && URL.parse(source);

  return Boolean(url && archiveDocumentAsset.test(url.pathname) && !url.search && !url.hash);
}
