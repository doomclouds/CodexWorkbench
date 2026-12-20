import { act } from 'react';
import { expect, test, vi } from 'vitest';
import { WorkHistory } from '../../src/ui/base/index.js';
import { createControlFixture } from '../support/render-control.js';

test('pages historical versions without timestamps and protects pending edits during selection', async () => {
  const fixture = createControlFixture();
  const anchor = document.createElement('button');
  document.body.append(anchor);
  const bounds = new DOMRect(80, 60, 80, 32);
  vi.spyOn(anchor, 'getBoundingClientRect').mockReturnValue(bounds);
  vi.spyOn(anchor, 'getClientRects').mockReturnValue(
    Object.assign([bounds], { item: (index: number) => (index === 0 ? bounds : null) }),
  );
  const list = vi.fn(async ({ beforeRevision }: { beforeRevision?: bigint }) => {
    if (beforeRevision === undefined) {
      return {
        latestRevision: 2n,
        revisions: [{ revision: 2n, updatedAtMillis: 3_000n }, { revision: 1n }],
        nextBeforeRevision: 1n,
      };
    }

    return { latestRevision: 2n, revisions: [{ revision: 0n }] };
  });
  const onLatest = vi.fn();
  const onSelect = vi.fn();
  const button = (label: string) =>
    [...fixture.host.querySelectorAll('button')].find(
      (item) => (item.getAttribute('aria-label') || item.textContent) === label,
    )!;
  function render(previewUnavailable?: string, side = false) {
    fixture.render(
      <WorkHistory
        anchor={anchor}
        side={side}
        list={list}
        icon={null}
        saveLabel="保存工作簿"
        revision={1n}
        latest={1n}
        historical={false}
        previewUnavailable={previewUnavailable}
        onClose={() => undefined}
        onLatest={onLatest}
        onSelect={onSelect}
      />,
    );
  }

  try {
    await act(async () => render('请先完成保存。'));
    expect(fixture.host.querySelector<HTMLElement>('[role="dialog"]')?.dataset.placement).toBe(
      'bottom',
    );
    expect(fixture.host.textContent).toContain('保存时间未记录');
    expect(button('查看最新版本').disabled).toBe(true);
    await act(async () => button('加载更早版本').click());
    expect(list).toHaveBeenLastCalledWith(
      { beforeRevision: 1n, pageSize: 30 },
      expect.any(AbortSignal),
    );
    act(() => button('展开版本 0').click());
    expect(button('预览版本').disabled).toBe(true);
    expect(fixture.host.textContent).toContain('创建作品');

    render(undefined, true);
    expect(fixture.host.querySelector<HTMLElement>('[role="dialog"]')?.dataset.placement).toBe(
      'right',
    );
    act(() => button('预览版本').click());
    expect(document.activeElement).toBe(button('展开版本 0'));
    act(() => button('查看最新版本').click());
    expect(document.activeElement).toBe(button('关闭版本历史'));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(0n);
    expect(onLatest).toHaveBeenCalledOnce();
  } finally {
    fixture.dispose();
    anchor.remove();
  }
});
