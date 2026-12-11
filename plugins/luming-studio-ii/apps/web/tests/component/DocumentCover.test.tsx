import { expect, test } from 'vitest';
import { DocumentCover } from '../../src/ui/base/index.js';
import { createControlFixture } from '../support/render-control.js';

test('renders saved document text, restyles structured lines and replaces an earlier cover', () => {
  const fixture = createControlFixture();
  try {
    fixture.render(
      <DocumentCover
        title="通讯协议手册 · Protocol Guide"
        lines={[
          { kind: 'heading', text: '异常处理' },
          { kind: 'text', text: '保存后的正文 <示例>' },
          { kind: 'table', text: '输入 · 验收结果' },
          { kind: 'figure', text: '接收端校验流程' },
        ]}
      />,
    );
    const cover = fixture.host.querySelector('.studio-ui-document-cover');
    expect(cover?.getAttribute('aria-hidden')).toBe('true');
    expect(cover?.querySelector('[data-kind="heading"]')?.textContent).toBe('异常处理');
    expect(cover?.querySelector('[data-kind="text"]')?.textContent).toBe('保存后的正文 <示例>');
    expect(cover?.querySelector('[data-kind="table"]')?.textContent).toBe('输入 · 验收结果');
    expect(cover?.querySelector('[data-kind="figure"]')?.textContent).toBe('接收端校验流程');

    fixture.render(
      <DocumentCover title="接收端规则" lines={[{ kind: 'text', text: '新版正文' }]} />,
    );
    expect(fixture.host.textContent).toBe('接收端规则新版正文');

    fixture.render(<DocumentCover title="接收端规则" lines={undefined} />);
    expect(fixture.host.textContent).toBe('接收端规则空白文档');
  } finally {
    fixture.dispose();
  }
});
