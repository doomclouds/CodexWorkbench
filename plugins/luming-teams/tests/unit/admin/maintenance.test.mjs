import assert from 'node:assert/strict';
import { test } from 'node:test';
import { maintenanceDue } from '../../../src/contracts/provider-state.ts';
import {
  AdminController,
  providerDiagnostic,
  providerOptions,
  selectionIssue,
} from '../../../src/app/admin/controller.ts';
import { memberInput } from '../../support/member.mjs';

function delayedDiscovery() {
  const member = { ...memberInput('样例'), id: 'm', revision: 1 };
  const provider = { id: member.providerId, revision: 1, enabled: true };
  const reply = Promise.withResolvers();
  let catalog;
  const controller = new AdminController({
    catalog: async () => catalog,
    discoverOptions: () => reply.promise,
  });
  async function observe(models, refreshedAt) {
    const service = { status: 'ready', models, refreshedAt, checkedAt: refreshedAt };
    catalog = { members: [member], providers: [{ ...provider, service }], projectName: 'P' };
    await controller.refresh();
  }
  const choices = (id) =>
    providerOptions(controller.getState(), provider.id, id).map((option) =>
      option.choices.map(({ value }) => value),
    );

  return { controller, reply, observe, choices, id: provider.id };
}

const first = { id: 'a', name: 'A', confirmed: true };
const next = { id: 'b', name: 'B', confirmed: true };
const previousOptions = [{ id: 'model', currentValue: 'a', choices: [{ name: 'A', value: 'a' }] }];

for (const failed of [true, false]) {
  test(
    'a delayed discovery cannot undo a newer catalog on ' + (failed ? 'failure' : 'success'),
    async () => {
      const { controller, reply, observe, choices, id } = delayedDiscovery();
      const now = Date.now();
      await observe([first], now - 300);
      const request = controller.discover(id);
      await observe([{ ...first, confirmed: false }, next], now - 100);
      assert.deepEqual(choices(), [['b']]);
      if (failed) {
        reply.reject(new Error('offline'));
        await assert.rejects(request, /offline/u);
      } else {
        reply.resolve({ options: previousOptions, observedAt: now - 200 });
        assert.equal(await request, undefined);
      }
      assert.deepEqual(choices(), [['b']]);
    },
  );
}

test('newer per-model efforts supersede a delayed response without refreshing the catalog', async () => {
  const { controller, reply, observe, choices, id } = delayedDiscovery();
  const now = Date.now();
  await observe([first], now - 300);
  const request = controller.discover(id, 'a');
  const efforts = [{ value: 'high', name: 'High' }];
  await observe([{ ...first, efforts, effortsAt: now - 100 }], now - 300);
  reply.resolve({
    observedAt: now - 200,
    options: [{ id: 'reasoning_effort', choices: [{ value: 'low', name: 'Low' }] }],
  });
  assert.equal(await request, undefined);
  assert.deepEqual(choices('a'), [['a'], ['high']]);
});

test('a successful discovery stays usable if the directory cache cannot be updated', async () => {
  const { controller, reply, observe, choices, id } = delayedDiscovery();
  await observe([next], Date.now() - 300);
  reply.resolve({ options: previousOptions, observedAt: Date.now() });
  await controller.discover(id);
  assert.deepEqual(choices(), [['a']]);
});

test('a single discovery covers both deadlines and a failed attempt inhibits a retry loop', () => {
  const now = 10 * 86400000;
  const state = { models: [], refreshedAt: now - 86400000 + 1, checkedAt: now - 1800000 + 1 };
  assert.equal(maintenanceDue(undefined, now), 'discover');
  assert.equal(maintenanceDue(state, now), undefined);
  assert.equal(maintenanceDue(state, now + 1), 'discover');
  assert.equal(maintenanceDue({ ...state, refreshedAt: now }, now + 1), 'test');
  assert.equal(maintenanceDue({ ...state, attemptedAt: now, checkedAt: now }, now + 1), undefined);
  assert.equal(
    maintenanceDue({ ...state, attemptedAt: now, checkedAt: now }, now + 1800000),
    'discover',
  );
});

test('a newer partial catalog in another panel invalidates old choices but allows an unrelated edit', async () => {
  const initial = {
    ...memberInput('测试'),
    id: 'm',
    revision: 1,
    references: { bindings: 0, tasks: 0 },
    reasoningEffort: 'high',
  };
  const model = {
    id: initial.modelId,
    name: 'Small',
    confirmed: true,
    efforts: [{ name: 'High', value: 'high' }],
  };
  let p = {
    id: initial.providerId,
    revision: 1,
    enabled: true,
    service: { models: [model], refreshedAt: Date.now(), checkedAt: Date.now(), status: 'ready' },
  };
  const controller = new AdminController({
    catalog: async () => ({ projectName: 'P', members: [initial], providers: [p] }),
    discoverOptions: async () => ({
      observedAt: Date.now(),
      options: [
        { id: 'model', currentValue: model.id, choices: [{ name: model.name, value: model.id }] },
        { id: 'reasoning_effort', currentValue: 'high', choices: model.efforts },
      ],
    }),
  });
  await controller.refresh();
  const options = () => providerOptions(controller.getState(), p.id, model.id);
  assert.equal(options()[1].choices[0].value, 'high');
  await controller.discover(p.id);
  const next = {
    ...p,
    service: {
      ...p.service,
      models: [{ ...model, confirmed: false }],
      refreshedAt: Date.now() + 1000,
    },
  };
  const read = controller.getState().catalog;
  controller.changeMember({
    ...controller.getState().editor.draft,
    instructions: 'only change instructions',
  });
  p = next;
  await controller.refresh();
  assert.equal(read.members[0].modelId, model.id);
  assert.equal(options()[0].choices.length, 0);
  assert.equal(options().length, 1);
  assert.equal(selectionIssue(controller.getState()), undefined);
  assert.equal(providerDiagnostic(controller.getState(), p).connection, 'partial');
  assert.equal(controller.getState().editor.draft.reasoningEffort, 'high');
  assert.equal(
    providerDiagnostic(controller.getState(), { ...p, enabled: false }).connection,
    'disabled',
  );
});
