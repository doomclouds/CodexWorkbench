import type { TableObjectPaint } from './contracts.js';

type RGB = readonly [red: number, green: number, blue: number];
type RGBA = readonly [red: number, green: number, blue: number, alpha: number];

interface ThemeColor {
  readonly light: string;
  readonly dark: string;
  readonly css: string;
}

const paper = { light: '#ffffff', dark: '#2d2d2b', css: 'var(--board-float, Canvas)' };
const ink = { light: '#191812', dark: '#f1f1ef', css: 'var(--board-chrome-text, CanvasText)' };

function themeColor(token: string, light: string, dark: string): ThemeColor {
  return {
    light,
    dark,
    css: `var(--studio-ui-${token}, light-dark(${light}, ${dark}))`,
  };
}

const secondary = themeColor('canvas-paper-secondary', '#f4f4f1', '#232321');
const semanticColors = new Map<string, ThemeColor>([
  ['paper', paper],
  ['paper-2', secondary],
  ['ink', ink],
  ['muted', themeColor('canvas-muted', '#64635d', '#b8b8b6')],
  ['accent', themeColor('accent', '#3859ff', '#97a8fe')],
  ['link', themeColor('canvas-link', '#2546cf', '#a7b6ff')],
  ['soft', themeColor('canvas-soft', '#64635d', '#b8b8b6')],
  ['rule', themeColor('canvas-rule', '#c2c4cb', '#666970')],
]);

const namedColors = new Map([
  ['ink-strong', '#111111'],
  ['white', '#ffffff'],
  ['black', '#000000'],
  ['transparent', '#00000000'],
  ['none', '#00000000'],
  ['yellow', '#f6e39c'],
  ['peach', '#f4c3a4'],
  ['pink', '#edbdd5'],
  ['green', '#bcd6be'],
  ['blue', '#b8d2ed'],
  ['purple', '#d0c0e5'],
  ['terracotta', '#b64e2a'],
]);

const minimumContrast = 4.5;

function readHex(input: string): RGBA | undefined {
  const hex = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/iu.exec(input)?.[1];
  if (!hex) {
    return undefined;
  }

  const expanded = hex.length <= 4 ? hex.replace(/./gu, '$&$&') : hex;
  const channel = (offset: number) => Number.parseInt(expanded.slice(offset, offset + 2), 16);

  return [channel(0), channel(2), channel(4), expanded.length === 8 ? channel(6) / 255 : 1];
}

function readColor(input: string): RGBA | undefined {
  const hex = readHex(input);
  if (hex) {
    return hex;
  }

  const match =
    /^rgba?\(\s*([\d.]+)\s*[, ]\s*([\d.]+)\s*[, ]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/iu.exec(
      input,
    );

  if (!match) {
    return undefined;
  }

  const channel = (text: string | undefined, max: number) => Math.min(max, Number(text));
  const rgba: RGBA = [
    channel(match[1], 255),
    channel(match[2], 255),
    channel(match[3], 255),
    channel(match[4] ?? '1', 1),
  ];

  return rgba.every(Number.isFinite) ? rgba : undefined;
}

function composite([red, green, blue, alpha]: RGBA, backdrop: RGBA): RGB {
  const blend = (channel: number, base: number) => channel * alpha + base * (1 - alpha);

  return [blend(red, backdrop[0]), blend(green, backdrop[1]), blend(blue, backdrop[2])];
}

function luminance([red, green, blue]: RGB | RGBA) {
  const linear = (channel: number) => {
    const level = channel / 255;

    return level <= 0.04045 ? level / 12.92 : ((level + 0.055) / 1.055) ** 2.4;
  };

  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

function contrast(inkLevel: number, surfaceLevel: number) {
  return (Math.max(inkLevel, surfaceLevel) + 0.05) / (Math.min(inkLevel, surfaceLevel) + 0.05);
}

const lightInk = luminance(readHex(ink.light)!);
const darkInk = luminance(readHex(ink.dark)!);

function paintedInk(fill: string, currentInk: string, base: string) {
  const surface = readColor(fill);
  const backdrop = readColor(base);
  const foreground = readColor(currentInk);
  if (!surface || !backdrop || !foreground) {
    return currentInk;
  }

  const light = luminance(composite(surface, backdrop));
  const foregroundLight = luminance(foreground);
  if (contrast(foregroundLight, light) >= minimumContrast) {
    return currentInk;
  }

  const lightContrast = contrast(lightInk, light);
  const darkContrast = contrast(darkInk, light);
  if (Math.max(lightContrast, darkContrast) < minimumContrast) {
    return contrast(0, light) >= contrast(1, light) ? '#000000' : '#ffffff';
  }

  return lightContrast >= darkContrast ? ink.light : ink.dark;
}

function fixedPaint(value: string): ThemeColor {
  return { css: value, light: value, dark: value };
}

function headerSurface(fill: string | undefined) {
  const requested = fill?.trim() ?? '';
  const key = requested.toLowerCase();
  const semantic = semanticColors.get(key);
  if (semantic) {
    return semantic;
  }

  const literal = namedColors.get(key) ?? requested;

  return readColor(literal) ? fixedPaint(literal) : secondary;
}

export const tableBodyPaint: TableObjectPaint = { background: paper.css, color: ink.css };

export function tableHeaderPaint(fill: string | undefined): TableObjectPaint {
  const surface = headerSurface(fill);
  const light = paintedInk(surface.light, ink.light, paper.light);
  const dark = paintedInk(surface.dark, ink.dark, paper.dark);
  const keepsInk = light === ink.light && dark === ink.dark;
  if (keepsInk) {
    return { background: surface.css, color: ink.css };
  }

  const color = light === dark ? light : 'light-dark(' + light + ', ' + dark + ')';

  return { background: surface.css, color };
}
