import { expect, test } from 'vitest';
import { copyLegacyHtmlSource, type ReadLegacyHtmlAsset } from '../../src/data/html-pages/index.js';

const boardId = 'legacy-board';
const picture = '/studio-archive-assets/legacy-board/picture';
const movie = '/studio-archive-assets/legacy-board/movie';
const foreign = '/studio-archive-assets/another-board/foreign';
const external = 'https://example.invalid' + picture;
const inlinedPicture = 'data:image/png;base64,AQID';
const inlinedMovie = 'data:video/webm;base64,BAU';

test('copies real literal same-board media references once while preserving authored text and other sources', async () => {
  const requests: [string, string][] = [];
  const readAsset: ReadLegacyHtmlAsset = async (owner, source) => {
    requests.push([owner, source]);
    return source === movie
      ? { mimeType: 'video/webm', content: Uint8Array.of(4, 5) }
      : { mimeType: 'image/png', content: Uint8Array.of(1, 2, 3) };
  };
  const script =
    '<script>const html = ' + JSON.stringify('<img src="' + picture + '">') + ';</script>';
  const comment = '<!-- <img src="' + picture + '"> -->';
  const styleText = '<style>/* url(' + picture + ') */ .test:after{content:"url(' + picture + ')"}';
  const leftAlone = [
    script,
    comment,
    '<textarea><video src="' + movie + '"></video></textarea>',
    '<img src="' + foreign + '" srcset="' + external + ' 2x">',
    '<img src="' + external + '">',
    '<img data-note="src=\'' + picture + '\'">',
  ].join('\n');
  const source = [
    '<!doctype html><meta charset="utf-8">',
    leftAlone,
    styleText + ".art{background:url('" + picture + "')}</style>",
    '<img src=' + picture + ' style="background:url(' + picture + ')">',
    '<img srcset="data:text/plain,' + picture + ' 2x, ' + picture + ' 3x">',
    '<video controls src="' + movie + '" poster="' + picture + '"></video>',
    '<svg><image xlink:href="' + picture + '"/></svg>',
  ].join('\n');

  await expect(copyLegacyHtmlSource({ boardId, source, readAsset })).resolves.toBe(
    [
      '<!doctype html><meta charset="utf-8">',
      leftAlone,
      styleText + ".art{background:url('" + inlinedPicture + "')}</style>",
      '<img src=' + inlinedPicture + ' style="background:url(' + inlinedPicture + ')">',
      '<img srcset="data:text/plain,' + picture + ' 2x, ' + inlinedPicture + ' 3x">',
      '<video controls src="' + inlinedMovie + '" poster="' + inlinedPicture + '"></video>',
      '<svg><image xlink:href="' + inlinedPicture + '"/></svg>',
    ].join('\n'),
  );
  expect(requests).toEqual([
    [boardId, picture],
    [boardId, movie],
  ]);
});

test('rejects copied HTML when embedding a real asset would exceed 900 KiB', async () => {
  const source = '<img src="' + picture + '">';
  const readAsset: ReadLegacyHtmlAsset = async () => ({
    mimeType: 'image/png',
    content: new Uint8Array(700 * 1024),
  });

  await expect(copyLegacyHtmlSource({ boardId, source, readAsset })).rejects.toThrow(
    '超过 900 KiB',
  );
});

test('reports a same-board asset failure before returning a partial copy', async () => {
  const source = '<video src="' + movie + '" poster="' + picture + '"></video>';
  const readAsset: ReadLegacyHtmlAsset = async (_owner, path) =>
    path === movie ? { mimeType: 'video/webm', content: Uint8Array.of(4, 5) } : undefined;

  await expect(copyLegacyHtmlSource({ boardId, source, readAsset })).rejects.toThrow(
    '请确认素材仍可访问后重试，原白板内容已保留。',
  );
});
