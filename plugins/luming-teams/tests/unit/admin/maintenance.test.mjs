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
    discoverOptions: async () => [
      { id: 'model', currentValue: model.id, choices: [{ name: model.name, value: model.id }] },
      { id: 'reasoning_effort', currentValue: 'high', choices: model.efforts },
    ],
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
