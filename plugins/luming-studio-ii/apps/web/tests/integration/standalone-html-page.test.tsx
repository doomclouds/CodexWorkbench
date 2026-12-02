import { act } from 'react';
import { expect, test } from 'vitest';
import { StudioApp, type StudioAppProps } from '../../src/app/index.js';
import type { HtmlPageService, HtmlPageSnapshot } from '../../src/data/html-pages/index.js';
import { createControlFixture } from '../support/render-control.js';

const pageId = 'prototype-page';
const newSource = '<!doctype html><button>Agent 更新的按钮</button>';
const first: HtmlPageSnapshot = {
  entry: {
    pageId,
    title: '前端交互原型',
    updatedAtMillis: 1n,
    entryVersion: 0n,
    pinned: false,
    canManage: true,
  },
  revision: 0n,
  source: '<!doctype html><button>原稿按钮</button>',
};

type ReadLocation = StudioAppProps['navigation']['read'];

function pageFixture() {
  let snapshot = first;
  let readCount = 0;
  let onCatalogChange: ((cursor: string) => void) | undefined;
  let watchSignal: AbortSignal | undefined;
  const notify = () => onCatalogChange?.('new-cursor');
  const htmlPages: HtmlPageService = {
    async create() {
      throw new Error('Unexpected page creation');
    },
    async get() {
      readCount += 1;
      return snapshot;
    },
    async save({ expectedRevision, source }) {
      expect(expectedRevision).toBe(snapshot.revision);
      snapshot = { ...snapshot, revision: snapshot.revision + 1n, source };
      notify();
      return snapshot;
    },
    async manage() {
      throw new Error('Unexpected page metadata mutation');
    },
    async listRevisions() {
      return {
        revisions: [
          { revision: snapshot.revision, updatedAtMillis: snapshot.entry.updatedAtMillis },
        ],
      };
    },
  };
  const navigation: ReturnType<ReadLocation>[] = [];
  const props: StudioAppProps = {
    catalog: {
      listBoards: async () => ({ boards: [] }),
      createBoard: async () => {
        throw new Error('Unexpected board creation');
      },
      getReceipt: async () => undefined,
      watchChanges(cursor, listener, signal) {
        expect(cursor).toBe('');
        onCatalogChange = listener;
        watchSignal = signal;
      },
    },
    htmlPages,
    service: {
      getScene: async () => {
        throw new Error('Unexpected board read');
      },
      getPayloads: async () => [],
      moveObjects: async () => {
        throw new Error('Unexpected board mutation');
      },
      getReceipt: async () => undefined,
    },
    navigation: {
      read: () => ({ kind: 'html-page', pageId }),
      write: (location) => {
        navigation.push(location);
      },
      subscribe: () => () => undefined,
    },
    preferences: {
      layout: 'grid',
      resolvedTheme: 'dark',
      rememberLayout: () => undefined,
      rememberTheme: () => undefined,
    },
    createCommandId: () => 'page-command',
  };

  return {
    htmlPages,
    navigation,
    notify,
    props,
    reads: () => readCount,
    watching: () => watchSignal,
  };
}

test('displays the saved HTML page and follows Agent revisions without reloading for unrelated catalog changes', async () => {
  const { htmlPages, navigation, notify, props, reads, watching } = pageFixture();
  const fixture = createControlFixture();
  const { host } = fixture;

  try {
    await act(async () => fixture.render(<StudioApp {...props} />));
    expect(host.querySelector('h1')?.textContent).toBe(first.entry.title);
    const frame = host.querySelector('iframe[title="HTML 页面预览"]');
    expect(frame?.getAttribute('sandbox')).toBe('allow-scripts');
    const initialPreview = frame?.getAttribute('srcdoc');
    expect(initialPreview).toContain('frame-src about:');
    expect(initialPreview).toContain('HTML 页面内容');
    expect(initialPreview).toContain('原稿按钮');

    const back = host.querySelector<HTMLButtonElement>('button[aria-label="返回工作台"]');
    expect([...host.querySelectorAll('button')]).toEqual([back]);
    expect(host.querySelector('textarea')).toBeNull();

    await act(async () => notify());
    expect(reads()).toBe(1);
    expect(frame?.getAttribute('srcdoc')).toBe(initialPreview);

    await act(async () => {
      await htmlPages.save({
        pageId,
        commandId: 'agent-save',
        expectedRevision: 0n,
        source: newSource,
      });
    });
    expect(frame?.getAttribute('srcdoc')).toContain('Agent 更新的按钮');
    expect(reads()).toBe(2);

    await act(async () => back?.click());
    expect(navigation).toEqual([{ kind: 'workbench' }]);
    expect(watching()?.aborted).toBe(true);
  } finally {
    fixture.dispose();
  }
});
