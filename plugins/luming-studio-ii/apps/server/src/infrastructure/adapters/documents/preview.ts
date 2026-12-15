import type {
  DocumentContent,
  DocumentBlock,
} from '@codexworkbench/luming-studio-ii-contracts/documents/model';
import { tokenizeExportMarkdown, type Token } from './export-content.js';

const maximumPreviewLines = 5;
const maximumPreviewCharacters = 96;

function tokenText(token: Token): string {
  if (token.type === 'space' || token.type === 'hr') {
    return '';
  }
  if ('tokens' in token && Array.isArray(token.tokens)) {
    return token.tokens.map(tokenText).join('');
  }
  if ('items' in token && Array.isArray(token.items)) {
    return token.items.map(tokenText).join(' ');
  }

  return 'text' in token && typeof token.text === 'string' ? token.text : '';
}

function summarizeBlock(block: DocumentBlock) {
  switch (block.kind) {
    case 'heading':
      return { kind: 'heading', text: block.text };
    case 'text':
      return {
        kind: 'text',
        text: tokenizeExportMarkdown(block.markdown.slice(0, 1024)).map(tokenText).join(' '),
      };
    case 'table': {
      const hasText = (cells: readonly string[]) => cells.some((cell) => cell.trim());
      const row = hasText(block.headers) ? block.headers : block.rows.find(hasText);
      return { kind: 'table', text: row?.filter((cell) => cell.trim()).join(' · ') ?? '' };
    }
    case 'figure':
    case 'image':
      return { kind: 'figure', text: block.caption || '插图' };
    case 'reference':
      return { kind: 'text', text: block.label };
    case 'task':
      return { kind: 'heading', text: block.title };
  }
}

function previewText(text: string) {
  const normalized = text.replace(/\s+/gu, ' ').trim();
  if (normalized.length <= maximumPreviewCharacters) {
    return normalized;
  }

  let length = 0;
  let result = '';
  for (const character of normalized) {
    if (length === maximumPreviewCharacters) {
      return result + '…';
    }

    result += character;
    length++;
  }
  return result;
}

export function documentPreviewJson({ blocks }: DocumentContent): string | null {
  const lines = [];
  for (const block of blocks) {
    const line = summarizeBlock(block);
    const text = previewText(line.text);
    if (!text) {
      continue;
    }

    lines.push({ kind: line.kind, text });

    if (lines.length === maximumPreviewLines) {
      break;
    }
  }

  return lines.length ? JSON.stringify(lines) : null;
}
