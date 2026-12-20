import { act, createRef, useState } from 'react';
import type { ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  InlineTextEditor,
  connectorExtension,
  noteExtension,
  sectionExtension,
  shapeExtension,
  textExtension,
  TextObject,
  richTextFirstLine,
  type InlineTextEditorHandle,
  type InlineTextEditorProps,
} from '../../../src/ui/domain/objects/text/index.js';

const CanvasText = textExtension.View!;

type TextViewProps = ComponentProps<typeof CanvasText>;

function textViewProps(): TextViewProps {
  const geometry = { x: 10, y: 15, width: 160, height: 80, rotation: 0 };

  return {
    id: 'texto',
    object: { kind: 'text', label: '旧标签', geometry },
    geometry,
    zoom: 1,
    selected: true,
    interactive: true,
    readOnly: false,
    editRequest: 1,
    payload: { version: 12, value: { text: '已保存内容' } },
    request: vi.fn<TextViewProps['request']>(),
  };
}

async function replaceText(value: string) {
  await act(async () => {
    editor().replaceChildren(document.createTextNode(value));
    editor().dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('registered canvas text objects', () => {
  it('uses the projected shape size instead of hiding labels at a font size boundary', () => {
    const { geometry, object } = textViewProps();
    const readBody = vi.fn(() => ({ fontSize: 20, text: '形状标签' }));
    const visible = (zoom: number, version = 2) =>
      shapeExtension.isPassiveContentVisible!({
        object: { ...object, kind: 'shape' },
        geometry,
        payload: {
          version,
          get value() {
            return readBody();
          },
        },
        zoom,
      });

    expect(visible(0.125)).toBe(false);
    expect(readBody).not.toHaveBeenCalled();
    expect(visible(0.39)).toBe(true);
    expect(visible(0.4)).toBe(true);
    expect(visible(0.4, -1)).toBe(true);
    expect(readBody).not.toHaveBeenCalled();
  });

  it('keeps the short flow label legible across the old cutoff without changing its saved size', async () => {
    const props = textViewProps();
    const geometry = { ...props.geometry, width: 288, height: 144 };
    const object = { ...props.object, geometry, kind: 'shape' as const };
    const payload = { version: 1, value: { text: '到货后提醒客户', fontSize: 30 } };
    const renderCaption = (zoom: number) =>
      act(async () =>
        root.render(
          <CanvasText
            {...props}
            geometry={geometry}
            object={object}
            payload={payload}
            zoom={zoom}
            editRequest={undefined}
          />,
        ),
      );

    for (const zoom of [0.2, 0.25, 0.26, 0.29, 1]) {
      await renderCaption(zoom);
      const node = host.querySelector<HTMLElement>('.studio-ui-text-object');
      expect(node?.textContent).toBe(payload.value.text);
      expect(Number.parseFloat(node!.style.fontSize) * zoom).toBeCloseTo(zoom === 1 ? 30 : 10);
    }
    expect(payload.value.fontSize).toBe(30);
    expect(props.request).not.toHaveBeenCalled();
  });

  it('keeps the draft, focus and caret when zooming an active text editor', async () => {
    const props = textViewProps();
    await act(async () => root.render(<CanvasText {...props} />));
    await replaceText('缩放中的草稿');
    const active = editor();
    active.focus();
    const selection = window.getSelection()!;
    selection.collapse(active.firstChild!, 2);
    const anchor = selection.anchorNode;
    await act(async () => root.render(<CanvasText {...props} zoom={0.25} />));
    expect(editor()).toBe(active);
    expect(document.activeElement).toBe(active);
    expect(active.textContent).toContain('缩放中的草稿');
    expect(selection.anchorNode).toBe(anchor);
    expect(selection.anchorOffset).toBe(2);
    expect(props.request).not.toHaveBeenCalled();
  });

  it('keeps placement feedback at the current scale before text has an id', async () => {
    const props = textViewProps();
    const placement = {
      ...props,
      id: undefined,
      payload: undefined,
      object: { ...props.object, label: '文本' },
    };
    const marker = () => host.querySelector<HTMLElement>('.studio-ui-canvas-text-placement');
    await act(async () => root.render(<CanvasText {...placement} zoom={0.125} />));
    expect(marker()?.style.height).toBe('16px');
    await act(async () => root.render(<CanvasText {...placement} zoom={0.25} />));
    expect(marker()?.style.height).toBe('8px');
    await act(async () => root.render(<CanvasText {...placement} zoom={0.5} />));
    expect(marker()).toBeNull();
    expect(host.textContent).toBe('文本');
  });

  it('mounts shape caption content when legible and keeps an active editor through zoom changes', async () => {
    const props = textViewProps();
    const object = { ...props.object, kind: 'shape' as const };
    const renderCaption = (zoom: number, editRequest?: number) =>
      act(async () =>
        root.render(
          <CanvasText {...props} object={object} zoom={zoom} editRequest={editRequest} />,
        ),
      );
    await renderCaption(0.125);
    expect(host.querySelector('.studio-ui-text-object')).toBeNull();
    await renderCaption(1);
    expect(host.textContent).toBe('已保存内容');
    await renderCaption(1, 1);
    const active = editor();
    await renderCaption(0.125, 1);
    expect(editor()).toBe(active);
    expect(active.textContent).toContain('已保存内容');
  });

  it('registers a common content view with the supported frame capabilities', () => {
    const labels = [
      textExtension,
      noteExtension,
      shapeExtension,
      sectionExtension,
      connectorExtension,
    ];
    expect(labels.map(({ kind }) => kind)).toEqual([
      'text',
      'note',
      'shape',
      'section',
      'connector',
    ]);
    expect(labels.every(({ View }) => View === CanvasText)).toBe(true);
    expect(sectionExtension.capabilities).toMatchObject({ rotate: false, connect: true });
    expect(connectorExtension.capabilities).toMatchObject({
      resize: false,
      rotate: true,
      connect: false,
    });
    expect(connectorExtension.placement).toBeUndefined();
  });

  it('shows the fallback label while the versioned payload is not available', async () => {
    const props = textViewProps();
    await act(async () => root.render(<CanvasText {...props} payload={undefined} />));
    expect(host.textContent).toContain('旧标签');
    expect(host.querySelector('[role="textbox"]')).toBeNull();
    expect(props.request).not.toHaveBeenCalled();
  });

  it('shows the saved section name when a legacy payload caption is blank', async () => {
    const props = textViewProps();
    const object = { ...props.object, kind: 'section' as const, label: '资源目录' };
    const payload = { version: 12, value: { text: '  ' } };
    await act(async () =>
      root.render(
        <CanvasText {...props} object={object} payload={payload} editRequest={undefined} />,
      ),
    );
    expect(host.textContent).toBe('资源目录');
    expect(props.request).not.toHaveBeenCalled();
  });

  it('keeps the current section title until a valid trimmed name is committed', async () => {
    const props = textViewProps();
    const object = { ...props.object, kind: 'section' as const };
    const request = vi.fn<TextViewProps['request']>().mockResolvedValue({
      ok: true,
      payload: { version: 13, value: { text: '协议目录' } },
    });
    await act(async () => root.render(<CanvasText {...props} object={object} request={request} />));
    await replaceText('  ');
    await key('Enter');
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('请输入分区名称。');
    expect(request).not.toHaveBeenCalled();

    await replaceText(' 协议目录 ');
    await key('Enter');
    expect(request).toHaveBeenCalledExactlyOnceWith({
      expectedVersion: 12,
      name: 'text.commit',
      value: { text: '协议目录', baseText: '已保存内容', adjacent: false, close: true },
    });
    expect(host.querySelector('[role="textbox"]')).toBeNull();
    expect(host.textContent).toBe('协议目录');
  });

  it('submits intentionally cleared text with the actual payload version and closes after receipt', async () => {
    const props = textViewProps();
    const retention = vi.fn<(retain: boolean) => void>();
    const request = vi.fn<TextViewProps['request']>().mockResolvedValue({
      ok: true,
      payload: { version: 13, value: { text: '' } },
    });
    await act(async () =>
      root.render(<CanvasText {...props} request={request} onRetentionChange={retention} />),
    );
    expect(retention.mock.calls).toEqual([[true]]);
    await replaceText('');
    expect(retention.mock.calls).toEqual([[true]]);
    await key('Escape');

    expect(request).toHaveBeenCalledExactlyOnceWith({
      expectedVersion: 12,
      name: 'text.commit',
      value: { text: '', baseText: '已保存内容', adjacent: false, close: true },
    });
    expect(host.querySelector('[role="textbox"]')).toBeNull();
    expect(host.textContent).toBe('');
    expect(retention.mock.calls).toEqual([[true], [false]]);
  });

  it('closes a freshly created empty text against its payload version without requesting a successor', async () => {
    const props = textViewProps();
    const empty = { version: 0, value: { text: '' } };
    const request = vi.fn<TextViewProps['request']>().mockResolvedValue({
      ok: true,
      payload: { version: 0, value: { removed: true } },
    });
    await act(async () => root.render(<CanvasText {...props} payload={empty} request={request} />));
    expect(editor().textContent?.replaceAll('\u200b', '')).toBe('');
    await key('Enter', { ctrlKey: true });

    expect(request).toHaveBeenCalledExactlyOnceWith({
      name: 'text.commit',
      expectedVersion: 0,
      value: { text: '', baseText: '', close: true, adjacent: false },
    });
    expect(host.querySelector('[role="textbox"]')).toBeNull();
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it('does not close or overwrite the draft on a mismatched removal receipt or a remote conflict', async () => {
    const props = textViewProps();
    const request = vi
      .fn<TextViewProps['request']>()
      .mockResolvedValueOnce({ ok: true, payload: { version: 13, value: { removed: true } } })
      .mockResolvedValueOnce({
        ok: false,
        message: '原文字刚被其他成员更新',
        current: { version: 13, value: { text: '他人新稿' } },
        conflict: true,
      });
    await act(async () => root.render(<CanvasText {...props} request={request} />));
    await replaceText('');
    await key('Escape');
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      '删除回执与原始文字版本不一致。',
    );
    expect(editor().textContent).toBe('');

    await act(async () => clickButton('重试保存文字'));
    expect(request.mock.calls[1]).toEqual(request.mock.calls[0]);
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('原文字刚被其他成员更新');
    expect(editor().textContent).toBe('');
    expect(host.textContent).not.toContain('重试保存文字');
    await act(async () => clickButton('放弃文字修改'));
    expect(host.textContent).toBe('他人新稿');
  });

  it('commits a connector label with Ctrl+Enter without creating a neighboring connector', async () => {
    const props = textViewProps();
    const geometry = props.geometry;
    const connector = {
      kind: 'connector' as const,
      label: props.object.label,
      geometry,
      connection: {
        start: { point: { x: 10, y: 15 } },
        end: { point: { x: 170, y: 95 } },
      },
    };
    const request = vi
      .fn<TextViewProps['request']>()
      .mockResolvedValue({ ok: true, payload: { version: 13, value: { text: '确认连接' } } });
    await act(async () =>
      root.render(<CanvasText {...props} object={connector} request={request} />),
    );
    await replaceText('确认连接');
    await key('Enter', { ctrlKey: true });

    expect(request).toHaveBeenCalledExactlyOnceWith({
      name: 'text.commit',
      expectedVersion: 12,
      value: { text: '确认连接', baseText: '已保存内容', close: true, adjacent: false },
    });
    expect(host.textContent).toBe('确认连接');
  });

  it('retains a rejected draft and its version, then shows the current text when discarded', async () => {
    const props = textViewProps();
    const retention = vi.fn<(retain: boolean) => void>();
    const request = vi.fn<TextViewProps['request']>().mockResolvedValue({
      ok: false,
      message: '文字已更新',
      current: { version: 13, value: { text: '远端新内容' } },
    });
    await act(async () =>
      root.render(<CanvasText {...props} request={request} onRetentionChange={retention} />),
    );
    await replaceText('我的新内容');
    await key('Enter', { ctrlKey: true });
    expect(editor().textContent).toBe('我的新内容');
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('文字已更新');
    expect(retention.mock.calls).toEqual([[true]]);
    await act(async () => clickButton('重试保存文字'));
    expect(request).toHaveBeenNthCalledWith(2, {
      expectedVersion: 12,
      name: 'text.commit',
      value: { text: '我的新内容', baseText: '已保存内容', adjacent: true, close: true },
    });

    await act(async () => clickButton('放弃文字修改'));
    expect(host.querySelector('[role="textbox"]')).toBeNull();
    expect(host.textContent).toContain('远端新内容');
    expect(request).toHaveBeenCalledTimes(2);
    expect(retention.mock.calls).toEqual([[true], [false]]);
  });

  it('keeps a pending adjacent-text command mounted and releases it on unmount', async () => {
    const props = textViewProps();
    const retention = vi.fn<(retain: boolean) => void>();
    type Receipt = Awaited<ReturnType<TextViewProps['request']>>;
    let acknowledge!: (receipt: Receipt) => void;
    const pending = new Promise<Receipt>((resolve) => {
      acknowledge = resolve;
    });
    const request = vi.fn<TextViewProps['request']>().mockReturnValue(pending);
    await act(async () =>
      root.render(<CanvasText {...props} request={request} onRetentionChange={retention} />),
    );
    await key('Enter', { ctrlKey: true });

    expect(request).toHaveBeenCalledWith({
      expectedVersion: 12,
      name: 'text.commit',
      value: { text: '已保存内容', baseText: '已保存内容', adjacent: true, close: true },
    });
    expect(retention.mock.calls).toEqual([[true]]);

    await act(async () => root.render(null));
    expect(retention.mock.calls).toEqual([[true], [false]]);
    await act(async () =>
      acknowledge({ ok: true, payload: { version: 13, value: { text: '已保存内容' } } }),
    );
    expect(retention.mock.calls).toEqual([[true], [false]]);
  });

  it('updates a clean open editor on a remote payload and saves against that revision', async () => {
    const props = textViewProps();
    const request = vi.fn<TextViewProps['request']>().mockResolvedValue({
      ok: true,
      payload: { version: 14, value: { text: '确认内容' } },
    });
    await act(async () => root.render(<CanvasText {...props} request={request} />));
    const payload = { version: 13, value: { text: '远端新内容' } };
    await act(async () =>
      root.render(<CanvasText {...props} request={request} payload={payload} />),
    );
    expect(editor().textContent).toBe('远端新内容');
    await replaceText('确认内容');
    await key('Escape');
    expect(request).toHaveBeenCalledExactlyOnceWith({
      expectedVersion: 13,
      name: 'text.commit',
      value: { text: '确认内容', baseText: '远端新内容', adjacent: false, close: true },
    });
    expect(host.textContent).toBe('确认内容');
  });

  it('keeps focus during autosave and commits the queued final draft after deselection', async () => {
    vi.useFakeTimers();
    try {
      const props = textViewProps();
      type Receipt = Awaited<ReturnType<TextViewProps['request']>>;
      let acknowledge!: (receipt: Receipt) => void;
      const pending = new Promise<Receipt>((resolve) => {
        acknowledge = resolve;
      });
      const request = vi
        .fn<TextViewProps['request']>()
        .mockReturnValueOnce(pending)
        .mockResolvedValueOnce({ ok: true, payload: { version: 14, value: { text: '最后稿' } } });
      await act(async () => root.render(<CanvasText {...props} request={request} />));
      const originalEditor = editor();
      await replaceText('第一稿');
      await act(async () => vi.advanceTimersByTimeAsync(249));
      expect(request).not.toHaveBeenCalled();
      await act(async () => vi.advanceTimersByTimeAsync(1));
      expect(request).toHaveBeenCalledExactlyOnceWith({
        name: 'text.commit',
        expectedVersion: 12,
        value: { text: '第一稿', baseText: '已保存内容', adjacent: false, close: false },
      });
      expect(editor()).toBe(originalEditor);
      expect(document.activeElement).toBe(originalEditor);
      expect(host.textContent).not.toContain('正在保存文字');

      await replaceText('最后稿');
      await key('Escape');
      expect(request).toHaveBeenCalledTimes(1);
      await act(async () =>
        root.render(<CanvasText {...props} selected={false} request={request} />),
      );
      await act(async () =>
        acknowledge({ ok: true, payload: { version: 13, value: { text: '第一稿' } } }),
      );

      expect(request).toHaveBeenNthCalledWith(2, {
        name: 'text.commit',
        expectedVersion: 13,
        value: { text: '最后稿', baseText: '第一稿', adjacent: false, close: true },
      });
      expect(host.querySelector('[role="textbox"]')).toBeNull();
      expect(host.textContent).toBe('最后稿');
    } finally {
      vi.useRealTimers();
    }
  });

  it('holds the editing session and uses the confirmed revision for the next keystrokes', async () => {
    vi.useFakeTimers();
    try {
      const props = textViewProps();
      const retention = vi.fn<(retain: boolean) => void>();
      const request = vi
        .fn<TextViewProps['request']>()
        .mockResolvedValueOnce({ ok: true, payload: { version: 13, value: { text: 'abc' } } })
        .mockResolvedValueOnce({ ok: true, payload: { version: 14, value: { text: 'abcdef' } } });
      await act(async () =>
        root.render(<CanvasText {...props} request={request} onRetentionChange={retention} />),
      );
      const originalEditor = editor();
      await replaceText('abc');
      await act(async () => vi.advanceTimersByTimeAsync(250));

      expect(retention.mock.calls).toEqual([[true]]);
      expect(document.activeElement).toBe(originalEditor);
      await replaceText('abcdef');
      await act(async () => vi.advanceTimersByTimeAsync(250));
      expect(request).toHaveBeenNthCalledWith(2, {
        expectedVersion: 13,
        name: 'text.commit',
        value: { text: 'abcdef', baseText: 'abc', close: false, adjacent: false },
      });
      expect(document.activeElement).toBe(originalEditor);
      await key('Escape');
      expect(retention.mock.calls).toEqual([[true], [false]]);
      expect(request).toHaveBeenCalledTimes(2);
      expect(host.textContent).toBe('abcdef');
    } finally {
      vi.useRealTimers();
    }
  });

  it('reconciles the acknowledged original command without dropping newer local input', async () => {
    vi.useFakeTimers();
    try {
      const props = textViewProps();
      const request = vi
        .fn<TextViewProps['request']>()
        .mockResolvedValueOnce({
          ok: false,
          message: '保存结果未知',
          commandId: 'original-command',
        })
        .mockResolvedValueOnce({
          ok: true,
          payload: { version: 14, value: { text: '更新的本机稿' } },
        });
      type PublishSaveIssue = NonNullable<TextViewProps['onSaveIssue']>;
      type SaveIssue = Parameters<PublishSaveIssue>[0];
      let issue: SaveIssue | undefined;
      function handleSaveIssue(next: SaveIssue) {
        issue = next;
        return () => {
          if (issue === next) {
            issue = undefined;
          }
        };
      }
      await act(async () =>
        root.render(<CanvasText {...props} request={request} onSaveIssue={handleSaveIssue} />),
      );
      await replaceText('原始待确认稿');
      await act(async () => vi.advanceTimersByTimeAsync(250));
      expect(issue?.message).toContain('保存结果未知');
      await replaceText('更新的本机稿');
      const confirmation = {
        commandId: 'original-command',
        expectedVersion: 12,
        payload: { version: 13, value: { text: '原始待确认稿' } },
      };
      await act(async () =>
        issue?.acknowledge?.({ ...confirmation, commandId: 'another-command' }),
      );
      expect(issue).toBeDefined();
      await act(async () => issue?.acknowledge?.({ ...confirmation, expectedVersion: 11 }));
      expect(issue).toBeDefined();
      await act(async () => issue?.acknowledge?.(confirmation));
      expect(issue).toBeUndefined();
      expect(editor().textContent).toBe('更新的本机稿');
      await act(async () => vi.advanceTimersByTimeAsync(250));
      expect(request).toHaveBeenNthCalledWith(2, {
        expectedVersion: 13,
        name: 'text.commit',
        value: { text: '更新的本机稿', baseText: '原始待确认稿', close: false, adjacent: false },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('retries the original autosave before committing the queued final draft', async () => {
    vi.useFakeTimers();
    try {
      const props = textViewProps();
      type Receipt = Awaited<ReturnType<TextViewProps['request']>>;
      let acknowledge!: (receipt: Receipt) => void;
      const pending = new Promise<Receipt>((resolve) => {
        acknowledge = resolve;
      });
      const request = vi
        .fn<TextViewProps['request']>()
        .mockReturnValueOnce(pending)
        .mockResolvedValueOnce({ ok: true, payload: { version: 13, value: { text: '第一稿' } } })
        .mockResolvedValueOnce({ ok: true, payload: { version: 14, value: { text: '最后稿' } } });
      await act(async () => root.render(<CanvasText {...props} request={request} />));
      await replaceText('第一稿');
      await act(async () => vi.advanceTimersByTimeAsync(250));
      await replaceText('最后稿');
      await key('Escape');
      await act(async () => acknowledge({ ok: false, message: '自动保存未获回执' }));
      expect(editor().textContent).toBe('最后稿');
      expect(host.querySelector('[role="alert"]')?.textContent).toBe('自动保存未获回执');

      await act(async () => clickButton('重试保存文字'));

      expect(request.mock.calls[1]).toEqual(request.mock.calls[0]);
      expect(request).toHaveBeenNthCalledWith(3, {
        name: 'text.commit',
        expectedVersion: 13,
        value: { text: '最后稿', baseText: '第一稿', close: true, adjacent: false },
      });
      expect(host.querySelector('[role="textbox"]')).toBeNull();
      expect(host.textContent).toBe('最后稿');
    } finally {
      vi.useRealTimers();
    }
  });
});

function clickButton(label: string) {
  const button = Array.from(host.querySelectorAll('button')).find(
    (candidate) => candidate.textContent === label,
  );
  expect(button).toBeDefined();
  button?.click();
}

describe('canvas text object', () => {
  it('renders native text with real format markers, indentation, and only safe links', async () => {
    const source =
      '**粗体** _斜体_ [安全](https://example.com) [危险](javascript:alert)\n  - 列表项';
    await act(async () => root.render(<TextObject text={source} />));

    expect(host.querySelector('strong')?.textContent).toBe('粗体');
    expect(host.querySelector('em')?.textContent).toBe('斜体');
    expect(host.querySelector('a')?.href).toBe('https://example.com/');
    expect(host.querySelectorAll('a')).toHaveLength(1);
    expect(host.textContent).toContain('[危险](javascript:alert)');
    expect(host.querySelector('.studio-ui-rich-text-line.is-list')?.textContent).toBe('•列表项');
    expect(richTextFirstLine(source)).toBe('粗体 斜体 安全 [危险](javascript:alert)');
  });

  it('opens by double click and applies a keyboard mark without an embedded toolbar', async () => {
    const changed = vi.fn();
    const committed = vi.fn();

    function Harness() {
      const [editing, setEditing] = useState(false);
      const [value, setValue] = useState('便签 待整理');

      return (
        <TextObject
          text={value}
          editing={editing}
          label="编辑便签"
          onRequestEdit={() => setEditing(true)}
          onTextChange={(next) => {
            changed(next);
            setValue(next);
          }}
          onCommit={() => {
            committed();
            setEditing(false);
          }}
        />
      );
    }

    await act(async () => root.render(<Harness />));
    await act(async () => {
      host
        .querySelector('.studio-ui-text-object')
        ?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });
    expect(editor().getAttribute('aria-label')).toBe('编辑便签');
    expect(editor().closest('[data-canvas-native]')).not.toBeNull();
    expect(host.querySelector('[role="toolbar"]')).toBeNull();
    await select(texts()[0]!, 0, texts()[0]!, 2);
    await key('b', { ctrlKey: true });

    expect(changed).toHaveBeenLastCalledWith('**便签** 待整理');
    expect(editor().querySelector('strong')?.textContent).toBe('便签');
    expect(committed).not.toHaveBeenCalled();
    await key('Enter', { ctrlKey: true });
    expect(committed).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[role="textbox"]')).toBeNull();
    expect(host.querySelector('strong')?.textContent).toBe('便签');
  });

  it('keeps the draft on focus loss without a destination and commits a real transfer', async () => {
    const committed = vi.fn();
    await act(async () =>
      root.render(
        <>
          <TextObject text="正在输入" editing onTextChange={vi.fn()} onCommit={committed} />
          <button type="button">继续画板操作</button>
        </>,
      ),
    );
    await act(async () => {
      editor().dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(committed).not.toHaveBeenCalled();
    expect(editor().textContent).toBe('正在输入');

    await act(async () => host.querySelector('button')?.focus());
    expect(committed).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('opens the URL field from Ctrl K, rejects unsafe URLs and restores selection after a safe link', async () => {
    const changed = vi.fn();
    const committed = vi.fn();
    await act(async () =>
      root.render(
        <div data-canvas-root="">
          <div data-canvas-world="">
            <div data-canvas-object="note">
              <TextObject text="打开 文档" editing onTextChange={changed} onCommit={committed} />
            </div>
          </div>
        </div>,
      ),
    );
    await select(texts()[0]!, 3);
    await key('k', { ctrlKey: true });
    const dialog = host.querySelector('[role="dialog"][aria-label="文字链接"]');
    const field = dialog?.querySelector('input');
    expect(dialog?.parentElement).toBe(host.querySelector('[data-canvas-root]'));
    expect(host.querySelector('[data-canvas-world] input')).toBeNull();
    expect(document.activeElement).toBe(field);
    expect(field).toBeDefined();

    async function fill(value: string) {
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
          field,
          value,
        );
        field?.dispatchEvent(new Event('input', { bubbles: true }));
      });
    }

    await fill('javascript:alert(1)');
    await act(async () => clickButton('应用链接'));
    expect(field?.getAttribute('aria-invalid')).toBe('true');
    expect(changed).not.toHaveBeenCalled();

    await fill('https://example.com/todo');
    await act(async () => {
      field?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
    });
    expect(changed).toHaveBeenCalledWith('打开 [文档](https://example.com/todo)');
    expect(host.querySelector('input')).toBeNull();
    expect(document.activeElement).toBe(editor());
    expect(document.getSelection()?.toString()).toBe('文档');
    expect(committed).not.toHaveBeenCalled();
  });

  it('returns to the selected text on Escape and leaves the outside control focused on dismissal', async () => {
    const changed = vi.fn();
    const props = { text: '打开 文档', editing: true, onTextChange: changed };
    await act(async () =>
      root.render(
        <div data-canvas-root="">
          <div data-canvas-object="note">
            <TextObject {...props} formatRequest={{ sequence: 1, format: 'link' }} />
          </div>
          <button type="button">画板控制</button>
        </div>,
      ),
    );
    const dialog = () => host.querySelector('[role="dialog"][aria-label="文字链接"]');
    const field = dialog()?.querySelector('input');
    expect(document.activeElement).toBe(field);
    await act(async () => {
      field?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    });
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(editor());
    expect(document.getSelection()?.toString()).toBe('打开 文档');

    await key('k', { metaKey: true });
    expect(document.activeElement).toBe(dialog()?.querySelector('input'));
    const outside = host.querySelector('button');
    await act(async () => {
      outside?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
      outside?.focus();
    });
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(outside);
    expect(changed).not.toHaveBeenCalled();
  });

  it('opens an existing link at the caret and removes its whole range with formatting intact', async () => {
    const url = 'https://example.com/plan';
    const otherUrl = 'https://example.com/notes';
    const changed = vi.fn();
    const committed = vi.fn();
    await act(async () =>
      root.render(
        <TextObject
          text={`[**发布** _方案_](${url}) 和 [备注](${otherUrl})`}
          editing
          singleLine
          onTextChange={changed}
          onCommit={committed}
        />,
      ),
    );
    const word = editor().querySelector('a strong')?.firstChild as Text;
    await select(word, 1, word, 1);
    await key('k', { ctrlKey: true });
    expect(host.querySelector('input')?.value).toBe(url);
    expect(host.querySelector('.studio-ui-text-object-link-open')?.getAttribute('href')).toBe(url);
    await act(async () => clickButton('取消链接编辑'));
    expect(changed).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(editor());

    await select(word, 1, word, 1);
    await key('k', { ctrlKey: true });
    await act(async () => clickButton('移除链接'));
    expect(changed).toHaveBeenCalledExactlyOnceWith(`**发布** _方案_ 和 [备注](${otherUrl})`);
    expect(editor().querySelector('strong')?.textContent).toBe('发布');
    expect(editor().querySelector('em')?.textContent).toBe('方案');
    expect(Array.from(editor().querySelectorAll('a'), (anchor) => anchor.href)).toEqual([otherUrl]);
    expect(document.activeElement).toBe(editor());
    expect(committed).not.toHaveBeenCalled();
  });

  it('inserts a URL at an unlinked caret with no selection', async () => {
    const ref = createRef<InlineTextEditorHandle>();
    const changed = vi.fn();
    const url = 'https://example.com/plan';
    await act(async () =>
      root.render(
        <InlineTextEditor value="地址 " ref={ref} onChange={changed} onCommit={vi.fn()} />,
      ),
    );
    await act(async () => {
      expect(ref.current?.format('link', url)).toBe(true);
    });
    expect(changed).toHaveBeenCalledExactlyOnceWith(`地址 [${url}](${url})`);
    expect(editor().querySelector('a')?.getAttribute('href')).toBe(url);
  });

  it('keeps read-only labels out of the editing interaction', async () => {
    const requested = vi.fn();
    const changed = vi.fn();
    await act(async () =>
      root.render(
        <TextObject
          text="**已发布**"
          editing
          readOnly
          onRequestEdit={requested}
          onTextChange={changed}
        />,
      ),
    );
    await act(async () => {
      host
        .querySelector('.studio-ui-text-object')
        ?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });

    expect(host.querySelector('strong')?.textContent).toBe('已发布');
    expect(host.querySelector('[role="textbox"]')).toBeNull();
    expect(requested).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
  });
});

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function mount(initial: string, props: Partial<InlineTextEditorProps> = {}) {
  const ref = createRef<InlineTextEditorHandle>();
  const changed = vi.fn();
  const committed = vi.fn();
  let saved = initial;
  function Harness() {
    const [value, setValue] = useState(initial);

    return (
      <InlineTextEditor
        ref={ref}
        value={value}
        onChange={(next) => {
          saved = next;
          changed(next);
          setValue(next);
        }}
        onCommit={committed}
        {...props}
      />
    );
  }

  await act(async () => root.render(<Harness />));

  return { ref, changed, committed, value: () => saved };
}

const editor = () => host.querySelector<HTMLElement>('[role="textbox"]')!;

function texts() {
  const walker = document.createTreeWalker(editor(), NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    nodes.push(node as Text);
  }

  return nodes;
}

async function select(start: Text, from: number, end = start, to = end.length) {
  await act(async () => {
    const range = document.createRange();
    range.setStart(start, from);
    range.setEnd(end, to);
    const selection = document.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
  });
}

async function key(value: string, options: KeyboardEventInit = {}) {
  await act(async () => {
    editor().dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: value, ...options }),
    );
  });
}

async function format(
  ref: React.RefObject<InlineTextEditorHandle | null>,
  kind: Parameters<InlineTextEditorHandle['format']>[0],
  value?: string,
) {
  await act(async () => {
    ref.current!.format(kind, value);
  });
}

describe('inline rich text editing', () => {
  it('renders existing supported markup as editable text and keeps HTML-like text inert', async () => {
    await mount(
      'A **bold** and *italic* `code` [link](https://example.com) <img src=x onerror=alert(1)>',
    );
    expect(editor().getAttribute('contenteditable')).toBe('true');
    expect(editor().querySelector('strong')!.textContent).toBe('bold');
    expect(editor().querySelector('em')!.textContent).toBe('italic');
    expect(editor().querySelector('code')!.textContent).toBe('code');
    expect(editor().querySelector('a')!.getAttribute('href')).toBe('https://example.com/');
    expect(editor().querySelector('img')).toBeNull();
    expect(editor().textContent).toContain('<img src=x onerror=alert(1)>');
  });
  it('formats only the selected text, preserves the selection, and can remove that mark again', async () => {
    const state = await mount('Hello world');
    await select(texts()[0]!, 6);
    await format(state.ref, 'bold');
    expect(state.value()).toBe('Hello **world**');
    expect(editor().querySelector('strong')!.textContent).toBe('world');
    expect(document.getSelection()!.toString()).toBe('world');
    await format(state.ref, 'bold');
    expect(state.value()).toBe('Hello world');
  });
  it('splits existing marks at selection boundaries and merges adjacent runs with the same marks', async () => {
    const state = await mount('one **two** three');
    const nodes = texts();
    await select(nodes[0]!, 2, nodes[2]!, 3);
    await format(state.ref, 'bold');
    expect(state.value()).toBe('on**e two th**ree');
    expect(document.getSelection()!.toString()).toBe('e two th');
  });
  it('keeps both marks when italic is applied to an already bold selection', async () => {
    const state = await mount('Hello **world**');
    await select(texts()[1]!, 0);
    await format(state.ref, 'italic');
    expect(state.value()).toBe('Hello **_world_**');
    expect(editor().querySelector('strong em')!.textContent).toBe('world');
    await act(async () => root.render(null));
    await mount(state.value());
    expect(editor().querySelector('strong em')!.textContent).toBe('world');
  });
  it('serializes partial bold within a fully italic line as a nested mark without adjacent delimiter collisions', async () => {
    const state = await mount('*Italic bold tail*');
    await select(texts()[0]!, 7, texts()[0]!, 11);
    await format(state.ref, 'bold');
    expect(state.value()).toBe('_Italic **bold** tail_');
    expect(editor().querySelector('strong em')!.textContent).toBe('bold');
    await act(async () => root.render(null));
    await mount(state.value());
    expect(editor().querySelector('strong em')!.textContent).toBe('bold');
  });
  it('round-trips overlapping partial marks with the same visible text and character formats', async () => {
    const state = await mount('alpha beta gamma');
    await select(texts()[0]!, 0, texts()[0]!, 10);
    await format(state.ref, 'italic');
    await select(texts()[0]!, 6, texts()[1]!, 4);
    await format(state.ref, 'bold');
    const characters = () =>
      texts().flatMap((node) =>
        Array.from(node.textContent!).map((char) => ({
          char,
          bold: !!node.parentElement?.closest('strong'),
          italic: !!node.parentElement?.closest('em'),
        })),
      );
    const expected = characters();
    const saved = state.value();
    await act(async () => root.render(null));
    await mount(saved);
    expect(characters(), saved).toEqual(expected);
  });
  it('round-trips an italic span inside a word without exposing delimiter characters', async () => {
    const state = await mount('alphabet');
    await select(texts()[0]!, 2, texts()[0]!, 6);
    await format(state.ref, 'italic');
    expect(state.value()).toBe('al_phab_et');
    await act(async () => root.render(null));
    await mount(state.value());
    expect(editor().textContent).toBe('alphabet');
    expect(editor().querySelector('em')!.textContent).toBe('phab');
  });
  it('preserves a saved selection across a toolbar input and adds, changes or removes a safe link', async () => {
    const request = vi.fn();
    const state = await mount('Hello world', { onRequestLink: request });
    await select(texts()[0]!, 6);
    await key('k', { ctrlKey: true });
    expect(request).toHaveBeenCalledWith('');
    const bar = document.createElement('div');
    bar.className = 'studio-selection-toolbar';
    const input = document.createElement('input');
    bar.append(input);
    host.append(bar);
    await act(async () => input.focus());
    await format(state.ref, 'link', 'https://example.com/first');
    expect(state.value()).toBe('Hello [world](https://example.com/first)');
    expect(state.committed).not.toHaveBeenCalled();
    await format(state.ref, 'link', 'javascript:alert(1)');
    expect(state.value()).toContain('https://example.com/first');
    await format(state.ref, 'link', 'https://example.com/second');
    expect(state.value()).toBe('Hello [world](https://example.com/second)');
    await format(state.ref, 'link', '');
    expect(state.value()).toBe('Hello world');
  });
  it('updates a link across styled runs without changing the same link on the next line', async () => {
    const url = 'https://example.com/old';
    const state = await mount('[one **two** three](' + url + ')\n[four](' + url + ')');
    const bold = editor().querySelector('strong')?.firstChild;
    if (!(bold instanceof Text)) {
      throw new Error('Missing styled link text');
    }

    await select(bold, 1, bold, 1);
    await format(state.ref, 'link', 'https://example.com/new');
    expect(state.value()).toBe('[one **two** three](https://example.com/new)\n[four](' + url + ')');
  });

  it('creates unordered and ordered lists for selected lines with Tab indentation and real digit-code shortcuts', async () => {
    const state = await mount('First\nSecond');
    const nodes = texts();
    await select(nodes[0]!, 0, nodes[1]!, nodes[1]!.length);
    await format(state.ref, 'bullets');
    expect(state.value()).toBe('- First\n- Second');
    expect(editor().querySelectorAll('li')).toHaveLength(2);
    await key('Tab');
    expect(state.value()).toBe('  - First\n  - Second');
    await key('Tab', { shiftKey: true });
    expect(state.value()).toBe('- First\n- Second');
    await key('&', { ctrlKey: true, shiftKey: true, code: 'Digit7' });
    expect(state.value()).toBe('1. First\n2. Second');
    await key('*', { ctrlKey: true, shiftKey: true, code: 'Digit8' });
    expect(state.value()).toBe('- First\n- Second');
  });
  it('exits an empty list on Enter and removes its marker at the line start with Backspace', async () => {
    const state = await mount('- ');
    await key('Enter');
    expect(state.value()).toBe('');
    await act(async () => root.render(null));
    const second = await mount('- First');
    await select(texts()[0]!, 0, texts()[0]!, 0);
    await key('Backspace');
    expect(second.value()).toBe('First');
  });
  it('publishes browser DOM input including nonbreaking spaces, and retains that DOM during value echoes', async () => {
    const state = await mount('Old');
    await act(async () => {
      editor().innerHTML = '<div>Hello&nbsp;<strong>new</strong></div><div>Second</div>';
      editor().dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    });
    expect(state.value()).toBe('Hello **new**\nSecond');
    expect(editor().querySelector('strong')!.textContent).toBe('new');
  });
  it('renumbers following ordered items after the browser inserts a list item', async () => {
    const state = await mount('1. First\n2. Last');
    await act(async () => {
      editor().innerHTML = '<ol><li>First</li><li>Middle</li></ol><ol start="2"><li>Last</li></ol>';
      editor().dispatchEvent(
        new InputEvent('input', { bubbles: true, inputType: 'insertParagraph' }),
      );
    });
    expect(state.value()).toBe('1. First\n2. Middle\n3. Last');
  });
  it('toggles the caret mark without changing existing text or a neighboring plain run', async () => {
    const state = await mount('Plain **bold**');
    await select(texts()[1]!, 0, texts()[1]!, 0);
    await format(state.ref, 'bold');
    expect(state.value()).toBe('Plain **bold**');
    const caret = document.getSelection()!.anchorNode!;
    expect(caret.parentElement?.tagName).not.toBe('STRONG');
    await act(async () => {
      caret.textContent = 'x';
      editor().dispatchEvent(new InputEvent('input', { bubbles: true, data: 'x' }));
    });
    expect(state.value()).toBe('Plain x**bold**');
  });
  it('pastes plain text with line breaks and never inserts clipboard HTML', async () => {
    const state = await mount('');
    await act(async () => {
      const event = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clipboardData', {
        value: {
          getData: (kind: string) =>
            kind === 'text/plain' ? 'First\n<script>alert(1)</script>' : '<img src=x>',
        },
      });
      editor().dispatchEvent(event);
    });
    expect(state.value()).toBe('First\n<script>alert(1)</script>');
    expect(editor().querySelector('script')).toBeNull();
    expect(editor().querySelector('img')).toBeNull();
  });
  it('escapes literal Markdown punctuation from native input and keeps it literal after saving and loading', async () => {
    const state = await mount('');
    const literal = '_literal_ **stars** [label](https://example.com) `code` \\ path';
    await act(async () => {
      editor().textContent = literal;
      editor().dispatchEvent(new InputEvent('input', { bubbles: true }));
    });
    expect(state.value()).toContain('\\_literal\\_');
    await act(async () => root.render(null));
    await mount(state.value());
    expect(editor().textContent).toBe(literal);
    expect(editor().querySelector('em,strong,a,code')).toBeNull();
  });
  it('round-trips a safe link whose selected label has literal brackets and punctuation', async () => {
    const state = await mount('');
    const literal = '[label] **plain**';
    await act(async () => {
      editor().textContent = literal;
      editor().dispatchEvent(new InputEvent('input', { bubbles: true }));
    });
    await select(texts()[0]!, 0);
    await format(state.ref, 'link', 'https://example.com/page(one)');
    await act(async () => root.render(null));
    await mount(state.value());
    expect(editor().querySelector('a')!.textContent).toBe(literal);
    expect(editor().querySelector('a')!.getAttribute('href')).toBe(
      'https://example.com/page%28one%29',
    );
  });
  it('commits Escape and Ctrl Enter without treating IME confirmation as an edit commit', async () => {
    const state = await mount('Text');
    await key('Enter', { isComposing: true, ctrlKey: true });
    expect(state.committed).not.toHaveBeenCalled();
    await key('Enter', { ctrlKey: true });
    expect(state.committed).toHaveBeenLastCalledWith(true);
    await key('Escape');
    expect(state.committed).toHaveBeenLastCalledWith(false);
    await act(async () => root.render(null));
    const title = await mount('Title', { singleLine: true });
    await key('Enter');
    expect(title.committed).toHaveBeenLastCalledWith(false);
  });
  it('lets the host own Enter before single-line or command commit handling', async () => {
    const hostKeyDown = vi.fn((event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Enter') {
        event.preventDefault();
      }
    });
    const state = await mount('Table cell', { singleLine: true, onKeyDown: hostKeyDown });
    await key('Enter');
    await key('Enter', { ctrlKey: true });
    expect(hostKeyDown).toHaveBeenCalledTimes(2);
    expect(state.committed).not.toHaveBeenCalled();
    await key('Escape');
    expect(state.committed).toHaveBeenCalledWith(false);
  });
  it('lets the host retain an editor on internal blur while still committing an external blur', async () => {
    const inside = document.createElement('button');
    const outside = document.createElement('button');
    const state = await mount('Table cell', {
      onBlur: (event) => {
        if (event.relatedTarget === inside) {
          event.preventDefault();
        }
      },
    });
    host.append(inside, outside);
    await act(async () => {
      editor().dispatchEvent(
        new FocusEvent('focusout', { bubbles: true, cancelable: true, relatedTarget: inside }),
      );
    });
    expect(state.committed).not.toHaveBeenCalled();
    await act(async () => {
      editor().dispatchEvent(
        new FocusEvent('focusout', { bubbles: true, cancelable: true, relatedTarget: outside }),
      );
    });
    expect(state.committed).toHaveBeenCalledWith(false);
  });
  it('undoes and redoes DOM formatting and typed drafts inside the editor', async () => {
    const state = await mount('Hello world');
    await select(texts()[0]!, 6);
    await format(state.ref, 'bold');
    await key('z', { ctrlKey: true });
    expect(state.value()).toBe('Hello world');
    expect(editor().querySelector('strong')).toBeNull();
    await key('z', { ctrlKey: true, shiftKey: true });
    expect(state.value()).toBe('Hello **world**');
    await act(async () => {
      editor().textContent = 'Typed locally';
      editor().dispatchEvent(new InputEvent('input', { bubbles: true }));
    });
    await key('z', { ctrlKey: true });
    expect(state.value()).toBe('Hello **world**');
    await key('y', { ctrlKey: true });
    expect(state.value()).toBe('Typed locally');
  });
});
