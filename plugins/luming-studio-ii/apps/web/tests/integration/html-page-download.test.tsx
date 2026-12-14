import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import { HtmlPageService as wireService } from '@codexworkbench/luming-studio-ii-contracts/html-pages/service';
import { expect, test } from 'vitest';
import { createHtmlPageService } from '../../src/data/html-pages/index.js';

const pageId = 'protocol-manual';
const revision = 2n;
const assetPath = '/studio-archive-assets/board/asset';
const method = wireService.method.getHtmlPage;

function serviceFor(
  source: string,
  readAsset?: Parameters<typeof createHtmlPageService>[1],
  starter = false,
) {
  return createHtmlPageService(async (path, bytes) => {
    expect(path).toBe('/luming.studio.v1.HtmlPageService/GetHtmlPage');
    expect(fromBinary(method.input, bytes)).toMatchObject({ pageId, revision });
    return toBinary(
      method.output,
      create(method.output, {
        page: {
          entry: {
            pageId,
            title: '通讯协议手册',
            updatedAtMillis: 1n,
            entryVersion: 0n,
          },
          revision,
          source,
          starter,
        },
      }),
    );
  }, readAsset);
}

function downloadSource(bytes: Uint8Array) {
  const outer = new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'text/html');
  const frame = outer.querySelector('iframe');
  expect(frame?.getAttribute('sandbox')).toBe('allow-scripts');
  return frame?.getAttribute('srcdoc') ?? '';
}

test('exports the requested saved revision with managed source sets and CSS media embedded', async () => {
  const paths: string[] = [];
  const readAsset = async (boardId: string, path: string) => {
    expect(boardId).toBe('board');
    paths.push(path);
    return { mimeType: 'image/png', content: new Uint8Array([1, 2]) };
  };
  const inline = 'data:image/png;base64,AwQ=';
  const source = `<!doctype html><style>.logo {background:url('${assetPath}')}</style>
    <!-- <img src="/missing"> -->
    <img src="./studio-archive-assets/board/asset" srcset="${inline} 1x, ${assetPath} 2x">
    <script>const label = '${assetPath}';</script>`;
  const pages = serviceFor(source, readAsset);
  const file = await pages.exportHtml!({ pageId, revision });

  expect(file).toMatchObject({ filename: '通讯协议手册-r2.html', mimeType: 'text/html' });
  const html = downloadSource(file.content);
  expect(html).toContain("background:url('data:image/png;base64,AQI=')");
  expect(html).toContain('src="data:image/png;base64,AQI="');
  expect(html).toContain('srcset="' + inline + ' 1x, data:image/png;base64,AQI= 2x"');
  expect(html).toContain('<!-- <img src="/missing"> -->');
  expect(html).toContain("const label = '" + assetPath + "';");
  expect(html).toContain("connect-src 'none'");
  expect(paths).toEqual([assetPath]);
});

test('embeds only the requested bytes of a large asset view without changing the padding', async () => {
  const bytes = new Uint8Array(8198).fill(255);
  const content = bytes.subarray(1, -1);
  content[0] = 0;
  content[content.length - 1] = 128;
  const pages = serviceFor('<img src="' + assetPath + '">', async () => ({
    mimeType: 'image/png',
    content,
  }));

  const file = await pages.exportHtml!({ pageId, revision });
  const data = btoa('\x00' + '\xff'.repeat(content.length - 2) + '\x80');
  expect(downloadSource(file.content)).toContain('src="data:image/png;base64,' + data + '"');
});

test('keeps self-contained interactions and character data available in the download', async () => {
  const source =
    '<button onclick="this.textContent=\'已切换\'">切换工作表 &amp; &quot;💡</button>' +
    '<script>if (1 < 2 && 3 > 1) console.log("尖括号与引号");</script>' +
    '<p>💡&amp;&quot;</p>'.repeat(4000);
  const pages = serviceFor(source);
  const file = await pages.exportHtml!({ pageId, revision });

  expect(downloadSource(file.content)).toContain(source);
});

test.each([
  { source: '<img src="' + assetPath + '">', expected: '无法读取 Studio 素材' },
  { source: '<img src="./assets/logo.png">', expected: '无法随页面离线导出资源' },
  {
    source: '<script src="https://example.com/demo.js"></script>',
    expected: '无法随页面离线导出资源',
  },
  { source: '<link rel="stylesheet" href="./site.css">', expected: '无法随页面离线导出资源' },
  { source: '<style>@import "styles.css";</style>', expected: '无法随页面离线导出资源' },
  {
    source: '<div STYLE="background:url(./logo.png)">提示</div>',
    expected: '无法随页面离线导出资源',
  },
])(
  'reports missing or external media instead of downloading an incomplete file',
  async ({ source, expected }) => {
    const pages = serviceFor(source);
    await expect(pages.exportHtml!({ pageId, revision })).rejects.toThrow(expected);
  },
);

test('does not export the unsaved starter page', async () => {
  const pages = serviceFor('<button>模板</button>', undefined, true);
  await expect(pages.exportHtml!({ pageId, revision })).rejects.toThrow('请先保存 HTML 页面');
});
