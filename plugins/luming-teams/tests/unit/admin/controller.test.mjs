import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { AdminController } from '../../../src/app/admin/controller.ts';
import { memberInput } from '../../support/member.mjs';

function member(name, order = 0) {
  return {
    ...memberInput(name),
    id: '00000000-0000-4000-8000-' + String(order + 1).padStart(12, '0'),
    sortOrder: order,
    revision: 1,
    createdAt: 1,
    updatedAt: 1,
    references: { bindings: 0, tasks: 0 },
    projects: [],
  };
}

function catalog(members) {
  return { members, providers: [], projectName: '项目甲' };
}

test('a row action keeps its explicit target when another editor has unsaved changes', async () => {
  const first = member('甲');
  const second = member('乙', 1);
  const third = member('丙', 2);

  for (const action of ['up', 'down', 'copy', 'delete', 'disable']) {
    let current = catalog([first, second, third]);
    const movements = [];
    const controller = new AdminController({
      catalog: async () => current,
      moveMember: async (base, direction) => movements.push({ base, direction }),
    });
    await controller.refresh();
    controller.changeMember({ ...controller.getState().editor.draft, description: '草稿' });
    controller.rowAction('members', second.id, action);
    assert.equal(controller.getState().dialog.kind, 'discard');

    current = catalog([first, third]);
    await controller.refresh();
    controller.discard();
    await nextTurn();

    assert.deepEqual(movements, []);
    assert.equal(controller.getState().editor.base.id, first.id);
    assert.equal(controller.getState().editor.draft.description, '草稿');
    assert.equal(controller.getState().dialog, undefined);
    assert.match(controller.getState().error, /已删除/u);
  }
});

test('a row action cannot be redirected to a newer target revision by a deferred confirmation', async () => {
  const first = member('甲');
  const second = member('乙', 1);
  let current = catalog([first, second]);
  const movements = [];
  const controller = new AdminController({
    catalog: async () => current,
    moveMember: async (base, direction) => movements.push({ base, direction }),
  });
  await controller.refresh();
  controller.changeMember({ ...controller.getState().editor.draft, description: '草稿' });
  controller.rowAction('members', second.id, 'up');
  assert.equal(controller.getState().dialog.kind, 'discard');

  current = catalog([first, { ...second, revision: 2 }]);
  await controller.refresh();
  controller.discard();
  await nextTurn();

  assert.deepEqual(movements, []);
  assert.equal(controller.getState().editor.base.id, first.id);
  assert.match(controller.getState().error, /已更新/u);
});

test('a deferred row action proceeds once when the explicit target and revision still exist', async () => {
  const first = member('甲');
  const second = member('乙', 1);
  const data = catalog([first, second]);
  const movements = [];
  const controller = new AdminController({
    catalog: async () => data,
    moveMember: async (base, direction) => movements.push({ base, direction }),
  });
  await controller.refresh();
  controller.changeMember({ ...controller.getState().editor.draft, description: '草稿' });
  controller.rowAction('members', second.id, 'up');
  controller.discard();
  await nextTurn();

  assert.deepEqual(movements, [{ base: second, direction: 'up' }]);
  assert.equal(controller.getState().editor.base.id, second.id);
});

test('explicit selection rejects an absent target and tab navigation can select a default item', async () => {
  const first = member('甲');
  const second = member('乙', 1);
  const provider = {
    id: 'deepseek-harness',
    kind: 'deepseek-harness',
    name: '提供方',
    settings: {},
  };
  let current = { ...catalog([first, second]), providers: [provider] };
  const controller = new AdminController({ catalog: async () => current });
  await controller.refresh();
  controller.select('members', second.id);
  controller.selectSection('providers');
  current = { ...catalog([first]), providers: [provider] };
  await controller.refresh();

  controller.select('members', second.id);
  assert.equal(controller.getState().section, 'providers');
  assert.match(controller.getState().error, /已删除/u);
  controller.selectSection('members');
  assert.equal(controller.getState().editor.base.id, first.id);
});

test('periodic reads share one in-flight request and publish its completed catalog', async () => {
  const attempts = [];
  const controller = new AdminController({
    catalog() {
      const attempt = Promise.withResolvers();
      attempts.push(attempt);
      return attempt.promise;
    },
  });
  const pending = [controller.refresh(), controller.refresh(), controller.refresh()];
  const count = attempts.length;
  for (const attempt of attempts) {
    attempt.resolve(catalog([member('甲')]));
  }
  await Promise.all(pending);

  assert.equal(count, 1);
  assert.equal(controller.getState().catalog.members[0].name, '甲');
});

test('a save supersedes an older in-flight catalog and refreshes its committed result', async () => {
  const initial = member('甲');
  const remote = member('乙', 1);
  const saved = { ...initial, name: '本地新值', revision: 2 };
  const latest = catalog([saved, { ...remote, name: '远程新值', revision: 2 }]);
  const stale = Promise.withResolvers();
  const afterSave = Promise.withResolvers();
  const attempts = [Promise.resolve(catalog([initial, remote])), stale.promise, afterSave.promise];
  const controller = new AdminController({
    catalog: () => attempts.shift(),
    saveMember: async () => saved,
  });
  await controller.refresh();
  const older = controller.refresh();
  controller.changeMember({ ...controller.getState().editor.draft, name: saved.name });
  const saving = controller.save();
  await nextTurn();
  assert.equal(attempts.length, 0);

  afterSave.resolve(latest);
  await saving;
  stale.resolve(catalog([initial, remote]));
  await older;

  assert.equal(controller.getState().editor.base.revision, 2);
  assert.equal(controller.getState().catalog.members[1].name, '远程新值');
  assert.equal(controller.getState().notice, '已保存更改');
  assert.equal(controller.getState().conflict, undefined);
});

function task(order, status = 'running') {
  return {
    id: String(order).padStart(4, '0'),
    status,
    createdAt: order,
    revision: 1,
  };
}

function historyFixture(size) {
  const currentMember = member('甲');
  const rows = Array.from({ length: size }, (_, index) => task(size - index));
  const requests = [];
  const controller = new AdminController({
    catalog: async () => catalog([currentMember]),
    async history(memberId, { status, limit, after, offset }) {
      requests.push({ memberId, status, limit, after, offset });
      const filtered = rows
        .filter((row) => !status || row.status === status)
        .filter(
          (row) =>
            !after ||
            row.createdAt < after.createdAt ||
            (row.createdAt === after.createdAt && row.id < after.id),
        );
      const start = offset ?? 0;
      return {
        items: filtered.slice(start, start + limit).map((row) => ({ ...row })),
        hasMore: start + limit < filtered.length,
      };
    },
  });

  return { controller, currentMember, rows, requests };
}

test('history pagination retains distinct task IDs when a newer task arrives between pages', async () => {
  const { controller, currentMember, rows, requests } = historyFixture(21);
  await controller.refresh();
  controller.openHistory(currentMember, '项目甲');
  await nextTurn();
  assert.equal(controller.getState().history.items.length, 20);
  rows.unshift(task(22));

  await controller.loadHistory(undefined, true);
  const paged = controller.getState().history;
  assert.deepEqual(
    paged.items.map(({ id }) => id),
    rows.slice(1).map(({ id }) => id),
  );
  assert.equal(paged.hasMore, false);
  assert.deepEqual(requests[1].after, { createdAt: 2, id: '0002' });
  await controller.refresh();
  const refreshed = controller.getState().history;
  assert.deepEqual(
    refreshed.items.map(({ id }) => id),
    rows.slice(0, 21).map(({ id }) => id),
  );
  assert.equal(refreshed.hasMore, true);
});

test('a cursor continues to work after its task leaves the selected status filter', async () => {
  const { controller, currentMember, rows } = historyFixture(21);
  await controller.refresh();
  controller.openHistory(currentMember, '项目甲');
  await nextTurn();
  await controller.loadHistory('running');
  assert.equal(controller.getState().history.items.at(-1).id, '0002');
  rows[19].status = 'accepted';

  await controller.loadHistory('running', true);
  const paged = controller.getState().history;
  assert.equal(paged.items.at(-1).id, '0001');
  assert.equal(paged.hasMore, false);
  await controller.refresh();
  const refreshed = controller.getState().history;
  assert.deepEqual(
    refreshed.items.map(({ id }) => id),
    rows.filter((row) => row.status === 'running').map(({ id }) => id),
  );
});

test('refresh updates more than 99 visible tasks and applies changes to the active status filter', async () => {
  const { controller, currentMember, rows, requests } = historyFixture(125);
  await controller.refresh();
  controller.openHistory(currentMember, '项目甲');
  await nextTurn();
  await controller.loadHistory('running');
  for (let page = 0; page < 5; page++) {
    await controller.loadHistory('running', true);
  }
  assert.equal(controller.getState().history.items.length, 120);

  rows[0].status = 'accepted';
  rows.unshift(task(126));
  await controller.refresh();
  const updated = controller.getState().history;
  const expected = rows.filter((row) => row.status === 'running').slice(0, 120);
  assert.deepEqual(
    updated.items.map(({ id }) => id),
    expected.map(({ id }) => id),
  );
  assert.equal(updated.hasMore, true);
  assert.ok(requests.every(({ limit }) => limit > 0 && limit <= 99));
  assert.ok(requests.slice(-2).every(({ offset }) => offset === undefined));
});
