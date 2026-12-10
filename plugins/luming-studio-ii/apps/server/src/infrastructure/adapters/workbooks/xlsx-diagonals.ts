import type { Border } from './xlsx-borders.js';

const worksheetCell = /<c r="([A-Z]+[0-9]+)" s="([0-9]+)"/gu;
const borderElement = /<border(?:\s[^>]*)?>[\s\S]*?<\/border>/gu;
const styleElement = /<xf\b[^>]*(?:\/>|>[\s\S]*?<\/xf>)/gu;

type ReadPart = (name: string) => string | ArrayBuffer | Blob | undefined;
type SheetDiagonals = ReadonlyMap<string, Border>;

interface StyleCopy {
  readonly styleId: number;
  readonly border: Border;
}

interface StylePlan {
  readonly copies: readonly StyleCopy[];
  readonly firstStyle: number;
  readonly sheets: Record<string, string>;
}

function worksheetXml(read: ReadPart, index: number) {
  const name = 'xl/worksheets/sheet' + String(index + 1) + '.xml';
  const xml = read(name);
  if (typeof xml !== 'string') {
    throw new Error('Missing worksheet part for diagonal border export.');
  }

  return { name, xml };
}

function nextStyleId(worksheets: readonly { readonly xml: string }[]) {
  let highest = 0;
  for (const { xml } of worksheets) {
    for (const cell of xml.matchAll(worksheetCell)) {
      highest = Math.max(highest, Number(cell[2]));
    }
  }

  return highest + 1;
}

function planStyles(diagonals: readonly SheetDiagonals[], read: ReadPart): StylePlan {
  const worksheets = diagonals.map((_, index) => worksheetXml(read, index));
  const firstStyle = nextStyleId(worksheets);
  const copies: StyleCopy[] = [];
  const styleIds = new Map<string, number>();
  const sheets: Record<string, string> = {};

  for (const [index, { name, xml }] of worksheets.entries()) {
    const diagonal = diagonals[index]!;
    if (!diagonal.size) {
      continue;
    }

    sheets[name] = xml.replace(worksheetCell, (cell, address: string, style: string) => {
      const border = diagonal.get(address);
      if (!border) {
        return cell;
      }

      const key = JSON.stringify([style, border.style, border.color]);
      let styleId = styleIds.get(key);
      if (styleId === undefined) {
        styleId = firstStyle + copies.length;
        styleIds.set(key, styleId);
        copies.push({ styleId: Number(style), border });
      }

      return '<c r="' + address + '" s="' + String(styleId) + '"';
    });
  }

  return { copies, firstStyle, sheets };
}

function elements(parentXml: string, pattern: RegExp) {
  return [...parentXml.matchAll(pattern)].map(([xml]) => xml);
}

function diagonalBorder(existing: string, { style, color }: Border) {
  const diagonal =
    '<diagonal style="' +
    style +
    '"><color rgb="FF' +
    color.slice(1).toUpperCase() +
    '"/></diagonal>';

  return existing
    .replace(/^<border\b/u, '<border diagonalDown="1"')
    .replace('<diagonal/>', diagonal);
}

function copyStyle(style: string, borderId: number) {
  return style
    .replace(/\s(?:borderId|applyBorder)="[0-9]+"/gu, '')
    .replace(/^<xf\b/u, '<xf borderId="' + String(borderId) + '" applyBorder="1"');
}

function combineStyles(xml: string, { firstStyle, copies }: StylePlan) {
  if (!copies.length) {
    return xml;
  }

  const borders = elements(xml, borderElement);
  const sourceXfs = /<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/u.exec(xml)?.[1] ?? '';
  const xfs = elements(sourceXfs, styleElement);
  if (xfs.length !== firstStyle) {
    throw new Error('Worksheet and stylesheet disagree on the number of original cell styles.');
  }

  const newBorders = new Map<string, number>();
  const additionalXfs = copies.map(({ styleId, border }) => {
    const original = xfs[styleId]!;
    const borderIndex = Number(/\bborderId="([0-9]+)"/u.exec(original)?.[1] ?? 0);
    const updated = diagonalBorder(borders[borderIndex]!, border);
    let borderId = newBorders.get(updated);
    if (borderId === undefined) {
      borderId = borders.length + newBorders.size;
      newBorders.set(updated, borderId);
    }

    return copyStyle(original, borderId);
  });

  return xml
    .replace(
      /<borders count="([0-9]+)">([\s\S]*?)<\/borders>/u,
      (_, count: string, contents: string) =>
        '<borders count="' +
        String(Number(count) + newBorders.size) +
        '">' +
        contents +
        [...newBorders.keys()].join('') +
        '</borders>',
    )
    .replace(
      /<cellXfs count="([0-9]+)">([\s\S]*?)<\/cellXfs>/u,
      (_, count: string, contents: string) =>
        '<cellXfs count="' +
        String(Number(count) + additionalXfs.length) +
        '">' +
        contents +
        additionalXfs.join('') +
        '</cellXfs>',
    );
}

export function nativeDiagonals(diagonals: readonly SheetDiagonals[]) {
  let plan: StylePlan | undefined;
  return {
    worksheets(read: ReadPart) {
      if (!diagonals.some((sheet) => sheet.size > 0)) {
        return {};
      }

      plan = planStyles(diagonals, read);
      return plan.sheets;
    },
    styles(xml: string) {
      return plan ? combineStyles(xml, plan) : xml;
    },
  };
}
