import assert from 'node:assert/strict';
import { BoardCatalogService } from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import { expect, test } from 'vitest';
import {
  catalogFolderTime,
  seedLegacyCatalogFolders,
  setCatalogFolderTime,
} from '../support/catalog-database.js';
import { callWhiteboard } from '../support/whiteboard-client.js';
import { useWhiteboardTestServer } from './whiteboard-test-server.js';

const actor = 'folder-owner';
const catalog = BoardCatalogService.method;
const server = useWhiteboardTestServer(undefined, (path) => seedLegacyCatalogFolders(path, actor));

function modified(folderId: string) {
  return catalogFolderTime(server.databasePath, actor, folderId);
}

async function folderIds(folderId?: string) {
  const { items } = await callWhiteboard(server.address, actor, catalog.listFolder, {
    folderId,
    pageSize: 20,
  });

  return items.map(({ item }) => {
    assert.equal(item.case, 'folder');
    return item.value.folderId;
  });
}

test('keeps legacy times unknown and orders newly created namesakes first across restarts', async () => {
  expect(await folderIds()).toEqual(['a', 'b', 'parent']);
  expect(modified('a')).toBeNull();
  expect(modified('b')).toBeNull();
  await callWhiteboard(server.address, actor, catalog.createFolder, {
    folderId: 'new',
    name: 'Reports',
  });
  const created = modified('new');
  expect(created).toBeGreaterThan(0);
  await server.restart();
  expect(await folderIds()).toEqual(['new', 'a', 'b', 'parent']);
  expect(modified('a')).toBeNull();
  expect(modified('new')).toBe(created);
});

test('timestamps only real renames and promotes the renamed folder among namesakes', async () => {
  const rename = (folderId: string) =>
    callWhiteboard(server.address, actor, catalog.renameFolder, { folderId, name: 'Reports' });
  setCatalogFolderTime(server.databasePath, actor, 'a', 100);
  setCatalogFolderTime(server.databasePath, actor, 'b', 200);
  await rename('b');
  expect(modified('b')).toBe(200);
  expect(await folderIds()).toEqual(['b', 'a', 'parent']);
  setCatalogFolderTime(server.databasePath, actor, 'a', 200);
  await rename('parent');
  expect(modified('parent')).toBeGreaterThan(200);
  expect(await folderIds()).toEqual(['parent', 'a', 'b']);
  expect(modified('child')).toBeNull();
});

test('timestamps a lifted child without changing untouched siblings', async () => {
  const folderId = 'parent';
  const { preview } = await callWhiteboard(server.address, actor, catalog.previewFolderDelete, {
    folderId,
  });
  assert.ok(preview);
  const { batch } = await callWhiteboard(server.address, actor, catalog.deleteFolder, {
    folderId,
    commandId: 'dissolve',
    recursive: false,
    expectedVersion: preview.version,
  });
  assert.ok(batch);
  expect(await folderIds()).toEqual(['a', 'b', 'child']);
  expect(modified('child')).toBeGreaterThan(0);
  expect(modified('a')).toBeNull();
  setCatalogFolderTime(server.databasePath, actor, 'child', 100);
  await callWhiteboard(server.address, actor, catalog.restoreFolder, {
    commandId: 'restore',
    batchId: batch.batchId,
  });
  expect(modified('child')).toBeGreaterThan(100);
  expect(await folderIds(folderId)).toEqual(['child']);
  expect(await folderIds()).toEqual(['a', 'b', 'parent']);
});
