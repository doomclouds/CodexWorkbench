import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { parseRequest } from '../../../src/contracts/task.ts';
import { initialTask, transition } from '../../../src/core/tasks/lifecycle.ts';
import { createConfigurationStore } from '../../../src/storage/configuration/store.ts';
import { createTaskStore } from '../../../src/storage/tasks/store.ts';
import { memberInput } from '../../support/member.mjs';

const ids = ['a', 'b', 'c', JSON.stringify(['渠道', '模型 / "d"']), 'e'];

function options(modelIds, selection = modelIds[0], efforts) {
  return [
    {
      id: 'model',
      currentValue: selection,
      choices: modelIds.map((value) => ({ value, name: 'Model ' + value, group: 'Channel A' })),
    },
    ...(efforts === undefined
      ? []
      : [
          {
            id: 'reasoning_effort',
            currentValue: efforts[0].value,
            choices: efforts,
          },
        ]),
  ];
}

function setup(t) {
  const directory = mkdtempSync(join(tmpdir(), 'teams-provider-state-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const store = createConfigurationStore(directory);
  const provider = store.getProvider('deepseek-harness');
  return { directory, store, provider };
}

test('persists fresh and historical directory entries across partial refreshes and failures', (t) => {
  const { directory, store, provider } = setup(t);
  const member = store.createMember(
    memberInput('Configured', { modelId: ids[3], reasoningEffort: 'high' }),
  );
  const initialOptions = options(ids);
  const reopened = createConfigurationStore(directory);
  store.recordProbe(provider, {
    at: 100,
    status: 'ready',
    discovery: true,
    options: initialOptions,
  });
  assert.deepEqual(reopened.providerState(provider), {
    status: 'ready',
    checkedAt: 100,
    lastSuccessAt: 100,
    attemptedAt: 100,
    refreshedAt: 100,
    completeAt: 100,
    models: initialOptions[0].choices.map(({ value, name, group }) => ({
      id: value,
      name,
      channel: group,
      confirmed: true,
    })),
  });

  store.recordProbe(provider, {
    at: 200,
    status: 'ready',
    discovery: true,
    options: options(ids.slice(0, 3)),
  });
  const partial = reopened.providerState(provider);
  assert.deepEqual(
    partial.models.map(({ id, confirmed }) => [id, confirmed]),
    ids.map((id, index) => [id, index < 3]),
  );
  assert.equal(partial.refreshedAt, 200);
  assert.equal(partial.completeAt, 100);
  assert.equal(store.catalog({ projectId: 'project' }).members[0].modelName, 'Model ' + ids[3]);

  reopened.recordProbe(provider, { at: 300, status: 'failed', discovery: true });
  assert.deepEqual(store.providerState(provider), {
    ...partial,
    status: 'failed',
    checkedAt: 300,
    attemptedAt: 300,
  });
  store.recordProbe(provider, {
    at: 400,
    status: 'ready',
    discovery: true,
    options: initialOptions,
  });
  const recovered = reopened.providerState(provider);
  assert.equal(recovered.completeAt, 400);
  assert.ok(recovered.models.every(({ confirmed }) => confirmed));
  assert.deepEqual(store.getMember(member.id), member);
  assert.equal(store.catalog().providers[0].service, undefined);
  assert.deepEqual(store.catalog({ projectId: 'project' }).providers[0].service, recovered);

  store.recordProbe(provider, { at: 500, status: 'ready', discovery: true, options: [] });
  const empty = reopened.providerState(provider);
  assert.equal(empty.refreshedAt, 500);
  assert.equal(empty.completeAt, 400);
  assert.deepEqual(
    empty.models.map(({ id, confirmed }) => [id, confirmed]),
    ids.map((id) => [id, false]),
  );
});

test('a refreshed DSH channel retires unused models and preserves the last success on failure', (t) => {
  const { directory, store, provider } = setup(t);
  const official = (name) => JSON.stringify(['deepseek-official', name]);
  const old = official('deepseek-v4-flash');
  const active = [official('deepseek-flash'), official('deepseek-v4-pro')];
  const refresh = (at, models) =>
    store.recordProbe(provider, { at, status: 'ready', discovery: true, options: options(models) });
  const member = store.createMember(memberInput('Member', { modelId: active[0] }));
  refresh(100, [old]);
  refresh(200, active);
  const reopen = createConfigurationStore(directory);
  const state = () => reopen.catalog({}).providers[0].service;
  assert.deepEqual(
    state().models.map((m) => m.id),
    active,
  );
  assert.equal(state().completeAt, 200);
  store.recordProbe(provider, { at: 300, status: 'failed', discovery: true });
  refresh(150, [old]);
  assert.equal(state().status, 'failed');
  assert.equal(state().completeAt, 200);
  assert.deepEqual(
    state().models.map((m) => m.id),
    active,
  );
  assert.deepEqual(reopen.getMember(member.id), member);
  refresh(400, [old, ...active]);
  assert.equal(state().models.find((model) => model.id === old).confirmed, true);
});

test('an upgraded cache keeps a missing DSH model only while a member references it', (t) => {
  const { directory, store, provider } = setup(t);
  const old = JSON.stringify(['deepseek-official', 'old']);
  const active = JSON.stringify(['deepseek-official', 'new']);
  const other = JSON.stringify(['gateway', 'old']);
  const saved = store.createMember(memberInput('Disabled', { modelId: old, enabled: false }));
  store.recordProbe(provider, {
    at: 100,
    status: 'ready',
    discovery: true,
    options: options([old, active, other]),
  });
  const db = new DatabaseSync(join(directory, 'model-names.sqlite'));
  const state = JSON.parse(db.prepare('SELECT state_json FROM provider_state').get().state_json);
  state.models[0].confirmed = false;
  state.refreshedAt = 200;
  db.prepare('UPDATE provider_state SET state_json=?').run(JSON.stringify(state));
  db.close();
  const reader = createConfigurationStore(directory);
  const catalog = () => reader.catalog({}).providers[0].service;
  assert.equal(catalog().completeAt, 200);
  assert.equal(catalog().models.find((m) => m.id === old).confirmed, false);
  assert.deepEqual(reader.getMember(saved.id), saved);
  store.deleteMember(saved.id, saved.revision);
  assert.deepEqual(
    catalog().models.map((m) => m.id),
    [active, other],
  );
  store.recordProbe(provider, {
    at: 300,
    status: 'ready',
    discovery: true,
    options: options([active]),
  });
  assert.deepEqual(
    catalog().models.map((m) => [m.id, m.confirmed]),
    [
      [active, true],
      [other, false],
    ],
  );
  assert.equal(catalog().completeAt, 200);
});

test('excludes retired DSH account models from live directories and complete observations', (t) => {
  const retired = JSON.stringify(['deepseek-account', 'deepseek-chat']);
  const unseen = JSON.stringify(['deepseek-account', 'deepseek-reasoner']);
  const api = JSON.stringify(['deepseek-official', 'deepseek-chat']);
  const other = JSON.stringify(['other-channel', 'other-model']);
  const name = 'Historical Account Model';
  const efforts = [{ value: 'high', name: 'High' }];

  for (const legacy of [false, true]) {
    const { directory, store, provider } = setup(t);
    const { id: memberId } = store.createMember(memberInput('Historical', { modelId: api }));
    const configuration = new DatabaseSync(join(directory, 'bindings.sqlite'));
    configuration.prepare('UPDATE members SET model_id = ? WHERE id = ?').run(retired, memberId);
    configuration.close();
    const member = store.getMember(memberId);
    assert.equal(member.modelId, retired);
    store.recordProbe(provider, {
      at: 100,
      status: 'ready',
      discovery: true,
      options: options([api, other]),
    });
    const path = join(directory, 'model-names.sqlite');
    const database = new DatabaseSync(path);
    const cached = database.prepare('SELECT * FROM provider_state').get();
    const initial = JSON.parse(cached.state_json);
    initial.models.push({ id: retired, name, confirmed: !legacy, efforts });
    database
      .prepare('UPDATE provider_state SET state_json = ?, first_seen_json = ?')
      .run(
        JSON.stringify(initial),
        legacy ? null : JSON.stringify([...JSON.parse(cached.first_seen_json), [retired, 100]]),
      );
    database.close();
    const before = readFileSync(path);

    const catalog = store.catalog({});
    assert.deepEqual(
      catalog.providers[0].service.models.map(({ id }) => id),
      [api, other],
    );
    assert.equal(catalog.members[0].modelName, undefined);
    assert.deepEqual(readFileSync(path), before);

    store.recordProbe(provider, {
      at: 200,
      status: 'ready',
      discovery: true,
      options: options([api, retired, unseen], unseen, efforts),
    });
    const partial = store.providerState(provider);
    assert.equal(partial.refreshedAt, 200);
    assert.equal(partial.completeAt, 100);
    assert.deepEqual(
      partial.models.map(({ id, confirmed }) => [id, confirmed]),
      [
        [api, true],
        [other, false],
      ],
    );

    store.recordProbe(provider, {
      at: 300,
      status: 'ready',
      discovery: true,
      options: options([api, other]),
    });
    store.recordProbe(provider, {
      at: 250,
      status: 'ready',
      discovery: false,
      modelId: unseen,
      options: options([unseen], unseen, efforts),
    });
    const recovered = createConfigurationStore(directory).providerState(provider);
    assert.equal(recovered.completeAt, 300);
    assert.deepEqual(
      recovered.models.map(({ id, confirmed }) => [id, confirmed]),
      [
        [api, true],
        [other, true],
      ],
    );
    assert.equal(store.catalog({}).members[0].modelName, undefined);
    assert.deepEqual(store.getMember(member.id), member);

    const reopened = new DatabaseSync(path, { readOnly: true });
    const {
      first_seen_json: firstSeen,
      state_json: saved,
      effort_times_json: times,
    } = reopened
      .prepare('SELECT first_seen_json, state_json, effort_times_json FROM provider_state')
      .get();
    reopened.close();
    assert.doesNotMatch(saved + times, /deepseek-account/u);
    assert.deepEqual(
      JSON.parse(firstSeen).map(([id]) => id),
      [api, other],
    );
  }
});

test('treats account-shaped model IDs from generic ACP as ordinary models', (t) => {
  const { directory, store, provider } = setup(t);
  const acp = store.createProvider({
    kind: 'acp',
    name: 'Generic ACP',
    enabled: true,
    settings: { ...provider.settings, entryPath: join(directory, 'adapter') },
  });
  const account = JSON.stringify(['deepseek-account', 'generic-model']);
  const choices = ['a', account];
  const efforts = [{ value: 'high', name: 'High' }];
  store.recordProbe(acp, { at: 100, status: 'ready', discovery: true, options: options(choices) });
  store.recordProbe(acp, {
    at: 200,
    status: 'ready',
    discovery: true,
    options: options(['a']),
  });
  assert.equal(store.providerState(acp).completeAt, 100);
  assert.equal(store.providerState(acp).models.find(({ id }) => id === account).confirmed, false);
  store.recordProbe(acp, {
    at: 300,
    status: 'ready',
    discovery: true,
    options: options(choices, account, efforts),
  });
  assert.equal(store.providerState(acp).completeAt, 300);
  assert.deepEqual(
    store.providerState(acp).models.find(({ id }) => id === account).efforts,
    efforts,
  );
});

test('caches each model’s effort choices independently and ignores stale probe results', (t) => {
  const { store, provider } = setup(t);
  const low = [{ value: 'low', name: 'Low' }];
  const high = [{ value: 'high', name: 'High' }];
  store.recordProbe(provider, {
    at: 100,
    status: 'ready',
    discovery: true,
    options: options(ids, ids[0], low),
  });
  store.recordProbe(provider, {
    at: 250,
    status: 'ready',
    discovery: false,
    modelId: ids[1],
    options: options([ids[1]], ids[1], high),
  });
  store.recordProbe(provider, {
    at: 200,
    status: 'ready',
    discovery: false,
    modelId: ids[1],
    options: options([ids[1]], ids[1], low),
  });
  store.recordProbe(provider, {
    at: 300,
    status: 'ready',
    discovery: false,
    modelId: ids[1],
    options: options([ids[1]]),
  });
  store.recordProbe(provider, { at: 275, status: 'auth', discovery: false });
  const state = store.providerState(provider);
  assert.equal(state.status, 'ready');
  assert.equal(state.checkedAt, 300);
  assert.equal(state.refreshedAt, 100);
  assert.equal(state.attemptedAt, 100);
  assert.deepEqual(
    state.models.map(({ id, efforts, confirmed }) => [id, efforts, confirmed]),
    [[ids[0], low, true], [ids[1], high, true], ...ids.slice(2).map((id) => [id, undefined, true])],
  );
  assert.deepEqual(
    state.models.map(({ effortsAt }) => effortsAt),
    [100, 250, undefined, undefined, undefined],
  );
});

test('keeps historical models from a late discovery without changing newer confirmations', (t) => {
  const { store, provider } = setup(t);
  store.recordProbe(provider, {
    at: 200,
    status: 'ready',
    discovery: true,
    options: options(ids.slice(0, 3)),
  });
  store.recordProbe(provider, { at: 300, status: 'auth', discovery: true });
  store.recordProbe(provider, { at: 100, status: 'ready', discovery: true, options: options(ids) });
  const state = store.providerState(provider);
  assert.equal(state.status, 'auth');
  assert.equal(state.checkedAt, 300);
  assert.equal(state.attemptedAt, 300);
  assert.equal(state.lastSuccessAt, 200);
  assert.equal(state.refreshedAt, 200);
  assert.equal(state.completeAt, 100);
  assert.deepEqual(
    state.models.map(({ id, confirmed }) => [id, confirmed]),
    ids.map((id, index) => [id, index < 3]),
  );
});

test('finds the same complete directory time in either observation order', (t) => {
  const observations = [
    { at: 100, choices: ['a', 'b'] },
    { at: 200, choices: ['b', 'c'] },
  ];

  for (const order of [observations, observations.toReversed()]) {
    const { directory, store, provider } = setup(t);
    for (const { at, choices } of order) {
      createConfigurationStore(directory).recordProbe(provider, {
        at,
        status: 'ready',
        discovery: true,
        options: options(choices),
      });
    }
    const state = store.providerState(provider);
    assert.equal(state.refreshedAt, 200);
    assert.equal(state.completeAt, 100);
    assert.deepEqual(
      state.models
        .map(({ id, confirmed }) => [id, confirmed])
        .sort(([left], [right]) => left.localeCompare(right)),
      [
        ['a', false],
        ['b', true],
        ['c', true],
      ],
    );
  }
});

test('retains valid complete observations when later evidence moves a model first-seen time', (t) => {
  const observations = [
    { at: 100, choices: ['a', 'b'] },
    { at: 125, choices: ['a', 'b'] },
    { at: 140, choices: ['b', 'c'] },
    { at: 150, choices: ['a', 'b'] },
    { at: 160, choices: ['b'] },
    { at: 170, choices: [] },
  ];

  for (const order of [
    observations,
    observations.toReversed(),
    [0, 1, 3, 4, 5, 2].map((index) => observations[index]),
  ]) {
    const { directory, store, provider } = setup(t);
    for (const { at, choices } of order) {
      createConfigurationStore(directory).recordProbe(provider, {
        at,
        status: 'ready',
        discovery: true,
        options: options(choices),
      });
    }
    const state = store.providerState(provider);
    assert.equal(state.completeAt, 125);
    assert.equal(state.refreshedAt, 170);
    assert.ok(state.models.every(({ confirmed }) => !confirmed));

    store.recordProbe(provider, {
      at: 180,
      status: 'ready',
      discovery: true,
      options: options(['a', 'b', 'c', 'd']),
    });
    store.recordProbe(provider, {
      at: 175,
      status: 'ready',
      discovery: true,
      options: options(['c', 'd']),
    });
    assert.equal(store.providerState(provider).completeAt, 180);
  }
});

test('accounts for a model first observed by a targeted effort probe', (t) => {
  const efforts = [{ value: 'high', name: 'High' }];
  const observations = [
    { at: 100, status: 'ready', discovery: true, options: options(['a']) },
    {
      at: 150,
      status: 'ready',
      discovery: false,
      modelId: 'b',
      options: options(['b'], 'b', efforts),
    },
    { at: 200, status: 'ready', discovery: true, options: options(['a']) },
  ];

  for (const order of [observations, observations.toReversed()]) {
    const { store, provider } = setup(t);
    for (const probe of order) {
      store.recordProbe(provider, probe);
    }
    const state = store.providerState(provider);
    assert.equal(state.completeAt, 100);
    assert.equal(state.models.find(({ id }) => id === 'b').effortsAt, 150);
  }
});

test('preserves existing cache times and effort evidence when adding observation history', (t) => {
  const { directory, store, provider } = setup(t);
  const database = new DatabaseSync(join(directory, 'model-names.sqlite'));
  const efforts = [{ value: 'high', name: 'High' }];
  database.exec(`
    CREATE TABLE provider_state (
      provider_id TEXT NOT NULL,
      provider_revision INTEGER NOT NULL,
      state_json TEXT NOT NULL CHECK (json_valid(state_json)),
      effort_times_json TEXT NOT NULL CHECK (json_valid(effort_times_json)),
      PRIMARY KEY (provider_id, provider_revision)
    ) STRICT;
  `);
  database.prepare('INSERT INTO provider_state VALUES (?, ?, ?, ?)').run(
    provider.id,
    provider.revision,
    JSON.stringify({
      refreshedAt: 200,
      completeAt: 100,
      models: [
        { id: 'a', name: 'Model a', confirmed: true, efforts },
        { id: 'b', name: 'Model b', confirmed: false },
      ],
    }),
    JSON.stringify([['a', 100]]),
  );
  database.close();
  assert.equal(store.providerState(provider).models[0].effortsAt, 100);
  store.recordProbe(provider, {
    at: 300,
    status: 'ready',
    discovery: true,
    options: options(['a']),
  });
  const partial = store.providerState(provider);
  assert.equal(partial.refreshedAt, 300);
  assert.equal(partial.completeAt, 100);
  assert.equal(partial.models[0].effortsAt, 100);
  store.recordProbe(provider, {
    at: 400,
    status: 'ready',
    discovery: true,
    options: options(['a', 'b']),
  });
  assert.equal(store.providerState(provider).completeAt, 400);
});

test('isolates saved models by provider revision', (t) => {
  const { store, provider } = setup(t);
  const member = store.createMember(memberInput('Configured', { modelId: ids[0] }));
  store.recordProbe(provider, { at: 100, status: 'ready', discovery: true, options: options(ids) });
  assert.equal(store.catalog({}).members[0].modelName, 'Model ' + ids[0]);
  assert.equal(store.providerState(provider).models.length, 5);
  const updated = store.updateProvider(provider.id, provider.revision, (current) => ({
    name: 'New revision',
    enabled: current.enabled,
    settings: current.settings,
  }));
  store.recordProbe(provider, { at: 200, status: 'failed', discovery: true });
  assert.equal(store.providerState(updated), undefined);
  assert.equal(store.providerState(provider), undefined);
  assert.equal(store.catalog({}).members[0].modelName, undefined);
  assert.deepEqual(store.getMember(member.id), member);
});

test(
  'concurrent processes merge their directory observations without overwriting newer probe state',
  { timeout: 15000 },
  async (t) => {
    const { directory, store, provider } = setup(t);
    const moduleUrl = new URL('../../../src/storage/configuration/store.ts', import.meta.url).href;
    const script = `
    import { createConfigurationStore } from ${JSON.stringify(moduleUrl)};
    const [directory, probe] = process.argv.slice(1);
    const store = createConfigurationStore(directory);
    store.recordProbe(store.getProvider('deepseek-harness'), JSON.parse(probe));
  `;
    const run = promisify(execFile);
    const runProbe = (directory, probe) =>
      run(
        process.execPath,
        ['--input-type=module', '-e', script, directory, JSON.stringify(probe)],
        { timeout: 10000 },
      );
    await Promise.all(
      [
        { at: 100, status: 'ready', discovery: true, options: options(ids) },
        { at: 200, status: 'ready', discovery: true, options: options(ids.slice(0, 3)) },
      ].map((probe) => runProbe(directory, probe)),
    );
    const state = store.providerState(provider);
    assert.equal(state.checkedAt, 200);
    assert.equal(state.refreshedAt, 200);
    assert.equal(state.completeAt, 100);
    assert.deepEqual(
      state.models.map(({ id, confirmed }) => [id, confirmed]),
      ids.map((id, index) => [id, index < 3]),
    );

    const overlap = setup(t);
    await runProbe(overlap.directory, {
      at: 200,
      status: 'ready',
      discovery: true,
      options: options(['b', 'c']),
    });
    await runProbe(overlap.directory, {
      at: 100,
      status: 'ready',
      discovery: true,
      options: options(['a', 'b']),
    });
    const reordered = overlap.store.providerState(overlap.provider);
    assert.equal(reordered.checkedAt, 200);
    assert.equal(reordered.refreshedAt, 200);
    assert.equal(reordered.completeAt, 100);
    assert.equal(reordered.models.find(({ id }) => id === 'a').confirmed, false);
  },
);

function addTask(directory, member, provider, id, changes) {
  const project = 'private project';
  const tasks = createTaskStore(directory, project);
  const task = initialTask(
    id,
    project,
    parseRequest({
      requestId: id,
      memberId: member.id,
      title: 'Private title',
      objective: 'Private objective',
      instructions: 'Private instructions',
      scope: { access: 'read-only', paths: [] },
      acceptanceCriteria: [{ id: 'one', description: 'Verify' }],
    }),
    {},
  );
  tasks.create(task, () => {});
  tasks.change(id, (current) => {
    const result = transition(current, 'running', 'preparing', 'Prepare');
    result.state.providerId = provider.id;
    result.state.snapshot = {
      memberName: member.name,
      memberAvatar: member.avatar,
      memberRevision: member.revision,
      memberInstructions: member.instructions,
      providerName: provider.name,
      providerRevision: provider.revision,
      modelId: member.modelId,
      reasoningEffort: member.reasoningEffort,
      actualModelId: member.modelId,
      actualModelName: 'Model',
      actualReasoningEffort: null,
    };

    return result;
  });
  tasks.change(id, (current) => {
    const result = transition(current, changes.status, 'finished', 'Finish');
    Object.assign(result.state, changes);
    if (changes.status === 'submitted') {
      result.delivery = {
        content: 'Private delivery',
        summary: null,
        artifacts: [],
        evidence: [],
        limitations: [],
        submittedAt: changes.submittedAt,
      };
    }
    return result;
  });
}

test('derives health from newer real task evidence across projects without leaking task details', (t) => {
  const { directory, store, provider } = setup(t);
  const member = store.createMember(memberInput());
  const failure = { status: 'failed', errorCode: 'provider_disconnected', finishedAt: 200 };
  addTask(directory, member, provider, 'disconnect', failure);
  assert.deepEqual(store.providerState(provider), { status: 'failed', checkedAt: 200, models: [] });
  store.recordProbe(provider, { at: 300, status: 'ready', discovery: false });
  assert.equal(store.providerState(provider).status, 'ready');

  addTask(directory, member, provider, 'success', {
    status: 'submitted',
    stopReason: 'end_turn',
    dispatchStartedAt: 350,
    submittedAt: 400,
  });
  addTask(directory, member, provider, 'refusal', {
    ...failure,
    errorCode: 'provider_request_failed',
    finishedAt: 500,
  });
  addTask(directory, member, provider, 'cancel', {
    ...failure,
    status: 'interrupted',
    cancelRequestedAt: 500,
    finishedAt: 600,
  });
  addTask(directory, member, provider, 'deadline', {
    ...failure,
    errorCode: 'provider_timeout',
    finishedAt: 700,
  });
  assert.deepEqual(store.catalog({ projectId: 'another project' }).providers[0].service, {
    status: 'ready',
    checkedAt: 400,
    lastSuccessAt: 400,
    lastTaskAt: 400,
    models: [],
  });
  addTask(directory, member, provider, 'connection timeout', {
    ...failure,
    errorCode: 'provider_control_timeout',
    finishedAt: 800,
  });
  const newer = store.providerState(provider);
  assert.equal(newer.status, 'failed');
  assert.equal(newer.checkedAt, 800);
  assert.equal(newer.lastTaskAt, 400);
  addTask(directory, member, provider, 'auth', {
    ...failure,
    errorCode: 'provider_auth_required',
    finishedAt: 900,
  });
  assert.equal(store.providerState(provider).status, 'auth');
  assert.equal(store.providerState(provider).lastSuccessAt, 400);
  const updated = store.updateProvider(provider.id, provider.revision, (current) => ({
    name: 'New provider revision',
    enabled: current.enabled,
    settings: current.settings,
  }));
  assert.equal(store.providerState(updated), undefined);
});
