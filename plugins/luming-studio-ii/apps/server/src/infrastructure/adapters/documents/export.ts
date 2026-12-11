import {
  decodeDocumentImage,
  documentMarkdown,
  type DocumentContent,
} from '@codexworkbench/luming-studio-ii-contracts/documents/model';
import { zipSync } from 'fflate';
import { exportDocumentDocx } from './export-docx.js';
import { exportDocumentHtml } from './export-html.js';
import { documentFigure } from './export-figure.js';

export type DocumentFormat = 'docx' | 'markdown' | 'html';

const encode = new TextEncoder();
const reservedName = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/iu;
const unsupportedNameCharacter = /[\p{Cc}<>:"/\\|?*]/gu;

function safeTitle(title: string) {
  const normalized = Array.from(title)
    .slice(0, 64)
    .join('')
    .replace(unsupportedNameCharacter, '-')
    .trim()
    .replace(/^[. ]+|[. ]+$/gu, '');

  return reservedName.test(normalized) ? '文档-' + normalized : normalized || '文档';
}

function exportMarkdown(title: string, filename: string, content: DocumentContent) {
  const assets: Record<string, Uint8Array> = {};
  let count = 0;
  const body = documentMarkdown(content.blocks, {
    figurePath: (figure) => {
      count += 1;
      const path = 'assets/figure-' + count + '.svg';
      assets[path] = encode.encode(documentFigure(figure).markup);
      return path;
    },
    imagePath: (image) => {
      count += 1;
      const extension = image.mimeType === 'image/png' ? '.png' : '.jpg';
      const path = 'assets/figure-' + count + extension;
      assets[path] = decodeDocumentImage(image).data;
      return path;
    },
  });
  const escapedTitle = title.replace(/[\\`*_{}[\]<>&]/gu, '\\$&');
  const markdown = encode.encode('# ' + escapedTitle + '\n\n' + body + '\n');
  if (count === 0) {
    return {
      filename: filename + '.md',
      content: markdown,
      contentType: 'text/markdown;charset=utf-8',
    };
  }

  return {
    filename: filename + '.zip',
    content: zipSync({ [filename + '.md']: markdown, ...assets }),
    contentType: 'application/zip',
  };
}

export async function exportDocument(
  title: string,
  content: DocumentContent,
  format: DocumentFormat,
) {
  const filename = safeTitle(title);
  switch (format) {
    case 'docx':
      return {
        filename: filename + '.docx',
        content: await exportDocumentDocx(title, content.blocks),
        contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      };
    case 'html':
      return {
        filename: filename + '.html',
        content: encode.encode(exportDocumentHtml(title, content.blocks)),
        contentType: 'text/html;charset=utf-8',
      };
    case 'markdown':
      return exportMarkdown(title, filename, content);
  }
}
