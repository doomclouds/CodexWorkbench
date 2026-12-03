import { createContext } from 'react';

export const largestSvgPreview = 1024;
export const svgSourceWarmupEdge = largestSvgPreview * 0.88;

export function svgPreviewEdge(pixels: number): 256 | 640 | 1024 {
  if (pixels <= 256) {
    return 256;
  }

  return pixels <= 640 ? 640 : largestSvgPreview;
}

export function svgDisplayPixels(width: number, height: number, zoom: number) {
  return Math.max(width, height) * zoom * (globalThis.devicePixelRatio || 1);
}

export interface SvgPreviewImage {
  readonly url: string;
  readonly edge: number;
}

interface SvgPreviewDisplayState {
  readonly images: ReadonlyMap<string, readonly SvgPreviewImage[]>;
  readonly unavailable: ReadonlyMap<string, ReadonlySet<number>>;
  readonly selectedId?: string;
  readonly zoom: number;
  readonly onError: (id: string, url: string) => void;
}

export const SvgPreviewDisplay = createContext<SvgPreviewDisplayState | undefined>(undefined);
