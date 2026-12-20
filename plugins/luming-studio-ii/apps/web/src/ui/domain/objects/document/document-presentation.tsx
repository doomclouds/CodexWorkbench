import { createContext, useContext } from 'react';
import type { ComponentProps, CSSProperties, ReactNode, RefCallback } from 'react';
import type { DocumentObjectProps } from './contracts.js';

type CanvasDocumentMetrics = NonNullable<DocumentObjectProps['canvas']>;
type DocumentLayout = 'outline' | 'thumbnail' | 'compact' | 'detail';
type DocumentZoomStyle = CSSProperties & { '--document-reading-shadow'?: string };

const CanvasZoom = createContext<number | undefined>(undefined);
const CanvasShadow = createContext<string | undefined>(undefined);
export const CanvasDocumentLayout = createContext<DocumentLayout | undefined>(undefined);
export const DocumentCanvasReadingPaper = createContext<RefCallback<HTMLDivElement> | undefined>(
  undefined,
);
export const DocumentCanvasPeerNotice = createContext<ReactNode>(undefined);

export function documentLayout(canvas: CanvasDocumentMetrics): DocumentLayout {
  const width = canvas.width * canvas.zoom;
  const height = canvas.height * canvas.zoom;
  if (width < 64 || height < 28) {
    return 'outline';
  }
  if (width < 220 || height < 90) {
    return 'thumbnail';
  }
  if (width < 320 || height < 140) {
    return 'compact';
  }

  return 'detail';
}

export function documentHeadingStyle(zoom: number): CSSProperties {
  return {
    '--document-ui-scale': Math.min(1 / zoom, 1.5),
    '--document-canvas-scale': zoom,
  } as CSSProperties;
}

export function documentReadingShadow(zoom?: number) {
  const opacity =
    zoom === undefined ? 0 : Math.round(Math.min(40, (zoom - 0.45) * 400, (0.875 - zoom) * 145));

  return opacity > 0
    ? `0 0 0 color-mix(in srgb, currentColor ${opacity}%, transparent)`
    : undefined;
}

export function DocumentCanvasAppearance({
  canvas,
  children,
}: {
  readonly canvas: CanvasDocumentMetrics;
  readonly children: ReactNode;
}) {
  return (
    <CanvasDocumentLayout.Provider value={documentLayout(canvas)}>
      <CanvasZoom.Provider value={canvas.zoom}>
        <CanvasShadow.Provider value={documentReadingShadow(canvas.zoom)}>
          {children}
        </CanvasShadow.Provider>
      </CanvasZoom.Provider>
    </CanvasDocumentLayout.Provider>
  );
}

type ZoomElementProps = ComponentProps<'div'> & { readonly inlineCanvas: boolean };

export function DocumentViewportSurface({ inlineCanvas, style, ...props }: ZoomElementProps) {
  const shadow = useContext(CanvasShadow);
  const surface: DocumentZoomStyle | undefined =
    inlineCanvas && shadow ? { ...style, '--document-reading-shadow': shadow } : style;

  return <div {...props} style={surface} />;
}

export function DocumentViewportHeading({ inlineCanvas, style, ...props }: ZoomElementProps) {
  const zoom = useContext(CanvasZoom);
  const heading = inlineCanvas && zoom !== undefined ? documentHeadingStyle(zoom) : style;

  return <div {...props} style={heading} />;
}
