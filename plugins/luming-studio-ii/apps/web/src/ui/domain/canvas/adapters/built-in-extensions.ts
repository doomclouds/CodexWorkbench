import type { ComponentType } from 'react';
import type {
  CanvasObjectCapabilities,
  CanvasObjectExtension,
  CanvasObjectKind,
  CanvasObjectRegistry,
} from '../contracts.js';
import {
  CanvasConnectorFrame,
  CanvasInkFrame,
  CanvasSectionFrame,
  CanvasShapeFrame,
} from './built-in-frames.js';
import type { CanvasPrimitiveFrameProps } from './built-in-frames.js';

interface CanvasBuiltInExtension extends CanvasObjectExtension {
  readonly Frame?: ComponentType<CanvasPrimitiveFrameProps>;
  readonly usesZoom?: boolean;
}

const passiveBox: CanvasObjectCapabilities = Object.freeze({
  move: true,
  resize: true,
  rotate: true,
  connect: true,
  content: 'passive',
});
const detachedBox: CanvasObjectCapabilities = Object.freeze({ ...passiveBox, connect: false });
const nativeBox: CanvasObjectCapabilities = Object.freeze({ ...passiveBox, content: 'native' });
const connectorCapabilities: CanvasObjectCapabilities = Object.freeze({
  ...detachedBox,
  resize: false,
});

const nativeKinds = ['native', 'document', 'todo', 'table', 'image', 'video', 'link'] as const;
const builtInDefinitions: readonly CanvasBuiltInExtension[] = [
  { kind: 'shape', capabilities: passiveBox, Frame: CanvasShapeFrame, portClick: 'connect' },
  {
    kind: 'section',
    capabilities: detachedBox,
    Frame: CanvasSectionFrame,
    blocksPlacement: false,
    usesZoom: true,
  },
  {
    kind: 'ink',
    capabilities: detachedBox,
    Frame: CanvasInkFrame,
    usesZoom: true,
    blocksPlacement: false,
  },
  {
    kind: 'connector',
    capabilities: connectorCapabilities,
    Frame: CanvasConnectorFrame,
    usesZoom: true,
    blocksPlacement: false,
  },
  { kind: 'text', capabilities: passiveBox },
  { kind: 'note', capabilities: passiveBox, portClick: 'place' },
  { kind: 'sticker', capabilities: passiveBox, blocksPlacement: false },
  ...nativeKinds.map((kind) => ({ kind, capabilities: nativeBox })),
];

const defaultsByKind = new Map(
  builtInDefinitions.map((definition) => [definition.kind, Object.freeze(definition)]),
);

export function builtInFrame(kind: CanvasObjectKind) {
  return defaultsByKind.get(kind);
}

export function createCanvasObjectRegistry(
  extensions: readonly CanvasObjectExtension[] | undefined,
): CanvasObjectRegistry {
  const customized = new Map<CanvasObjectKind, CanvasObjectExtension>();
  for (const extension of extensions ?? []) {
    const { kind, placement, capabilities } = extension;
    if (customized.has(kind)) {
      throw new Error('Canvas object extension is registered twice: ' + kind);
    }
    if (placement && placement.kind !== kind) {
      throw new Error(
        'Canvas object placement kind differs from the registered extension: ' + kind,
      );
    }

    customized.set(
      kind,
      Object.freeze({ ...extension, capabilities: Object.freeze({ ...capabilities }) }),
    );
  }

  return { get: (kind) => customized.get(kind) ?? builtInFrame(kind) };
}
