import { create, fromBinary, toBinary, type MessageShape } from '@bufbuild/protobuf';
import { HtmlPageService } from '@codexworkbench/luming-studio-ii-contracts/html-pages/service';
import { expect, test } from 'vitest';
import { createHtmlPageService } from '../../src/data/html-pages/index.js';

test.each(['cursor', 'offset'])(
  'keeps the pagination method returned by a %s server',
  async (mode) => {
    const { listHtmlPageNotes: rpc } = HtmlPageService.method;
    const cursor = { createdAtMillis: 17n, noteId: 'note-20' };
    const requests: MessageShape<typeof rpc.input>[] = [];
    const service = createHtmlPageService(async (_path, body) => {
      requests.push(fromBinary(rpc.input, body));
      const more = mode === 'offset' ? { nextOffset: 20 } : { nextCursor: cursor };
      return toBinary(rpc.output, create(rpc.output, requests.length === 1 ? more : {}));
    });
    const pageId = 'p';
    const first = await service.listNotes!({ pageId });
    expect(requests[0]).toMatchObject({
      pageId,
      offset: 0,
      cursor: { createdAtMillis: 0n, noteId: '' },
    });
    const last = await service.listNotes!({ pageId, position: first.next });
    expect(requests[1]?.offset).toBe(mode === 'offset' ? 20 : 0);
    if (mode === 'offset') {
      expect(requests[1]?.cursor).toBeUndefined();
    } else {
      expect(requests[1]?.cursor).toMatchObject(cursor);
    }
    expect(last.next).toBeUndefined();
  },
);
