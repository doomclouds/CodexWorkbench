import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import {
  BoardCatalogService,
  CatalogPurposeAction,
  CatalogTagMatch,
  CatalogWorkKind,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import { expect, test } from 'vitest';
import {
  createBoardCatalogService,
  type CatalogListRequest,
} from '../../src/data/catalog/index.js';

const { listWorks, managePurpose, resolveProject } = BoardCatalogService.method;
const input = {
  projectId: 'studio',
  workKind: 'htmlPage',
  query: 'PPT',
  order: 'title',
  pageSize: 20,
  cursor: 'page-2',
} satisfies CatalogListRequest;

test.each([false, true])(
  'preserves the selected folder on the wire with includeDescendants=%s',
  async (includeDescendants) => {
    const scope = { folderId: 'checkout', includeDescendants };
    const catalog = createBoardCatalogService(async (path, bytes) => {
      expect(path).toBe('/luming.studio.v1.BoardCatalogService/ListWorks');
      const request = fromBinary(listWorks.input, bytes);
      expect(request).toMatchObject({
        ...scope,
        projectId: input.projectId,
        query: input.query,
        cursor: input.cursor,
        kinds: [CatalogWorkKind.HTML_PAGE],
        tagFilter: { ids: ['design'], match: CatalogTagMatch.ALL },
      });

      return toBinary(listWorks.output, create(listWorks.output));
    });

    await catalog.listWorks({ ...input, ...scope, tagFilter: { ids: ['design'], match: 'all' } });
  },
);

test.each([
  [{ tagFilter: { ids: ['a', 'b'], match: 'all' } }, CatalogTagMatch.ALL, ['a', 'b'], false],
  [{ tagFilter: { ids: ['a', 'b'], match: 'any' } }, CatalogTagMatch.ANY, ['a', 'b'], false],
  [{ tagFilter: { untaggedOnly: true } }, CatalogTagMatch.UNSPECIFIED, [], true],
] as const)(
  'writes tag query %j alongside its scope, title, type and cursor',
  async (filter, match, ids, untaggedOnly) => {
    const catalog = createBoardCatalogService(async (path, bytes) => {
      expect(path).toBe('/luming.studio.v1.BoardCatalogService/ListWorks');
      const request = fromBinary(listWorks.input, bytes);
      const { projectId, query, cursor } = input;
      expect(request).toMatchObject({
        projectId,
        query,
        cursor,
        kinds: [CatalogWorkKind.HTML_PAGE],
      });
      expect(request.purposeIds).toEqual([]);
      expect(request.tagFilter).toMatchObject({ ids, match, untaggedOnly });

      return toBinary(listWorks.output, create(listWorks.output));
    });

    await expect(catalog.listWorks({ ...input, ...filter })).resolves.toMatchObject({ items: [] });
  },
);

const prototype = { purposeId: 'prototype', name: '设计原型', version: 1n };
const review = {
  purposeId: 'review',
  name: '待评审',
  color: '#C2410C',
  version: 2n,
  affectedWorks: 1,
};

test('reads tag colors, counts and status from the project and defaults an older tag color', async () => {
  const catalog = createBoardCatalogService(async (path, bytes) => {
    expect(path).toBe('/luming.studio.v1.BoardCatalogService/ResolveProject');
    expect(fromBinary(resolveProject.input, bytes).projectId).toBe('studio');

    return toBinary(
      resolveProject.output,
      create(resolveProject.output, {
        purposes: [{ ...prototype, retired: true }, review],
      }),
    );
  });

  await expect(catalog.projects.resolve('studio')).resolves.toMatchObject({
    purposes: [
      { ...prototype, retired: true, color: '#64748B', affectedWorks: undefined },
      { ...review, retired: false },
    ],
  });
});

test('pairs an atomic create with its work and reads the reused tag and current attachments', async () => {
  const input = {
    action: 'create',
    projectId: 'studio',
    name: review.name,
    color: review.color,
    workId: 'ppt-html',
    workKind: 'htmlPage',
    commandId: 'apply-review-tag',
  } as const;
  const catalog = createBoardCatalogService(async (path, bytes) => {
    expect(path).toBe('/luming.studio.v1.BoardCatalogService/ManagePurpose');
    expect(fromBinary(managePurpose.input, bytes)).toMatchObject({
      ...input,
      action: CatalogPurposeAction.CREATE,
      workKind: CatalogWorkKind.HTML_PAGE,
    });

    return toBinary(
      managePurpose.output,
      create(managePurpose.output, {
        created: false,
        purpose: review,
        purposes: [prototype, review],
        catalogCursor: '4:17',
      }),
    );
  });

  await expect(catalog.projects.managePurpose(input)).resolves.toMatchObject({
    created: false,
    purpose: review,
    purposes: [prototype, review],
    catalogCursor: '4:17',
  });
});

test('passes the update command ID and exact 64-bit expected tag version through the protocol', async () => {
  const input = {
    action: 'update',
    projectId: 'studio',
    purposeId: review.purposeId,
    color: '#9A3412',
    commandId: 'recolor-review-tag',
    expectedVersion: 9007199254740993n,
  } as const;
  const catalog = createBoardCatalogService(async (_path, bytes) => {
    expect(fromBinary(managePurpose.input, bytes)).toMatchObject({
      ...input,
      action: CatalogPurposeAction.UPDATE,
    });

    return toBinary(managePurpose.output, create(managePurpose.output));
  });

  await expect(catalog.projects.managePurpose(input)).resolves.toMatchObject({ purposes: [] });
});
