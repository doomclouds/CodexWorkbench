import { inspectRasterImage } from '@codexworkbench/luming-studio-ii-contracts/raster-image';
import { readSafeSvgImage } from '@codexworkbench/luming-studio-ii-contracts/svg-image';
import { addressBounds, rangeAddress } from '@codexworkbench/luming-studio-ii-contracts/workbooks/address';

interface BlockIdentity {
  readonly id: string;
}

export interface DocumentHeading extends BlockIdentity {
  readonly kind: 'heading';
  readonly level: 1 | 2 | 3;
  readonly text: string;
}

export interface DocumentText extends BlockIdentity {
  readonly kind: 'text';
  readonly markdown: string;
}

export interface DocumentTable extends BlockIdentity {
  readonly kind: 'table';
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export interface DocumentFigure extends BlockIdentity {
  readonly kind: 'figure';
  readonly caption: string;
  readonly svg: string;
}

export interface DocumentImage extends BlockIdentity {
  readonly kind: 'image';
  readonly caption: string;
  readonly mimeType: 'image/png' | 'image/jpeg';
  readonly base64: string;
}

export type DocumentSource =
  | { readonly kind: 'workbook'; readonly workbookId: string; readonly sheetId: string; readonly address: string; readonly revision: string }
  | { readonly kind: 'whiteboard'; readonly boardId: string; readonly regionId: string; readonly revision: string }
  | { readonly kind: 'html'; readonly pageId: string; readonly selector: string; readonly revision: string; readonly reproduction?: string };

export interface DocumentReference extends BlockIdentity {
  readonly kind: 'reference';
  readonly label: string;
  readonly source: DocumentSource;
}

export interface DocumentTask extends BlockIdentity {
  readonly kind: 'task';
  readonly title: string;
  readonly markdown: string;
  readonly relatedBlockIds?: readonly string[];
  readonly dependsOn?: readonly string[];
  readonly acceptanceSummary?: string;
}

export type DocumentBlock =
  | DocumentHeading
  | DocumentText
  | DocumentTable
  | DocumentFigure
  | DocumentImage
  | DocumentReference
  | DocumentTask;

export interface DocumentContent {
  readonly blocks: readonly DocumentBlock[];
}

interface DocumentRange {
  readonly startBlockId: string;
  readonly endBlockId: string;
  readonly startOffset?: number;
  readonly endOffset?: number;
}

export type DocumentSelection =
  | { readonly blockIds: readonly string[] }
  | { readonly sectionId: string }
  | { readonly taskId: string }
  | { readonly range: DocumentRange };

const identifierPattern = /^[\p{L}\p{N}_-]{1,128}$/u;
const revisionPattern = /^(?:0|[1-9][0-9]{0,19})$/u;
const maxRevision = 18446744073709551615n;
const encoder = new TextEncoder();
export const maxDocumentImageBytes = 768 * 1024;
export const maxTaskAcceptanceLength = 240;
const maxDocumentImageBase64 = Math.ceil(maxDocumentImageBytes / 3) * 4;

function fields(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`Invalid document ${label}`);
  }

  return value as Record<string, unknown>;
}

function items(value: unknown, label: string): readonly unknown[] {
  if (!Array.isArray(value)) {
    throw new Error(`Invalid document ${label}`);
  }

  return value;
}

function stringValue(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.includes('\u0000')) {
    throw new Error(`Invalid document ${label}`);
  }

  return value;
}

function matchingString(value: unknown, label: string, pattern: RegExp): string {
  const result = stringValue(value, label);
  if (!pattern.test(result)) {
    throw new Error(`Invalid document ${label}`);
  }

  return result;
}

function identifier(value: unknown): string {
  return matchingString(value, 'identifier', identifierPattern);
}

function sourceRevision(value: unknown): string {
  const revision = matchingString(value, 'revision', revisionPattern);
  if (BigInt(revision) > maxRevision) {
    throw new Error('Invalid document source revision');
  }

  return revision;
}

function workbookAddress(value: unknown): string {
  const bounds = addressBounds(stringValue(value, 'workbook address').trim());
  if (!bounds) {
    throw new Error('Invalid document workbook address');
  }

  return rangeAddress(bounds);
}

function parseSource(input: unknown): DocumentSource {
  const value = fields(input, 'reference source');
  const revision = sourceRevision(value.revision);
  switch (value.kind) {
    case 'workbook':
      return {
        kind: value.kind,
        revision,
        workbookId: identifier(value.workbookId),
        sheetId: identifier(value.sheetId),
        address: workbookAddress(value.address),
      };
    case 'whiteboard':
      return {
        kind: value.kind,
        revision,
        boardId: identifier(value.boardId),
        regionId: identifier(value.regionId),
      };
    case 'html':
      return {
        kind: value.kind,
        revision,
        pageId: identifier(value.pageId),
        selector: matchingString(value.selector, 'HTML element selector', /\S/u),
        ...(value.reproduction !== undefined
          ? { reproduction: stringValue(value.reproduction, 'reproduction steps') }
          : {}),
      };
    default:
      throw new Error('Invalid document reference source kind');
  }
}

function parseHeading(id: string, value: Record<string, unknown>): DocumentHeading {
  const level = value.level;
  if (level !== 1 && level !== 2 && level !== 3) {
    throw new Error('Invalid document heading level');
  }

  return { id, kind: 'heading', level, text: stringValue(value.text, 'heading text') };
}

function parseTable(id: string, value: Record<string, unknown>): DocumentTable {
  const headers = items(value.headers, 'table headers').map((cell) => stringValue(cell, 'table header'));
  const rows = items(value.rows, 'table rows').map((row) =>
    items(row, 'table row').map((cell) => stringValue(cell, 'table cell')),
  );
  if (!headers.length || rows.some((row) => row.length !== headers.length)) {
    throw new Error('Document table data must match its columns');
  }

  return { id, kind: 'table', headers, rows };
}

function parseFigure(id: string, value: Record<string, unknown>): DocumentFigure {
  const svg = stringValue(value.svg, 'figure SVG');
  if (!readSafeSvgImage(encoder.encode(svg))) {
    throw new Error('Invalid document SVG figure');
  }

  return { id, kind: 'figure', svg, caption: stringValue(value.caption, 'figure caption') };
}

export function decodeDocumentImage(image: DocumentImage) {
  if (image.base64.length > maxDocumentImageBase64 || !/^[A-Za-z0-9+/]+={0,2}$/u.test(image.base64)) {
    throw new Error('Invalid or oversized document image');
  }
  const binary = atob(image.base64);
  if (binary.length > maxDocumentImageBytes || btoa(binary) !== image.base64) {
    throw new Error('Invalid or oversized document image');
  }
  const data = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) {
    data[index] = binary.charCodeAt(index);
  }
  const raster = inspectRasterImage(data);
  if (raster?.mimeType !== image.mimeType || !raster.size) {
    throw new Error('Invalid PNG or JPEG document image');
  }

  return { data, ...raster.size };
}

function parseImage(id: string, value: Record<string, unknown>): DocumentImage {
  const mimeType = value.mimeType;
  if (mimeType !== 'image/png' && mimeType !== 'image/jpeg') {
    throw new Error('Invalid document image format');
  }

  const image: DocumentImage = {
    id,
    kind: 'image',
    mimeType,
    caption: stringValue(value.caption, 'image caption'),
    base64: stringValue(value.base64, 'image data'),
  };
  decodeDocumentImage(image);

  return image;
}

function parseTask(id: string, value: Record<string, unknown>): DocumentTask {
  const { relatedBlockIds, dependsOn, acceptanceSummary } = value;
  const summary = acceptanceSummary === undefined
    ? undefined
    : matchingString(acceptanceSummary, 'task acceptance summary', /\S/u);
  if (summary !== undefined && summary.length > maxTaskAcceptanceLength) {
    throw new Error(`任务 ${id} 的验收摘要不能超过 ${maxTaskAcceptanceLength} 个字符。`);
  }
  return {
    id,
    kind: 'task',
    title: stringValue(value.title, 'task title'),
    markdown: stringValue(value.markdown, 'task Markdown'),
    ...(relatedBlockIds === undefined
      ? {}
      : { relatedBlockIds: items(relatedBlockIds, 'related blocks').map(identifier) }),
    ...(dependsOn === undefined ? {} : { dependsOn: items(dependsOn, 'task prerequisites').map(identifier) }),
    ...(summary === undefined ? {} : { acceptanceSummary: summary }),
  };
}

function parseBlock(input: unknown): DocumentBlock {
  const value = fields(input, 'block');
  const id = identifier(value.id);
  switch (value.kind) {
    case 'heading':
      return parseHeading(id, value);
    case 'text':
      return { id, kind: value.kind, markdown: stringValue(value.markdown, 'Markdown') };
    case 'table':
      return parseTable(id, value);
    case 'figure':
      return parseFigure(id, value);
    case 'image':
      return parseImage(id, value);
    case 'reference':
      return { id, kind: value.kind, label: stringValue(value.label, 'reference label'), source: parseSource(value.source) };
    case 'task':
      return parseTask(id, value);
    default:
      throw new Error('Invalid document block kind');
  }
}

function indexDependents(tasks: readonly DocumentTask[]) {
  const dependents = new Map<string, string[]>();
  for (const task of tasks) {
    for (const id of task.dependsOn ?? []) {
      const list = dependents.get(id);
      if (list) {
        list.push(task.id);
      } else {
        dependents.set(id, [task.id]);
      }
    }
  }

  return dependents;
}

export function documentTaskDependents(blocks: readonly DocumentBlock[], taskId: string): ReadonlySet<string> {
  const dependents = indexDependents(blocks.filter((block) => block.kind === 'task'));
  const result = new Set(dependents.get(taskId));
  for (const id of result) {
    for (const next of dependents.get(id) ?? []) {
      result.add(next);
    }
  }

  return result;
}

function validateTaskDependencies(tasks: readonly DocumentTask[]): void {
  if (!tasks.some((task) => task.dependsOn?.length)) {
    return;
  }

  const remaining = new Map(tasks.map((task) => [task.id, task.dependsOn?.length ?? 0]));
  const ready: string[] = [];
  for (const { id, dependsOn } of tasks) {
    if (!dependsOn?.length) {
      ready.push(id);
      continue;
    }
    if (dependsOn.includes(id) || new Set(dependsOn).size !== dependsOn.length) {
      throw new Error(`任务 ${id} 的前置任务不能重复或包含自身。`);
    }
    for (const prerequisite of dependsOn) {
      if (!remaining.has(prerequisite)) {
        throw new Error(`任务 ${id} 的前置任务 ${prerequisite} 必须是本文档中的任务。`);
      }
    }
  }

  const dependents = indexDependents(tasks);
  for (const id of ready) {
    for (const next of dependents.get(id) ?? []) {
      const count = remaining.get(next)! - 1;
      remaining.set(next, count);
      if (count === 0) {
        ready.push(next);
      }
    }
  }
  if (ready.length !== tasks.length) {
    throw new Error('前置任务之间存在循环依赖。');
  }
}

function validateBlockLinks(blocks: readonly DocumentBlock[]): void {
  const blockIds = new Set(blocks.map((block) => block.id));
  if (blockIds.size !== blocks.length) {
    throw new Error('Document block identifiers must be unique');
  }

  const tasks = blocks.filter((block) => block.kind === 'task');
  validateTaskDependencies(tasks);
  for (const block of tasks) {
    if (!block.relatedBlockIds) {
      continue;
    }
    const relatedIds = new Set(block.relatedBlockIds);
    if (relatedIds.size !== block.relatedBlockIds.length || relatedIds.has(block.id)) {
      throw new Error(`Invalid related block identifiers for task ${block.id}`);
    }
    if (block.relatedBlockIds.some((id) => !blockIds.has(id))) {
      throw new Error(`Missing related block for task ${block.id}`);
    }
  }
}

export function parseDocumentContent(input: unknown): DocumentContent {
  const content = fields(input, 'content');
  const blocks = items(content.blocks, 'blocks').map(parseBlock);
  validateBlockLinks(blocks);

  return { blocks };
}

export class DocumentSelectionError extends Error {}

function blockIndex(blocks: readonly DocumentBlock[], id: string): number {
  const index = blocks.findIndex((block) => block.id === id);
  if (index < 0) {
    throw new DocumentSelectionError(`Document block ${id} was not found`);
  }

  return index;
}

function sectionBlocks(blocks: readonly DocumentBlock[], id: string): readonly DocumentBlock[] {
  const index = blockIndex(blocks, id);
  const heading = blocks[index];
  if (heading?.kind !== 'heading') {
    throw new DocumentSelectionError(`Document block ${id} is not a heading`);
  }

  const nextHeading = blocks.findIndex((block, position) =>
    position > index && block.kind === 'heading' && block.level <= heading.level,
  );

  return blocks.slice(index, nextHeading < 0 ? undefined : nextHeading);
}

function blockText(block: DocumentBlock): string {
  if (block.kind === 'heading') {
    return block.text;
  }
  if (block.kind === 'text') {
    return block.markdown;
  }

  throw new DocumentSelectionError(`Document block ${block.id} does not support character offsets`);
}

function validOffset(source: string, offset: number): boolean {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > source.length) {
    return false;
  }

  const previous = source.charCodeAt(offset - 1);
  const next = source.charCodeAt(offset);

  return !(previous >= 0xd800 && previous <= 0xdbff && next >= 0xdc00 && next <= 0xdfff);
}

function sliceBlock(block: DocumentBlock, start?: number, end?: number): readonly DocumentBlock[] {
  if (start === undefined && end === undefined) {
    return [block];
  }

  const source = blockText(block);
  const first = start ?? 0;
  const last = end ?? source.length;
  if (!validOffset(source, first) || !validOffset(source, last) || first > last) {
    throw new DocumentSelectionError(`Invalid selection offset in document block ${block.id}`);
  }
  if (first === last) {
    return [];
  }

  const selected = source.slice(first, last);
  return block.kind === 'heading' ? [{ ...block, text: selected }] : [{ id: block.id, kind: 'text', markdown: selected }];
}

function rangeBlocks(blocks: readonly DocumentBlock[], range: DocumentRange): readonly DocumentBlock[] {
  const start = blockIndex(blocks, range.startBlockId);
  const end = blockIndex(blocks, range.endBlockId);
  if (end < start) {
    throw new DocumentSelectionError('Document selection end precedes its start');
  }

  const selected = blocks.slice(start, end + 1).flatMap((block, index) =>
    sliceBlock(block, index === 0 ? range.startOffset : undefined, index === end - start ? range.endOffset : undefined),
  );
  if (selected.length === 0) {
    throw new DocumentSelectionError('Document selection is empty');
  }

  return selected;
}

export function selectDocumentBlocks(content: DocumentContent, selection?: DocumentSelection): readonly DocumentBlock[] {
  const blocks = content.blocks;
  if (selection === undefined) {
    return blocks;
  }
  if ('sectionId' in selection) {
    return sectionBlocks(blocks, selection.sectionId);
  }
  if ('taskId' in selection) {
    return selectDocumentTaskBlocks(content, selection.taskId);
  }
  if ('range' in selection) {
    return rangeBlocks(blocks, selection.range);
  }

  const ids = new Set(selection.blockIds);
  if (ids.size === 0 || ids.size !== selection.blockIds.length) {
    throw new DocumentSelectionError('Invalid document block selection');
  }

  const selected = blocks.filter((block) => ids.has(block.id));
  if (selected.length !== ids.size) {
    throw new DocumentSelectionError('One or more selected document blocks were not found');
  }

  return selected;
}

export function selectDocumentTaskBlocks(content: DocumentContent, taskId: string): readonly DocumentBlock[] {
  const task = content.blocks.find((block) => block.id === taskId);
  if (task?.kind !== 'task') {
    throw new DocumentSelectionError(`Document task ${taskId} was not found`);
  }

  return selectDocumentBlocks(content, { blockIds: [...(task.relatedBlockIds ?? []), taskId] });
}

export function documentOutline(blocks: readonly DocumentBlock[]): readonly DocumentHeading[] {
  return blocks.filter((block) => block.kind === 'heading');
}

function markdownText(text: string): string {
  return text
    .replace(/[<>]/gu, (character) => character === '<' ? '&lt;' : '&gt;')
    .replace(/([\\`*_\[\]~|])/gu, '\\$1')
    .replace(/\r?\n|\r/gu, ' ');
}

function markdownTable(table: DocumentTable): string {
  const row = (cells: readonly string[]) => '| ' + cells.map(markdownText).join(' | ') + ' |';

  return [row(table.headers), row(table.headers.map(() => '---')), ...table.rows.map(row)].join('\n');
}

function markdownReference(reference: DocumentReference): string {
  const source = reference.source;
  const label = markdownText(reference.label);
  switch (source.kind) {
    case 'workbook':
      return `引用「${label}」 · 工作簿 \`${source.workbookId}\` · 工作表 \`${source.sheetId}\` · \`${source.address}\` · r${source.revision}`;
    case 'whiteboard':
      return `引用「${label}」 · 白板 \`${source.boardId}\` · 分区 \`${source.regionId}\` · r${source.revision}`;
    case 'html': {
      const locator = markdownText(source.selector);
      const steps = source.reproduction ? '\n\n' + source.reproduction : '';

      return `引用「${label}」 · HTML 原型 \`${source.pageId}\` · 元素 ${locator} · r${source.revision}${steps}`;
    }
  }
}

interface DocumentMarkdownOptions {
  readonly figurePath?: (figure: DocumentFigure) => string;
  readonly imagePath?: (image: DocumentImage) => string;
}

export function documentTaskBodyMarkdown(task: DocumentTask): string {
  const parts: string[] = [];
  if (task.dependsOn !== undefined) {
    parts.push('前置任务：' + (task.dependsOn.map(markdownText).join('、') || '无'));
  }
  if (task.acceptanceSummary !== undefined) {
    parts.push('验收摘要：' + markdownText(task.acceptanceSummary));
  }
  parts.push(task.markdown);

  return parts.join('\n\n');
}

function blockMarkdown(block: DocumentBlock, options: DocumentMarkdownOptions): string {
  switch (block.kind) {
    case 'heading':
      return '#'.repeat(block.level) + ' ' + markdownText(block.text);
    case 'text':
      return block.markdown.trimEnd();
    case 'table':
      return markdownTable(block);
    case 'figure': {
      const caption = markdownText(block.caption || '插图');

      return options.figurePath
        ? `![${caption}](${options.figurePath(block)})`
        : `${caption} · SVG \`${block.id}\``;
    }
    case 'image': {
      const caption = markdownText(block.caption || '插图');

      return options.imagePath
        ? `![${caption}](${options.imagePath(block)})`
        : `${caption} · 图片 \`${block.id}\``;
    }
    case 'reference':
      return markdownReference(block);
    case 'task':
      return `**${markdownText(block.id)} ${markdownText(block.title)}**\n\n${documentTaskBodyMarkdown(block)}`.trimEnd();
  }
}

export function documentMarkdown(blocks: readonly DocumentBlock[], options: DocumentMarkdownOptions = {}): string {
  return blocks.map((block) => blockMarkdown(block, options)).filter((markdown) => markdown.length > 0).join('\n\n');
}
