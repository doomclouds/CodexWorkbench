import { createContext } from 'react';

export const svgSourceDisplayEdge = 160;
export const svgSourceWarmupEdge = svgSourceDisplayEdge * 0.88;

export function svgPreviewEdge(displayEdge: number): 256 | 640 | 1024 {
  const pixels = displayEdge * (globalThis.devicePixelRatio || 1);
  if (pixels <= 256) {
    return 256;
  }

  return pixels <= 640 ? 640 : 1024;
}

export function svgDisplayEdge(width: number, height: number, zoom: number) {
  return Math.max(width, height) * zoom;
}

export interface SvgPreviewImage {
  readonly url: string;
  readonly edge: ReturnType<typeof svgPreviewEdge>;
  readonly replaceWithSource?: boolean;
}

export function selectSvgPreview(images: readonly SvgPreviewImage[] | undefined, edge: number) {
  return images?.find((image) => image.edge >= edge) ?? images?.at(-1);
}

interface SvgPreviewDisplayState {
  readonly images: ReadonlyMap<string, readonly SvgPreviewImage[]>;
  readonly unavailable: ReadonlyMap<string, ReadonlySet<number>>;
  readonly selectedId?: string;
  readonly presenting: boolean;
  readonly zoom: number;
  readonly zooming: boolean;
  readonly onError: (id: string, url: string) => void;
}

export const SvgPreviewDisplay = createContext<SvgPreviewDisplayState | undefined>(undefined);
