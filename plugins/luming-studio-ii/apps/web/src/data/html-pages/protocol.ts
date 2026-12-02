import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import type { DescMessage, DescMethodUnary, MessageInitShape } from '@bufbuild/protobuf';
import {
  HtmlPageLifecycleAction,
  HtmlPageService as wireService,
  type HtmlPageSnapshot as WireSnapshot,
  ManageHtmlPageRequestSchema,
} from '@codexworkbench/luming-studio-ii-contracts/html-pages/service';
import type {
  HtmlPageEntry,
  HtmlPageOperation,
  HtmlPagePost,
  HtmlPageService,
  HtmlPageSnapshot,
} from './contracts.js';

function readEntry(entry: WireSnapshot['entry']): HtmlPageEntry {
  if (!entry?.pageId || entry.entryVersion === undefined || entry.updatedAtMillis === undefined) {
    throw new Error('HTML 页面响应缺少作品信息。');
  }

  const { pageId, title, updatedAtMillis, entryVersion, pinned, canManage, folderId } = entry;
  return { pageId, title, updatedAtMillis, entryVersion, pinned, canManage, folderId };
}

function readSnapshot(snapshot: WireSnapshot | undefined): HtmlPageSnapshot {
  if (snapshot?.revision === undefined) {
    throw new Error('HTML 页面响应缺少修订。');
  }

  return {
    entry: readEntry(snapshot.entry),
    revision: snapshot.revision,
    source: snapshot.source,
  };
}

const lifecycleActions = {
  trash: HtmlPageLifecycleAction.TRASH,
  restore: HtmlPageLifecycleAction.RESTORE,
  purge: HtmlPageLifecycleAction.PURGE,
};

function operationInput(
  operation: HtmlPageOperation,
): MessageInitShape<typeof ManageHtmlPageRequestSchema>['operation'] {
  switch (operation.kind) {
    case 'title':
      return { case: 'title', value: operation.title };
    case 'pinned':
      return { case: 'pinned', value: operation.pinned };
    case 'move':
      return { case: 'move', value: { folderId: operation.folderId } };
    case 'trash':
    case 'restore':
    case 'purge':
      return { case: 'lifecycle', value: lifecycleActions[operation.kind] };
  }
}

export function createHtmlPageService(post: HtmlPagePost): HtmlPageService {
  const method = wireService.method;

  async function request<Input extends DescMessage, Output extends DescMessage>(
    rpc: DescMethodUnary<Input, Output>,
    input: MessageInitShape<Input>,
    signal?: AbortSignal,
  ) {
    const bytes = toBinary(rpc.input, create(rpc.input, input));
    const result = await post('/' + rpc.parent.typeName + '/' + rpc.name, bytes, signal);

    return fromBinary(rpc.output, result, { readUnknownFields: false });
  }

  return {
    async create(input, signal) {
      const { page } = await request(method.createHtmlPage, input, signal);
      return readSnapshot(page);
    },
    async get(input, signal) {
      const { page } = await request(method.getHtmlPage, input, signal);
      return readSnapshot(page);
    },
    async save(input, signal) {
      const { page } = await request(method.saveHtmlPage, input, signal);
      return readSnapshot(page);
    },
    async manage({ operation, ...input }, signal) {
      const { entry } = await request(
        method.manageHtmlPage,
        { ...input, operation: operationInput(operation) },
        signal,
      );

      return readEntry(entry);
    },
    async listRevisions(input, signal) {
      const response = await request(method.listHtmlPageRevisions, input, signal);
      const revisions = response.revisions.map(({ revision, updatedAtMillis }) => {
        if (revision === undefined) {
          throw new Error('HTML 页面历史响应缺少修订。');
        }

        return { revision, updatedAtMillis };
      });

      return { revisions, nextBeforeRevision: response.nextBeforeRevision };
    },
  };
}
