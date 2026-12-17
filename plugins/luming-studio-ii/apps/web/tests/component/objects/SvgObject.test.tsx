import { act } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { svgExtension, SvgPreviewDisplay } from '../../../src/ui/domain/objects/svg/index.js';
import { createControlFixture } from '../../support/render-control.js';

const geometry = { x: 0, y: 0, width: 200, height: 100, rotation: 0 };
const source = (name: string) => '<svg><title>' + name + '</title></svg>';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function createSvgFixture() {
  const fixture = createControlFixture();
  const decoders: { image: HTMLImageElement; finish: () => void }[] = [];
  function createDecoder() {
    const image = document.createElement('img');
    image.decode = () =>
      new Promise<void>((finish) => {
        decoders.push({ image, finish });
      });

    return image;
  }

  vi.stubGlobal('Image', createDecoder);
  const encode = vi.spyOn(globalThis, 'encodeURIComponent');
  function render(sources: string[], zooming = false) {
    const previews = sources.map((_, index) => ({
      id: String(index),
      url: 'blob:preview-' + String(index),
      edge: 256 as const,
    }));
    fixture.render(
      <SvgPreviewDisplay.Provider
        value={{
          images: new Map(previews.map((preview) => [preview.id, [preview]])),
          unavailable: new Map(),
          presenting: false,
          zoom: 1,
          zooming,
          onError: vi.fn(),
        }}
      >
        {previews.map(({ id }, index) => (
          <svgExtension.View
            key={id}
            id={id}
            object={{ kind: 'svg', label: id, geometry }}
            geometry={geometry}
            payload={{ version: 1, value: { source: sources[index] } }}
            zoom={1}
            selected={false}
            interactive={false}
            readOnly
            request={vi.fn()}
          />
        ))}
      </SvgPreviewDisplay.Provider>,
    );
  }

  return { ...fixture, render, decoders, encode };
}

test('encodes SVGs only when a decoder opens and cancels the queue when zoom resumes', async () => {
  const { render, host, decoders, encode, dispose } = createSvgFixture();
  const sources = ['one', 'two', 'three', 'four', 'five'].map(source);
  try {
    render(sources);
    expect(encode).not.toHaveBeenCalledWith(sources[2]);
    expect(decoders).toHaveLength(2);
    await act(async () => decoders[1]!.finish());
    expect(encode).toHaveBeenCalledWith(sources[2]);
    expect(decoders).toHaveLength(3);

    render(sources, true);
    await act(async () => decoders.forEach(({ finish }) => finish()));
    expect(encode).not.toHaveBeenCalledWith(sources[3]);
    expect(decoders).toHaveLength(3);
    expect(host.querySelectorAll('[data-svg-display="source"]')).toHaveLength(1);
    expect(host.querySelectorAll('[data-svg-display="cached"]')).toHaveLength(4);
  } finally {
    dispose();
  }
});

test('keeps the preview until the latest SVG decodes and ignores a superseded load', async () => {
  const { render, host, decoders, dispose } = createSvgFixture();
  try {
    render([source('first')]);
    render([source('second')]);
    const image = host.querySelector('img')!;
    expect(decoders[0]!.image.getAttribute('src')).toBe('');
    expect(image.getAttribute('src')).toBe('blob:preview-0');
    await act(async () => decoders[1]!.finish());
    expect(image.src).toBe(decoders[1]!.image.src);
    await act(async () => decoders[0]!.finish());
    expect(image.src).toBe(decoders[1]!.image.src);
  } finally {
    dispose();
  }
});

test('keeps previews on image or encoding failure and continues the SVG queue', async () => {
  const { render, host, decoders, dispose } = createSvgFixture();
  try {
    render([source('bad image'), source('slow'), '\ud800', source('last')]);
    await act(async () => {
      decoders[0]!.image.dispatchEvent(new Event('error'));
    });
    expect(decoders).toHaveLength(3);
    await act(async () => decoders[2]!.finish());
    const images = host.querySelectorAll('img');
    expect(images[0]!.getAttribute('src')).toBe('blob:preview-0');
    expect(images[2]!.getAttribute('src')).toBe('blob:preview-2');
    expect(images[3]!.src).toContain(encodeURIComponent(source('last')));
  } finally {
    dispose();
  }
});
