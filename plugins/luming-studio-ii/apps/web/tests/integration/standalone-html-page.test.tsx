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
  let readFailure: number | undefined;
  let onCatalogChange: ((cursor: string) => void) | undefined;
  let watchSignal: AbortSignal | undefined;
  const notify = () => onCatalogChange?.('new-cursor');
  function checkAvailable() {
    if (readFailure !== undefined) {
      throw Object.assign(new Error('HTML page request failed'), { status: readFailure });
    }
  }
  const htmlPages: HtmlPageService = {
    async create() {
      throw new Error('Unexpected page creation');
    },
    async get({ revision }) {
      readCount += 1;
      checkAvailable();
      return revision === 0n ? first : snapshot;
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
    async listRevisions({ pageSize }) {
      checkAvailable();
      return {
        revisions: [
          { revision: snapshot.revision, updatedAtMillis: snapshot.entry.updatedAtMillis },
          ...(pageSize > 1 && snapshot.revision > 0n
            ? [{ revision: 0n, updatedAtMillis: 1n }]
            : []),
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
    failReads: (status?: number) => {
      readFailure = status;
    },
    watching: () => watchSignal,
  };
}

test('keeps the live preview until the user switches revisions and runs read-only history', async () => {
  const { htmlPages, navigation, notify, props, reads, watching } = pageFixture();
  const fixture = createControlFixture();
  const { host } = fixture;

  try {
    await act(async () => fixture.render(<StudioApp {...props} />));
    expect(host.querySelector('h1')?.textContent).toBe(first.entry.title);
    const title = host.querySelector<HTMLInputElement>('input[aria-label="HTML 页面名称"]')!;
    expect(title.value).toBe(first.entry.title);
    expect(title.readOnly).toBe(false);
    expect(host.querySelector('button[aria-label="页面信息"]')).toBeNull();
    expect(host.querySelector('[role="status"]')?.textContent).toBe('已保存');
    const frame = host.querySelector('iframe[title="HTML 页面预览"]');
    expect(frame?.getAttribute('sandbox')).toBe('allow-scripts');
    expect(frame?.parentElement?.style.transform).toBe('');
    const initialPreview = frame?.getAttribute('srcdoc');
    expect(initialPreview).toContain('frame-src about:');
    expect(initialPreview).toContain('HTML 页面内容');
    expect(initialPreview).toContain('原稿按钮');

    expect(host.querySelector('button[aria-label="演示"]')).toBeNull();
    expect(host.querySelector('button[aria-label="更多操作"]')).toBeNull();
    const back = host.querySelector<HTMLButtonElement>('button[aria-label="返回工作台"]');
    expect(back).toBeTruthy();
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
    expect(frame?.getAttribute('srcdoc')).toBe(initialPreview);
    const update = [...host.querySelectorAll('button')].find(
      (button) => button.textContent === '查看新版',
    );
    expect(update).toBeTruthy();
    await act(async () => update?.click());
    expect(host.querySelector('iframe')?.getAttribute('srcdoc')).toContain('Agent 更新的按钮');
    expect(reads()).toBe(2);
    const buttons = () => Array.from(host.ownerDocument.querySelectorAll('button'));
    await act(async () =>
      buttons()
        .find((b) => b.getAttribute('aria-label') === '版本历史')
        ?.click(),
    );
    await act(async () =>
      buttons()
        .find((b) => b.getAttribute('aria-label') === '展开版本 0')
        ?.click(),
    );
    await act(async () =>
      buttons()
        .find((b) => b.textContent === '预览版本')
        ?.click(),
    );
    expect(host.querySelector('iframe')?.getAttribute('srcdoc')).toBe(initialPreview);
    expect(host.textContent).toContain('历史版 · 只读');
    expect(
      host.querySelector<HTMLInputElement>('input[aria-label="HTML 页面名称"]')?.readOnly,
    ).toBe(true);
    await act(async () =>
      buttons()
        .find((b) => b.textContent === '返回最新版')
        ?.click(),
    );
    expect(host.querySelector('iframe')?.getAttribute('srcdoc')).toContain('Agent 更新的按钮');

    expect(
      host.querySelector<HTMLInputElement>('input[aria-label="HTML 页面名称"]')?.readOnly,
    ).toBe(false);
    await act(async () => back?.click());
    expect(navigation).toEqual([{ kind: 'workbench' }]);
    expect(watching()?.aborted).toBe(true);
  } finally {
    fixture.dispose();
  }
});

test('keeps the same preview when choosing width and zoom and focuses the selected width', async () => {
  const { props } = pageFixture();
  const fixture = createControlFixture();
  const { host } = fixture;
  try {
    await act(async () => fixture.render(<StudioApp {...props} />));
    const frame = host.querySelector('iframe');
    const trigger = host.querySelector<HTMLButtonElement>('button[aria-label="预览尺寸"]');
    expect(frame).toBeTruthy();
    expect(trigger).toBeTruthy();
    const choose = async (label: string) => {
      const menu = host.ownerDocument.querySelector('[role="dialog"][aria-label="预览尺寸"]');
      expect(menu).toBeTruthy();
      const action = [...menu!.querySelectorAll('button')].find(
        (button) => button.textContent === label,
      );
      expect(action).toBeTruthy();
      await act(async () => action?.click());
      expect(menu?.isConnected).toBe(false);
      expect(host.ownerDocument.activeElement).toBe(trigger);
      expect(host.querySelector('iframe')).toBe(frame);
    };
    await act(async () => trigger?.click());
    expect(host.ownerDocument.activeElement?.textContent).toBe('自适应');
    await choose('手机 · 390 px');
    await act(async () => trigger?.click());
    expect(host.ownerDocument.activeElement?.textContent).toBe('手机 · 390 px');
    await choose('100%');
    await act(async () => trigger?.click());
    const selected = host.ownerDocument.querySelectorAll(
      '[role="dialog"][aria-label="预览尺寸"] [role="group"] button[aria-pressed="true"]',
    );
    expect([...selected].map((button) => button.textContent)).toEqual(['手机 · 390 px', '100%']);
  } finally {
    fixture.dispose();
  }
});

test('unchanged catalog notifications skip preview rendering while recovery clears warnings', async () => {
  const { props, htmlPages, notify, failReads } = pageFixture();
  const fixture = createControlFixture();
  let sourceReads = 0;
  const service: HtmlPageService = {
    ...htmlPages,
    async get(input, signal) {
      const snapshot = await htmlPages.get(input, signal);

      return {
        ...snapshot,
        get source() {
          sourceReads += 1;
          return snapshot.source;
        },
      };
    },
  };

  try {
    await act(async () => fixture.render(<StudioApp {...props} htmlPages={service} />));
    const frame = fixture.host.querySelector('iframe');
    expect(frame).toBeTruthy();
    const initialReads = sourceReads;
    expect(initialReads).toBeGreaterThan(0);
    await act(async () => notify());
    expect(sourceReads).toBe(initialReads);
    failReads(503);
    await act(async () => notify());
    expect(fixture.host.textContent).toContain('检查更新');
    failReads();
    await act(async () => notify());
    expect(fixture.host.textContent).not.toContain('检查更新');
    expect(fixture.host.querySelector('iframe')).toBe(frame);
  } finally {
    fixture.dispose();
  }
});

test('restores the latest page after trashing it during revision selection', async () => {
  const { htmlPages, props, notify, failReads } = pageFixture();
  let finishSelection!: () => void;
  let selectionSignal: AbortSignal | undefined;
  const service: HtmlPageService = {
    ...htmlPages,
    async get(input, signal) {
      const page = await htmlPages.get(input, signal);
      if (input.revision === undefined) {
        return page;
      }

      selectionSignal = signal;
      return new Promise((resolve) => {
        finishSelection = () => resolve(page);
      });
    },
  };
  const fixture = createControlFixture();
  const frame = () => fixture.host.querySelector('iframe');
  try {
    await act(async () => fixture.render(<StudioApp {...props} htmlPages={service} />));
    const live = frame();
    expect(live).toBeTruthy();
    failReads(503);
    await act(async () => notify());
    expect(frame()).toBe(live);

    failReads();
    await act(async () => {
      await htmlPages.save({
        pageId,
        commandId: 'first-save',
        expectedRevision: 0n,
        source: newSource,
      });
    });
    const previewNew = [...fixture.host.querySelectorAll('button')].find(
      (button) => button.textContent === '查看新版',
    );
    await act(async () => previewNew?.click());
    expect(selectionSignal?.aborted).toBe(false);

    failReads(404);
    await act(async () => notify());
    expect(selectionSignal?.aborted).toBe(true);
    expect(frame()).toBeNull();
    expect(fixture.host.textContent).toContain('找不到这个 HTML 页面');
    await act(async () => notify());
    expect(frame()).toBeNull();

    failReads();
    await act(async () => {
      await htmlPages.save({
        pageId,
        commandId: 'restored-save',
        expectedRevision: 1n,
        source: '<button>恢复后的按钮</button>',
      });
    });
    const restored = frame();
    expect(restored?.getAttribute('srcdoc')).toContain('恢复后的按钮');
    await act(async () => finishSelection());
    expect(frame()).toBe(restored);
    expect(fixture.host.querySelector('[role="alert"]')).toBeNull();
  } finally {
    fixture.dispose();
  }
});
