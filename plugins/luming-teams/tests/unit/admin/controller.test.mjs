import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';
import {
  AdminController,
  providerDiagnostic,
  providerOptions,
} from '../../../src/app/admin/controller.ts';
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
  };
}

function catalog(members) {
  return { members, providers: [], projectName: '项目甲' };
}

function effortEditor() {
  const original = { ...member('甲'), modelId: 'model-large', reasoningEffort: 'max' };
  const providers = [{ id: original.providerId, revision: 1 }];
  const saved = [];
  const discovery = [];
  const controller = new AdminController({
    catalog: async () => ({ ...catalog([original]), providers }),
    discoverOptions: async () => ({ options: await discovery.shift(), observedAt: Date.now() }),
    saveMember: async (draft) => {
      saved.push(draft);
      return { ...original, ...draft, revision: 2 };
    },
  });
  const change = (draft) =>
    controller.changeMember({ ...controller.getState().editor.draft, ...draft });
  function discover(modelId, ...values) {
    discovery.push([
      { id: 'reasoning_effort', choices: values.map((value) => ({ value, name: value })) },
    ]);

    return controller.discover(original.providerId, modelId);
  }

  return { controller, change, discover, saved, discovery, original };
}

test('a switched model cannot inherit an unsupported explicit effort from another model', async () => {
  const { controller, change, discover, saved } = effortEditor();
  await controller.refresh();
  await discover('model-large', 'max');
  change({ modelId: 'model-small' });
  await discover('model-small', 'high');
  await controller.save();
  assert.equal(saved.length, 0);
  assert.equal(controller.getState().editor.draft.reasoningEffort, 'max');
  change({ reasoningEffort: null });
  await controller.save();
  assert.equal(saved.length, 1);
  assert.equal(saved[0].reasoningEffort, null);
});

test('checking effort blocks stale choices during refresh and after a failed lookup until retry', async () => {
  const { controller, change, discover, saved, discovery, original } = effortEditor();
  await controller.refresh();
  await discover('model-small', 'max');
  change({ modelId: 'model-small' });
  const reply = Promise.withResolvers();
  discovery.push(reply.promise);
  const pending = controller.discover(original.providerId, 'model-small');
  await controller.save();
  assert.equal(saved.length, 0);
  reply.reject(new Error('offline'));
  await assert.rejects(pending, /offline/u);
  await controller.save();
  assert.equal(saved.length, 0);
  await discover('model-small', 'max', 'high');
  await controller.save();
  assert.equal(saved[0].reasoningEffort, 'max');
});

test('saving unrelated edits does not require discovery or replace an existing effort', async () => {
  const { controller, change, discover, saved } = effortEditor();
  await controller.refresh();
  await discover('model-large', 'high');
  change({ instructions: '只改职责' });
  await controller.save();
  assert.equal(saved[0].instructions, '只改职责');
  assert.equal(saved[0].reasoningEffort, 'max');
});

test('a copied configuration must not save an unlisted effort as if it were already saved', async () => {
  const { controller, change, discover, saved } = effortEditor();
  await controller.refresh();
  await discover('model-large', 'high');
  controller.copy();
  change({ name: '新的甲' });
  await controller.save();
  assert.equal(saved.length, 0);
  change({ reasoningEffort: 'high' });
  await controller.save();
  assert.equal(saved[0].reasoningEffort, 'high');
});

test('an older model lookup cannot undo a newer exclusion or failed lookup', async () => {
  for (const failed of [false, true]) {
    const { controller, change, discover, saved, discovery, original } = effortEditor();
    await controller.refresh();
    const old = Promise.withResolvers();
    discovery.push(old.promise);
    const pending = controller.discover(original.providerId, 'model-small');
    change({ modelId: 'model-small' });
    if (failed) {
      discovery.push(Promise.reject(new Error('offline')));
      await assert.rejects(controller.discover(original.providerId, 'model-small'), /offline/u);
    } else {
      await discover('model-small', 'high');
    }
    old.resolve([{ id: 'reasoning_effort', choices: [{ value: 'max', name: 'Max' }] }]);
    await pending;
    await controller.save();
    assert.equal(saved.length, 0);
    await discover('model-small', 'high');
    change({ reasoningEffort: 'high' });
    await controller.save();
    assert.equal(saved[0].reasoningEffort, 'high');
  }
});

test('an explicit empty provider choice is not the same as inheriting effort', async () => {
  const { controller, change, discover, saved } = effortEditor();
  await controller.refresh();
  change({ modelId: 'model-small', reasoningEffort: '' });
  await discover('model-small', 'high');
  await controller.save();
  assert.equal(saved.length, 0);
  await discover('model-small', '', 'high');
  await controller.save();
  assert.equal(saved[0].reasoningEffort, '');
});

function selection(id, ...values) {
  return {
    id,
    currentValue: values[0],
    choices: values.map((value) => ({ value, name: value })),
  };
}

test('a catalog refresh supersedes cached and in-flight options for removed models', async () => {
  for (const delayed of [false, true]) {
    const { controller, change, saved, discovery, original } = effortEditor();
    const { providerId, modelId } = original;
    const previous = [selection('model', modelId), selection('reasoning_effort', 'max')];
    const reply = Promise.withResolvers();
    await controller.refresh();
    discovery.push(delayed ? reply.promise : previous);
    const request = controller.discover(providerId, modelId);
    if (!delayed) {
      await request;
    }

    controller.copy();
    change({ name: '新职位' });
    const list = Promise.withResolvers();
    discovery.push(list.promise);
    const refresh = controller.discover(providerId);
    await controller.save();
    assert.equal(saved.length, 0);
    const current = selection('model', 'model-small');
    list.resolve([current, selection('reasoning_effort', 'high')]);
    await refresh;
    reply.resolve(previous);
    await request;
    assert.deepEqual(providerOptions(controller.getState(), providerId, modelId), [current]);
    await controller.save();
    change({ reasoningEffort: null });
    await controller.save();
    assert.equal(saved.length, 0);
    change({ modelId: 'model-small', reasoningEffort: 'high' });
    await controller.save();
    assert.equal(saved[0].modelId, 'model-small');
  }
});

test('only the selected model reuses fresh options and a failed refresh cannot validate a copy', async () => {
  const { controller, change, saved, discovery, original } = effortEditor();
  const { providerId, modelId } = original;
  const models = selection('model', modelId, 'model-small');
  const effort = selection('reasoning_effort', 'max');
  await controller.refresh();
  discovery.push([models, effort]);
  await controller.discover(providerId);
  assert.deepEqual(providerOptions(controller.getState(), providerId, modelId), [models, effort]);
  assert.deepEqual(providerOptions(controller.getState(), providerId, 'model-small'), [models]);
  controller.copy();
  change({ name: '新职位' });
  discovery.push(Promise.reject(new Error('offline')));
  await assert.rejects(controller.discover(providerId), /offline/u);
  await controller.save();
  assert.equal(saved.length, 0);
  discovery.push([models, effort]);
  await controller.discover(providerId);
  await controller.save();
  assert.equal(saved[0].reasoningEffort, 'max');
});

test('a superseded connection test cannot replace a newer result for the same revision', async () => {
  const provider = { id: 'deepseek-harness', revision: 1 };
  for (const latestSucceeded of [true, false]) {
    const first = Promise.withResolvers();
    const last = Promise.withResolvers();
    const requests = [first.promise, last.promise];
    const controller = new AdminController({ testConnection: () => requests.shift() });
    const old = controller.testConnection(provider);
    const current = controller.testConnection(provider);
    if (latestSucceeded) {
      last.resolve({ canResume: true });
      await current;
      first.reject(new Error('old'));
    } else {
      last.reject(new Error('new'));
      await assert.rejects(current, /new/u);
      first.resolve({ canResume: true });
    }
    await old;
    const status = providerDiagnostic(controller.getState(), provider);
    assert.equal(status.connection, latestSucceeded ? 'ready' : 'failed');
    if (!latestSucceeded) {
      assert.equal(status.message, 'new');
    }
  }
});

test('a decision on an older conflict revision cannot resolve a new one', async () => {
  const first = member('甲');
  let current = catalog([first]);
  const controller = new AdminController({ catalog: async () => current });
  await controller.refresh();
  controller.changeMember({ ...controller.getState().editor.draft, instructions: '本地' });
  current = catalog([{ ...first, revision: 2, description: '远端' }]);
  await controller.refresh();
  controller.compareConflict();
  await controller.refresh();
  assert.ok(!controller.getState().dialog.refreshed);
  current = catalog([{ ...first, revision: 3, instructions: '第三版' }]);
  await controller.refresh();
  controller.resolveConflict(true, 2);
  controller.resolveConflict(false, 2);
  assert.equal(controller.getState().conflict?.latest.base.revision, 3);
  assert.equal(controller.getState().dialog.refreshed, true);
  controller.resolveConflict(true, 3);
  assert.equal(controller.getState().editor.base.revision, 3);
  assert.equal(controller.getState().editor.draft.instructions, '本地');
});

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

test('an unchanged catalog preserves the editor state and does not notify the view', async () => {
  const first = member('甲');
  let current = catalog([first]);
  const controller = new AdminController({ catalog: async () => structuredClone(current) });
  await controller.refresh();
  controller.editIdentity();
  const editing = controller.getState().editor;
  let notifications = 0;
  controller.subscribe(() => notifications++);
  await controller.refresh();
  assert.equal(notifications, 0);
  assert.equal(controller.getState().editor, editing);

  current = catalog([{ ...first, instructions: '新职责', revision: 2 }]);
  await controller.refresh();
  const updated = controller.getState().editor;
  assert.equal(updated.key, editing.key);
  assert.equal(updated.editingIdentity, true);
  assert.equal(updated.draft.instructions, '新职责');
});

test('a background read recovers from a transient error without clearing a save failure', async () => {
  const first = member('甲');
  let failed = false;
  const controller = new AdminController({
    catalog: async () => {
      if (failed) {
        throw new Error('离线');
      }

      return catalog([first]);
    },
    saveMember: async () => {
      throw new Error('保存失败');
    },
  });
  await controller.refresh();
  failed = true;
  await controller.refresh();
  assert.equal(controller.getState().error, '离线');
  failed = false;
  await controller.refresh();
  assert.equal(controller.getState().error, undefined);

  controller.changeMember({ ...controller.getState().editor.draft, instructions: '草稿' });
  failed = true;
  await controller.save();
  assert.equal(controller.getState().error, '保存失败');
  failed = false;
  await controller.refresh();
  assert.equal(controller.getState().error, '保存失败');
});

test('deletion confirmation reflects new references with an unchanged member revision', async () => {
  const first = member('甲');
  let current = catalog([first]);
  const controller = new AdminController({ catalog: async () => current });
  await controller.refresh();
  controller.requestDelete();
  current = catalog([{ ...first, references: { bindings: 1, tasks: 1 } }]);
  await controller.refresh();
  assert.equal(controller.getState().dialog.editor.base.references.tasks, 1);
  assert.equal(controller.getState().editor.base.references.tasks, 1);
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

test('keeping my changes rebases the complete model configuration and merges independent fields', async () => {
  const original = member('甲');
  const providerId = '00000000-0000-4000-8000-000000000101';
  const mine = { modelId: 'model-large', reasoningEffort: 'max' };
  const other = { providerId, modelId: 'model-large', reasoningEffort: null };
  const scenarios = [
    { local: mine, latest: other, expected: mine },
    { local: { reasoningEffort: 'high' }, latest: other, expected: { reasoningEffort: 'high' } },
    { local: { name: '新名称' }, latest: other, expected: other },
    { local: mine, latest: {}, expected: mine },
    { local: other, latest: other, expected: other },
  ];

  for (const { local, latest, expected } of scenarios) {
    let current = catalog([original]);
    const controller = new AdminController({ catalog: async () => current });
    await controller.refresh();
    controller.changeMember({
      ...controller.getState().editor.draft,
      ...local,
      instructions: '我的职责',
    });
    const related = { bindings: 2, tasks: 3 };
    const newest = {
      ...original,
      ...latest,
      description: '最新简介',
      avatar: 'rabbit',
      revision: 2,
      references: related,
    };
    current = catalog([newest]);
    await controller.refresh();
    assert.equal(controller.getState().conflict.latest.base.revision, 2);
    controller.compareConflict();
    controller.resolveConflict(true, newest.revision);
    const rebased = controller.getState().editor;
    const fullCombination = { ...original, ...expected };
    assert.equal(rebased.draft.providerId, fullCombination.providerId);
    assert.equal(rebased.draft.modelId, fullCombination.modelId);
    assert.equal(rebased.draft.reasoningEffort, fullCombination.reasoningEffort);
    assert.equal(rebased.draft.name, local.name ?? original.name);
    assert.equal(rebased.draft.instructions, '我的职责');
    assert.equal(rebased.draft.description, '最新简介');
    assert.equal(rebased.draft.avatar, 'rabbit');
    assert.deepEqual(rebased.base, newest);
    assert.equal(controller.getState().conflict, undefined);
  }
});

test('adopting the latest configuration keeps its complete model configuration and discards local edits', async () => {
  const original = member('甲');
  let current = catalog([original]);
  const controller = new AdminController({ catalog: async () => current });
  await controller.refresh();
  controller.changeMember({
    ...controller.getState().editor.draft,
    modelId: 'model-large',
    reasoningEffort: 'max',
    instructions: '我的职责',
  });
  const latest = {
    ...original,
    providerId: '00000000-0000-4000-8000-000000000101',
    modelId: 'model-large',
    reasoningEffort: null,
    description: '最新简介',
    revision: 2,
  };
  current = catalog([latest]);
  await controller.refresh();
  controller.compareConflict();
  controller.resolveConflict(false, latest.revision);
  const editor = controller.getState().editor;
  assert.equal(editor.draft.providerId, latest.providerId);
  assert.equal(editor.draft.modelId, latest.modelId);
  assert.equal(editor.draft.reasoningEffort, latest.reasoningEffort);
  assert.equal(editor.draft.description, latest.description);
  assert.equal(editor.draft.instructions, original.instructions);
  assert.deepEqual(editor.draft, editor.initial);
  assert.deepEqual(editor.base, latest);
  assert.equal(controller.getState().conflict, undefined);
});

function task(order, status = 'running') {
  return {
    id: String(order).padStart(4, '0'),
    status,
    tasks: [{ id: String(order).padStart(4, '0'), status, revision: 1 }],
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
    async groups({ status, limit, after, offset }) {
      requests.push({ status, limit, after, offset });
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

  return { controller, rows, requests };
}

test('history pagination retains distinct task IDs when a newer task arrives between pages', async () => {
  const { controller, rows, requests } = historyFixture(21);
  await controller.refresh();
  controller.openHistory();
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
  const { controller, rows } = historyFixture(21);
  await controller.refresh();
  controller.openHistory();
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
  const { controller, rows, requests } = historyFixture(125);
  await controller.refresh();
  controller.openHistory();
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

test('background history and detail refresh preserves settled rows, selection and the last known detail', async () => {
  const currentMember = member('甲');
  let row = task(1, 'running');
  let details = 0;
  let notifications = 0;
  let historyRead = Promise.resolve({ items: [row], hasMore: false });
  const controller = new AdminController({
    catalog: async () => catalog([currentMember]),
    groups: async ({ groupId }) =>
      groupId ? { items: groupId === row.id ? [row] : [], hasMore: false } : historyRead,
    detail: async () => {
      details++;
      return { ...row, finishedAt: row.status === 'accepted' ? 2 : null };
    },
  });
  await controller.refresh();
  controller.openHistory();
  await nextTurn();
  await controller.openDetail(row.id);
  const initialState = controller.getState();
  controller.subscribe(() => notifications++);
  await controller.refresh();
  assert.equal(details, 1);
  assert.equal(notifications, 0);
  assert.equal(controller.getState(), initialState);

  const response = Promise.withResolvers();
  row = {
    ...row,
    revision: 2,
    status: 'accepted',
    tasks: [{ id: row.id, revision: 2, status: 'accepted' }],
  };
  historyRead = response.promise;
  const refreshing = controller.refresh();
  await nextTurn();
  assert.equal(controller.getState(), initialState);
  response.resolve({ items: [row], hasMore: false });
  await refreshing;
  assert.equal(details, 2);
  assert.equal(controller.getState().history.detail.status, 'accepted');
  assert.equal(controller.getState().history.detailId, row.id);
  assert.equal(controller.getState().history.items[0].status, 'accepted');

  historyRead = Promise.resolve({ items: [task(2)], hasMore: true });
  await controller.refresh();
  assert.equal(details, 2);
  assert.equal(controller.getState().history.detail.status, 'accepted');
});

test('an active task keeps its batch current after leaving the status filter and can return to the directory', async () => {
  let row = task(2, 'running');
  const other = task(1, 'running');
  const requests = [];
  const controller = new AdminController({
    catalog: async () => catalog([]),
    groups: async (filter) => {
      requests.push(filter);
      const items = [row, other].filter((group) =>
        filter.groupId
          ? group.id === filter.groupId
          : !filter.status || group.status === filter.status,
      );

      return { items, hasMore: false };
    },
    detail: async () => ({ ...row, finishedAt: row.status === 'accepted' ? 2 : null }),
  });
  await controller.refresh();
  controller.openHistory();
  await nextTurn();
  await controller.loadHistory('running');
  assert.equal(controller.getState().showPane, false);
  await controller.openDetail(row.id);
  assert.equal(controller.getState().showPane, true);

  row = {
    ...row,
    revision: 2,
    status: 'accepted',
    tasks: [{ id: row.id, revision: 2, status: 'accepted' }],
  };
  await controller.refresh();
  assert.deepEqual(requests.at(-1), { groupId: row.id, limit: 1 });
  assert.deepEqual(controller.getState().history.items, [other]);
  assert.equal(controller.getState().history.detail.status, 'accepted');
  controller.closeDetail();
  assert.deepEqual(controller.getState().history.selected, row);
  assert.equal(controller.getState().showPane, true);
  controller.showTaskDirectory();
  assert.equal(controller.getState().showPane, false);
  assert.equal(controller.getState().history.selected.id, other.id);
  assert.equal(controller.getState().history.filter, 'running');
});

test('an active batch survives an empty directory even when no member detail is open', async () => {
  let row = task(1);
  const controller = new AdminController({
    catalog: async () => catalog([]),
    groups: async ({ status, groupId }) => ({
      items: groupId || !status || status === row.status ? [row] : [],
      hasMore: false,
    }),
  });
  await controller.refresh();
  controller.openHistory();
  await nextTurn();
  await controller.loadHistory('running');
  controller.selectGroup(controller.getState().history.items[0]);
  row = { ...row, status: 'accepted', tasks: [{ id: row.id, status: 'accepted', revision: 2 }] };
  await controller.refresh();
  assert.deepEqual(controller.getState().history.items, []);
  assert.deepEqual(controller.getState().history.selected, row);
  assert.equal(controller.getState().showPane, true);
  controller.showTaskDirectory();
  assert.equal(controller.getState().showPane, false);
  assert.equal(controller.getState().history.selected, undefined);
});

test('a failed active batch read can be retried and cannot replace a later selection', async () => {
  const first = task(2);
  const second = task(1);
  const updated = {
    ...first,
    status: 'accepted',
    tasks: [{ id: first.id, status: 'accepted', revision: 2 }],
  };
  let rows = [first, second];
  let readExact = async () => ({ items: [updated], hasMore: false });
  const controller = new AdminController({
    catalog: async () => catalog([]),
    groups: async ({ groupId }) => (groupId ? readExact() : { items: rows, hasMore: false }),
  });
  await controller.refresh();
  controller.openHistory();
  await nextTurn();
  controller.selectGroup(first);
  rows = [second];
  readExact = async () => {
    throw new Error('批次读取失败');
  };
  await controller.refresh();
  assert.equal(controller.getState().history.groupError, '批次读取失败');
  assert.deepEqual(controller.getState().history.selected, first);

  readExact = async () => ({ items: [updated], hasMore: false });
  await controller.refresh();
  assert.equal(controller.getState().history.groupError, undefined);
  assert.deepEqual(controller.getState().history.selected, updated);

  const delayed = Promise.withResolvers();
  readExact = () => delayed.promise;
  const refreshing = controller.refresh();
  await nextTurn();
  controller.selectGroup(second);
  delayed.resolve({ items: [updated], hasMore: false });
  await refreshing;
  assert.deepEqual(controller.getState().history.selected, second);
});

test('catalog failures survive entering the task directory and clear after a successful retry', async () => {
  let unavailable = false;
  const controller = new AdminController({
    catalog: async () => {
      if (unavailable) {
        throw new Error('目录暂时无法连接');
      }

      return catalog([]);
    },
    groups: async () => ({ items: [task(1)], hasMore: false }),
  });
  await controller.refresh();
  unavailable = true;
  await controller.refresh();
  controller.openHistory();
  await nextTurn();
  assert.equal(controller.getState().error, '目录暂时无法连接');
  assert.equal(controller.getState().history.items.length, 1);
  unavailable = false;
  await controller.refresh();
  assert.equal(controller.getState().error, undefined);
});

test('a slow background history read cannot overwrite a new filter or replace explicit detail reads', async () => {
  const currentMember = member('甲');
  const first = task(1);
  const second = task(2, 'accepted');
  const older = Promise.withResolvers();
  const firstDetail = Promise.withResolvers();
  const requests = [];
  let historyAttempts = 0;
  const controller = new AdminController({
    catalog: async () => catalog([currentMember]),
    groups: async () => {
      historyAttempts++;
      if (historyAttempts === 2) {
        return older.promise;
      }

      return { items: historyAttempts === 1 ? [first, second] : [second], hasMore: false };
    },
    detail: async (id) => {
      requests.push(id);
      return id === first.id ? firstDetail.promise : { ...second, finishedAt: 2 };
    },
  });
  await controller.refresh();
  controller.openHistory();
  await nextTurn();
  const refreshing = controller.refresh();
  await nextTurn();
  const opening = controller.openDetail(first.id);
  await controller.loadHistory('accepted');
  await controller.openDetail(second.id);
  older.resolve({ items: [first], hasMore: false });
  await refreshing;
  firstDetail.resolve({ ...first, finishedAt: null });
  await opening;
  assert.deepEqual(requests, [first.id, second.id]);
  assert.equal(controller.getState().history.filter, 'accepted');
  assert.deepEqual(controller.getState().history.items, [second]);
  assert.equal(controller.getState().history.detail.id, second.id);
});
