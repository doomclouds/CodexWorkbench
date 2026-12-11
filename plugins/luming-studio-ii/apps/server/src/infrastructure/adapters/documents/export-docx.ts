import {
  decodeDocumentImage,
  documentMarkdown,
  type DocumentBlock,
} from '@codexworkbench/luming-studio-ii-contracts/documents/model';
import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  PageNumber,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type INumberingOptions,
  type IParagraphOptions,
  type IRunOptions,
  type ISectionOptions,
  type ParagraphChild,
} from 'docx';
import { renderSvgPreviewPng } from '../../platform/index.js';
import { exportLink, tokenizeExportMarkdown, type Token, type Tokens } from './export-content.js';
import { documentFigure } from './export-figure.js';

type Numbering = INumberingOptions['config'][number];
type WordBody = Paragraph | Table;

const headings = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3] as const;
const ink = '212B35';
const accent = '345D86';
const muted = '56646C';
const rule = 'D3D9DB';
const headerFill = 'E9EFF5';
const bodyFont = { ascii: 'Arial', hAnsi: 'Arial', cs: 'Arial', eastAsia: 'Microsoft YaHei' };
const mono = { ...bodyFont, ascii: 'Consolas', hAnsi: 'Consolas' };
const tableBorder = { style: BorderStyle.SINGLE, color: rule, size: 4 } as const;
const noBorder = { style: BorderStyle.NIL } as const;
const taskTitleStyle = 'StudioTaskTitle';
const taskBodyStyle = 'StudioTaskBody';
const taskParagraph = {
  border: { left: { style: BorderStyle.SINGLE, color: accent, size: 12, space: 6 } },
  indent: { left: 180 },
};
const encoder = new TextEncoder();

function headingStyle(size: number, before: number, outlineLevel?: number) {
  return {
    run: { size, bold: true, color: ink, font: bodyFont },
    paragraph: {
      outlineLevel,
      keepNext: true,
      keepLines: true,
      spacing: { before, after: 115, line: 280 },
    },
  };
}

function textRun(text: string, style: Omit<IRunOptions, 'text'>) {
  return text
    .split('\n')
    .map((line, index) => new TextRun({ ...style, text: line, break: index ? 1 : undefined }));
}

function linkRuns(token: Tokens.Link, style: Omit<IRunOptions, 'text'>): ParagraphChild[] {
  const url = exportLink(token.href);
  if (!url || url.startsWith('#')) {
    return inlineRuns(token.tokens, style);
  }

  return [
    new ExternalHyperlink({
      link: url,
      children: inlineRuns(token.tokens, { ...style, style: 'Hyperlink' }),
    }),
  ];
}

function inlineRuns(
  tokens: readonly Token[],
  style: Omit<IRunOptions, 'text'> = {},
): ParagraphChild[] {
  return tokens.flatMap((token): ParagraphChild[] => {
    switch (token.type) {
      case 'strong':
        return inlineRuns((token as Tokens.Strong).tokens, { ...style, bold: true });
      case 'em':
        return inlineRuns((token as Tokens.Em).tokens, { ...style, italics: true });
      case 'del':
        return inlineRuns((token as Tokens.Del).tokens, { ...style, strike: true });
      case 'link':
        return linkRuns(token as Tokens.Link, style);
      case 'codespan':
        return textRun((token as Tokens.Codespan).text, { ...style, font: mono });
      case 'br':
        return [new TextRun({ break: 1 })];
      case 'text': {
        const value = token as Tokens.Text;
        return value.tokens ? inlineRuns(value.tokens, style) : textRun(value.text, style);
      }
      case 'image':
      case 'escape':
      case 'html':
        return textRun((token as Tokens.Text).text, style);
      default:
        return textRun(token.raw, style);
    }
  });
}

function tableCell(children: readonly ParagraphChild[], header: boolean) {
  return new TableCell({
    shading: header ? { fill: headerFill } : undefined,
    children: [
      new Paragraph({
        style: 'StudioTableText',
        keepNext: header,
        children,
      }),
    ],
  });
}

function wordTable(rows: readonly TableRow[]) {
  return new Table({
    width: { type: WidthType.PERCENTAGE, size: 100 },
    margins: { left: 100, right: 100 },
    borders: {
      top: noBorder,
      bottom: tableBorder,
      left: noBorder,
      right: noBorder,
      insideHorizontal: tableBorder,
      insideVertical: noBorder,
    },
    rows,
  });
}

function nativeTable(token: Tokens.Table) {
  const header = new TableRow({
    tableHeader: true,
    children: token.header.map(({ tokens }) => tableCell(inlineRuns(tokens, { bold: true }), true)),
  });
  const body = token.rows.map(
    (row) =>
      new TableRow({
        children: row.map(({ tokens }) => tableCell(inlineRuns(tokens), false)),
      }),
  );

  return wordTable([header, ...body]);
}

function exactTable(block: Extract<DocumentBlock, { kind: 'table' }>) {
  const header = new TableRow({
    tableHeader: true,
    children: block.headers.map((text) => tableCell(textRun(text, { bold: true }), true)),
  });
  const body = block.rows.map(
    (row) =>
      new TableRow({
        children: row.map((text) => tableCell(textRun(text, {}), false)),
      }),
  );

  return wordTable([header, ...body]);
}

function nextListNumbering(token: Tokens.List, level: number, definitions: Numbering[]) {
  const reference = 'list-' + (definitions.length + 1);
  definitions.push({
    reference,
    levels: [
      {
        level,
        format: token.ordered ? LevelFormat.DECIMAL : LevelFormat.BULLET,
        text: token.ordered ? '%' + (level + 1) + '.' : '•',
        start: typeof token.start === 'number' ? token.start : 1,
        style: { paragraph: { indent: { left: 360 * (level + 1), hanging: 260 } } },
      },
    ],
  });

  return { reference, level };
}

function listItemParagraphs(
  item: Tokens.ListItem,
  options: IParagraphOptions,
  level: number,
  definitions: Numbering[],
) {
  const lines = item.tokens.filter(({ type }) => type !== 'space');
  const [first, ...rest] = lines;
  const firstText = first?.type === 'text' || first?.type === 'paragraph';
  const nested = firstText ? rest : lines;
  const marker = item.task ? [new TextRun(item.checked ? '☑ ' : '☐ ')] : [];
  const children = firstText ? [...marker, ...inlineRuns([first])] : marker;
  return [
    new Paragraph({ ...options, children }),
    ...markdownWords(nested, definitions, level + 1),
  ];
}

function listParagraphs(token: Tokens.List, definitions: Numbering[], depth: number) {
  const level = Math.min(depth, 8);
  const numbering = nextListNumbering(token, level, definitions);
  return token.items.flatMap((item) => listItemParagraphs(item, { numbering }, level, definitions));
}

function markdownWords(
  tokens: readonly Token[],
  definitions: Numbering[],
  depth = 0,
  proseStyle?: string,
): WordBody[] {
  return tokens.flatMap((token): WordBody[] => {
    switch (token.type) {
      case 'space':
      case 'def':
        return [];
      case 'table':
        return [nativeTable(token as Tokens.Table)];
      case 'list':
        return listParagraphs(token as Tokens.List, definitions, depth);
      case 'heading': {
        const heading = token as Tokens.Heading;
        return [
          new Paragraph({
            heading: headings[Math.min(heading.depth, 3) - 1],
            children: inlineRuns(heading.tokens),
          }),
        ];
      }
      case 'code':
        return [
          new Paragraph({
            children: textRun((token as Tokens.Code).text, { font: mono }),
            shading: { fill: 'F3F3F3' },
          }),
        ];
      case 'blockquote':
        return markdownWords((token as Tokens.Blockquote).tokens, definitions, depth, proseStyle);
      case 'hr':
        return [
          new Paragraph({
            border: { bottom: tableBorder },
          }),
        ];
      case 'paragraph':
        return [
          new Paragraph({
            style: proseStyle,
            children: inlineRuns((token as Tokens.Paragraph).tokens),
          }),
        ];
      default:
        return [new Paragraph({ style: proseStyle, children: inlineRuns([token]) })];
    }
  });
}

type Media = Extract<DocumentBlock, { kind: 'figure' | 'image' }>;
interface SvgDrawing {
  type: 'svg';
  data: Uint8Array;
  fallback: { type: 'png'; data: Uint8Array };
}

interface RasterDrawing {
  type: 'png' | 'jpg';
  data: Uint8Array;
}

type DrawingData = SvgDrawing | RasterDrawing;

function drawing(block: Media, data: DrawingData, width: number, height: number) {
  const scale = Math.min(1, 600 / width, 690 / height);
  const image = new ImageRun({
    ...data,
    transformation: {
      width: Math.max(1, Math.round(width * scale)),
      height: Math.max(1, Math.round(height * scale)),
    },
    altText: { name: block.id, title: block.caption, description: block.caption },
  });

  return [
    new Paragraph({
      children: [image],
      alignment: AlignmentType.CENTER,
      keepNext: Boolean(block.caption),
      spacing: { before: 240, after: 0, line: 240 },
    }),
    ...(!block.caption
      ? []
      : [
          new Paragraph({
            text: block.caption,
            style: 'Caption',
          }),
        ]),
  ];
}

async function wordFigure(block: Extract<DocumentBlock, { kind: 'figure' }>) {
  const svg = documentFigure(block);
  const png = await renderSvgPreviewPng(svg.markup, 1200);
  if (!png) {
    throw new Error('无法生成插图「' + block.caption + '」的 Word 预览。');
  }

  return drawing(
    block,
    {
      type: 'svg',
      data: encoder.encode(svg.markup),
      fallback: { type: 'png', data: png },
    },
    svg.size.width,
    svg.size.height,
  );
}

function wordImage(block: Extract<DocumentBlock, { kind: 'image' }>) {
  const { data, width, height } = decodeDocumentImage(block);
  return drawing(
    block,
    { type: block.mimeType === 'image/png' ? 'png' : 'jpg', data },
    width,
    height,
  );
}

async function wordBlock(block: DocumentBlock, definitions: Numbering[]): Promise<WordBody[]> {
  if (block.kind === 'heading') {
    return [
      new Paragraph({ text: block.text, heading: headings[block.level - 1], keepNext: true }),
    ];
  }
  if (block.kind === 'figure') {
    return wordFigure(block);
  }
  if (block.kind === 'image') {
    return wordImage(block);
  }
  if (block.kind === 'table') {
    return [exactTable(block)];
  }

  if (block.kind === 'task') {
    const content = markdownWords(
      tokenizeExportMarkdown(block.markdown),
      definitions,
      0,
      taskBodyStyle,
    );

    return [
      new Paragraph({
        style: taskTitleStyle,
        text: block.id + '  ' + block.title,
        keepNext: content.length > 0,
      }),
      ...content,
    ];
  }

  return markdownWords(tokenizeExportMarkdown(documentMarkdown([block])), definitions);
}

function pageTitle(title: string) {
  const characters = Array.from(title.replace(/\s+/gu, ' ').trim());
  return characters.length > 48 ? characters.slice(0, 47).join('') + '…' : characters.join('');
}

function engineeringPage(title: string, children: readonly WordBody[]): ISectionOptions {
  return {
    properties: {
      page: {
        margin: { top: 1560, right: 1440, bottom: 1320, left: 1440, header: 720, footer: 600 },
      },
    },
    headers: {
      default: new Header({
        children: [
          new Paragraph({
            text: pageTitle(title),
            style: 'StudioRunningTitle',
          }),
        ],
      }),
    },
    footers: {
      default: new Footer({
        children: [
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            children: [
              new TextRun({
                children: [PageNumber.CURRENT],
                color: muted,
                size: 18,
                font: bodyFont,
              }),
            ],
          }),
        ],
      }),
    },
    children,
  };
}

export async function exportDocumentDocx(title: string, blocks: readonly DocumentBlock[]) {
  const definitions: Numbering[] = [];
  const children: WordBody[] = [new Paragraph({ text: title, heading: HeadingLevel.TITLE })];
  for (const block of blocks) {
    children.push(...(await wordBlock(block, definitions)));
  }

  const doc = new Document({
    title,
    numbering: { config: definitions },
    styles: {
      default: {
        document: {
          run: { color: ink, size: 22, font: bodyFont, language: { eastAsia: 'zh-CN' } },
          paragraph: { spacing: { after: 135, line: 420 } },
        },
        title: headingStyle(44, 0),
        heading1: headingStyle(38, 310, 0),
        heading2: headingStyle(29, 240, 1),
        heading3: headingStyle(24, 190, 2),
        caption: {
          run: { color: '62676B', font: bodyFont, size: 18 },
          paragraph: {
            alignment: AlignmentType.CENTER,
            keepLines: true,
            spacing: { before: 75, after: 230, line: 245 },
          },
        },
        hyperlink: { run: { color: accent, underline: {} } },
      },
      paragraphStyles: [
        {
          id: 'StudioRunningTitle',
          name: 'Studio II Running Title',
          basedOn: 'Normal',
          run: { color: muted, font: bodyFont, size: 18 },
          paragraph: {
            border: {
              top: { style: BorderStyle.SINGLE, color: accent, size: 24, space: 5 },
              bottom: { style: BorderStyle.SINGLE, color: 'C9D5E0', size: 4, space: 6 },
            },
            spacing: { after: 0, line: 280 },
          },
        },
        {
          id: 'StudioTableText',
          name: 'Studio II Table Text',
          basedOn: 'Normal',
          run: { color: ink, font: bodyFont, size: 20 },
          paragraph: { spacing: { before: 90, after: 90, line: 285 } },
        },
        {
          id: taskTitleStyle,
          name: 'Studio II Task Title',
          basedOn: 'Normal',
          run: { color: accent, font: bodyFont, size: 21, bold: true },
          paragraph: { ...taskParagraph, spacing: { before: 215, after: 30, line: 290 } },
        },
        {
          id: taskBodyStyle,
          name: 'Studio II Task Text',
          basedOn: 'Normal',
          run: { color: ink, font: bodyFont, size: 20 },
          paragraph: { ...taskParagraph, spacing: { after: 125, line: 330 } },
        },
      ],
    },
    sections: [engineeringPage(title, children)],
  });

  return new Uint8Array(await Packer.toBuffer(doc));
}
