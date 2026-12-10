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
import { createHtmlPageDownload, type ReadHtmlPageAsset } from './download.js';

function readEntry(entry: WireSnapshot['entry']): HtmlPageEntry {
  if (!entry?.pageId || entry.entryVersion === undefined || entry.updatedAtMillis === undefined) {
    throw new Error('HTML 页面响应缺少作品信息。');
  }

  const { pageId, title, updatedAtMillis, entryVersion, pinned, canManage, folderId } = entry;
  return {
    headRevision: entry.headRevision,
    pageId,
    title,
    updatedAtMillis,
    entryVersion,
    pinned,
    canManage,
    folderId,
  };
}

function readSnapshot(snapshot: WireSnapshot | undefined): HtmlPageSnapshot {
  if (snapshot?.revision === undefined) {
    throw new Error('HTML 页面响应缺少修订。');
  }

  return {
    entry: readEntry(snapshot.entry),
    revision: snapshot.revision,
    source: snapshot.source,
    starter: snapshot.starter,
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

export function createHtmlPageService(
  post: HtmlPagePost,
  readAsset?: ReadHtmlPageAsset,
): HtmlPageService {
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
    async exportHtml(input, signal) {
      const { page } = await request(method.getHtmlPage, input, signal);
      const snapshot = readSnapshot(page);
      if (snapshot.entry.pageId !== input.pageId || snapshot.revision !== input.revision) {
        throw new Error('读取的 HTML 页面版本与下载请求不符。');
      }
      if (snapshot.starter) {
        throw new Error('请先保存 HTML 页面，再下载。');
      }

      return createHtmlPageDownload(snapshot, readAsset, signal);
    },
    async getThumbnail(input, signal) {
      const { png } = await request(method.getHtmlPageThumbnail, input, signal);
      if (!png.length) {
        return undefined;
      }

      let binary = '';
      for (let offset = 0; offset < png.length; offset += 8192) {
        binary += String.fromCharCode(...png.subarray(offset, offset + 8192));
      }

      return 'data:image/png;base64,' + btoa(binary);
    },
    async create({ tagIds, ...input }, signal) {
      const { page } = await request(
        method.createHtmlPage,
        { ...input, tagIds: tagIds && [...tagIds] },
        signal,
      );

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
