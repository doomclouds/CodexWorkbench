import assert from 'node:assert/strict';
import { createTeamTasks } from '../../src/bootstrap/tasks.ts';
import { request } from '../support/task.mjs';

export async function verifyTaskBinding(directory, project, members, member, binding) {
  const tasks = createTeamTasks({ directory, project });
  const blocked = members.update(member.id, member.revision, {
    modelId: 'unavailable-isolated-test-model',
  });
  const input = request(member.id, 'isolated-configuration-failure', {
    instructions: 'No external action.',
    scope: { access: 'read-only', paths: [] },
    references: [],
  });

  try {
    const task = tasks.start(input);
    await tasks.drain();
    const result = tasks.get(task.id);
    assert.equal(result.status, 'failed');
    assert.equal(result.sessionId, binding.sessionId);
    assert.equal(result.dispatchStartedAt, null);
    assert.equal(result.delivery, null);
    assert.equal(tasks.start(input).id, task.id);
    assert.deepEqual(members.bindings(member.id), [binding]);
    console.log(
      'Task reopened its bound DSH session. Unavailable model stopped dispatch. Repeated request returned the same failed task.',
    );
  } finally {
    members.update(member.id, blocked.revision, { modelId: member.modelId });
  }
}
