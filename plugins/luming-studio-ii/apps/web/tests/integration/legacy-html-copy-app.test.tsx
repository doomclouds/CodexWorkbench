import { act } from 'react';
import { expect, test } from 'vitest';
import { StudioApp, type StudioAppProps } from '../../src/app/index.js';
import type { CreateHtmlPageInput, HtmlPageSnapshot } from '../../src/data/html-pages/index.js';
import type { WhiteboardObject, WhiteboardPayload } from '../../src/data/whiteboard/index.js';
import { createControlFixture } from '../support/render-control.js';

const boardId = 'legacy-board';
const objectId = 'legacy-html';
const pageId = 'page-from-board';
const picture = '/studio-archive-assets/legacy-board/picture';
const source = '<article><img src="' + picture + '"><p>旧白板 HTML</p></article>';
const entry = {
  pageId,
  title: '原生 HTML 图解',
  updatedAtMillis: 1n,
  entryVersion: 0n,
  pinned: false,
  canManage: true,
};

function showModal(this: HTMLDialogElement) {
  this.open = true;
}

function closeModal(this: HTMLDialogElement) {
  this.open = false;
}

if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { value: showModal, configurable: true },
    close: { value: closeModal, configurable: true },
  });
}

function mockBox() {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'getBoundingClientRect');
  Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', {
    configurable: true,
    value: () => new DOMRect(0, 0, 900, 600),
  });

  return () => {
    if (original) {
      Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', original);
      return;
    }

    Reflect.deleteProperty(HTMLElement.prototype, 'getBoundingClientRect');
  };
}

function legacyBoardFixture(content: Uint8Array) {
  const sourceObject: WhiteboardObject = {
    id: objectId,
    kind: 'html',
    label: entry.title,
    geometryVersion: 0n,
    payloadVersion: 0n,
    locked: false,
    geometry: { x: 0, y: 0, width: 900, height: 600, rotation: 0 },
  };
  const body: WhiteboardPayload['body'] = {
    kind: 'embed',
    value: { html: source, title: entry.title, sourceRevision: 0n, state: {} },
  };
  let saved: HtmlPageSnapshot | undefined;
  const creates: CreateHtmlPageInput[] = [];
  const reads: [string, string][] = [];
  const visits: string[] = [];
  let commands = 0;

  async function unexpected(): Promise<never> {
    throw new Error('Unexpected in the legacy HTML copy fixture.');
  }

  const props: StudioAppProps = {
    catalog: {
      listBoards: async () => ({ boards: [] }),
      createBoard: unexpected,
      getReceipt: async () => undefined,
    },
    service: {
      async getScene() {
        return { boardId, title: '旧白板', revision: 0n, canEdit: true, objects: [sourceObject] };
      },
      async getPayloads(_id, ids) {
        return ids.includes(objectId)
          ? [{ kind: 'loaded', payload: { id: objectId, version: 0n, body } }]
          : [];
      },
      moveObjects: unexpected,
      getReceipt: async () => undefined,
    },
    editService: {
      editContent: unexpected,
      editGeometry: unexpected,
      attachImage: unexpected,
      getReceipt: async () => undefined,
    },
    htmlPages: {
      async create(input) {
        creates.push(input);
        if (creates.length === 1) {
          throw new Error('Lost the first page creation response');
        }

        saved = { entry, source: input.source, revision: 0n };
        return saved;
      },
      async get() {
        if (!saved) {
          throw new Error('The copy has not been saved.');
        }

        return saved;
      },
      save: unexpected,
      manage: unexpected,
      listRevisions: unexpected,
    },
    readLegacyHtmlAsset: async (owner, path) => {
      reads.push([owner, path]);
      return { mimeType: 'image/png', content };
    },
    navigation: {
      read: () => ({ kind: 'whiteboard', boardId }),
      write: (location) => {
        if (location.kind === 'html-page') {
          visits.push(location.pageId);
        }
      },
      subscribe: () => () => undefined,
    },
    preferences: {
      layout: 'grid',
      resolvedTheme: 'light',
      rememberLayout: () => undefined,
      rememberTheme: () => undefined,
    },
    createCommandId: () => 'copy-command-' + ++commands,
  };

  return { props, reads, creates, visits };
}

async function click(host: ParentNode, label: string) {
  const button = [...host.querySelectorAll('button')].find(
    (item) => item.getAttribute('aria-label') === label || item.textContent?.trim() === label,
  );

  if (!button || button.disabled) {
    throw new Error('Action unavailable: ' + label);
  }

  await act(async () => button.click());
}

async function openLegacySource(host: ParentNode) {
  const canvas = host.querySelector('[data-canvas-root]');
  if (!canvas) {
    throw new Error('The board did not mount.');
  }

  await act(async () => {
    for (const type of ['pointerdown', 'pointermove', 'pointerup']) {
      canvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerType: 'mouse',
          pointerId: 1,
          isPrimary: true,
          button: type === 'pointermove' ? -1 : 0,
          buttons: type === 'pointerup' ? 0 : 1,
          clientX: 450,
          clientY: 300,
        }),
      );
    }
  });
  await click(host, '查看原始 HTML');
  expect(host.querySelector('dialog[open] pre')?.textContent).toBe(source);
}

test('creates a standalone page with the authorized board asset and retries the original prepared command', async () => {
  const originalBox = mockBox();
  const fixture = createControlFixture();
  const { props, reads, creates, visits } = legacyBoardFixture(Uint8Array.of(1, 2, 3));

  try {
    await act(async () => fixture.render(<StudioApp {...props} />));
    await openLegacySource(fixture.host);
    await click(fixture.host, '另存为 HTML 页面');
    expect(fixture.host.querySelector('dialog[open]')).not.toBeNull();
    expect(fixture.host.querySelector('dialog[open] pre')?.textContent).toBe(source);
    expect(visits).toEqual([]);

    await click(fixture.host, '另存为 HTML 页面');
    const expected = source.replace(picture, 'data:image/png;base64,AQID');
    expect(reads).toEqual([[boardId, picture]]);
    expect(creates).toHaveLength(2);
    expect(creates[0]?.source).toBe(expected);
    expect(creates[1]).toEqual(creates[0]);
    expect(visits).toEqual([pageId]);
    expect(
      fixture.host.querySelector('iframe[title="HTML 页面预览"]')?.getAttribute('srcdoc'),
    ).toContain('data:image/png;base64,AQID');
  } finally {
    fixture.dispose();
    originalBox();
  }
});

test('leaves the board dialog open without creating a page when embedded assets exceed the source limit', async () => {
  const originalBox = mockBox();
  const fixture = createControlFixture();
  const { props, reads, creates, visits } = legacyBoardFixture(new Uint8Array(700 * 1024));

  try {
    await act(async () => fixture.render(<StudioApp {...props} />));
    await openLegacySource(fixture.host);
    await click(fixture.host, '另存为 HTML 页面');
    expect(reads).toEqual([[boardId, picture]]);
    expect(creates).toEqual([]);
    expect(visits).toEqual([]);
    expect(fixture.host.querySelector('dialog[open] [role="alert"]')?.textContent).toContain(
      '超过 900 KiB',
    );
    expect(fixture.host.querySelector('dialog[open] pre')?.textContent).toBe(source);
  } finally {
    fixture.dispose();
    originalBox();
  }
});
