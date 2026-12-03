import { create, toBinary } from '@bufbuild/protobuf';
import { WhiteboardService as wireService } from '@codexworkbench/luming-studio-ii-contracts/whiteboard/service';
import { expect, test } from 'vitest';
import { createWhiteboardService } from '../../src/data/whiteboard/index.js';

const boardId = 'native-source-board';
const nativeId = 'current-svg';
const retiredIds = ['html', 'diagram', 'chart'];
const source = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>';

function replyScene() {
  const { output } = wireService.method.getBoardScene;
  const geometry = { x: 0, y: 0, width: 220, height: 140 };
  const native = { objectId: nativeId, kind: 'svg', geometry, geometryVersion: 0n };
  const retired = retiredIds.map((kind) => ({ objectId: kind, kind }));

  return toBinary(
    output,
    create(output, {
      scene: {
        boardId,
        boardRevision: 0n,
        title: '原生图解',
        access: { canEdit: true },
        objects: [native, ...retired],
      },
    }),
  );
}

test('decodes the native SVG on a board whose old wire scene still contains retired kinds', async () => {
  const service = createWhiteboardService(async () => replyScene());
  const scene = await service.getScene(boardId);

  expect(scene.objects.map(({ id, kind }) => ({ id, kind }))).toEqual([
    { id: nativeId, kind: 'svg' },
  ]);
});

test('keeps native payloads readable and reports an old embedded wire payload unavailable', async () => {
  const { output } = wireService.method.getObjectPayloads;
  const service = createWhiteboardService(async () =>
    toBinary(
      output,
      create(output, {
        boardId,
        results: [
          {
            objectId: nativeId,
            result: {
              case: 'payload',
              value: { payloadVersion: 0n, body: { case: 'svg', value: { source } } },
            },
          },
          {
            objectId: 'html',
            result: {
              case: 'payload',
              value: {
                payloadVersion: 0n,
                body: { case: 'embed', value: { html: '<p>旧图解</p>' } },
              },
            },
          },
        ],
      }),
    ),
  );

  await expect(service.getPayloads(boardId, [nativeId, 'html'])).resolves.toEqual([
    {
      kind: 'loaded',
      payload: { id: nativeId, version: 0n, body: { kind: 'svg', value: { source } } },
    },
    { kind: 'unavailable', id: 'html', reason: 'unsupportedKind' },
  ]);
});
