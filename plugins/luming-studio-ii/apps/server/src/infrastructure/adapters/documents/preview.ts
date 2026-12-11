import {
  parseDocumentContent,
  type DocumentBlock,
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
      const row = [block.headers, ...block.rows].find((cells) => cells.some((cell) => cell.trim()));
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

export function documentPreviewJson(content: string): string | null {
  const { blocks } = parseDocumentContent(JSON.parse(content));
  const lines = [];
  for (const block of blocks) {
    const line = summarizeBlock(block);
    const characters = Array.from(line.text.replace(/\s+/gu, ' ').trim());
    if (characters.length === 0) {
      continue;
    }

    const excerpt = characters.slice(0, maximumPreviewCharacters).join('');
    lines.push({
      kind: line.kind,
      text: characters.length > maximumPreviewCharacters ? excerpt + '…' : excerpt,
    });

    if (lines.length === maximumPreviewLines) {
      break;
    }
  }

  return lines.length ? JSON.stringify(lines) : null;
}
