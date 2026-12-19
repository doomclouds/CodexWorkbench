import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseRequest, statuses } from '../../../src/contracts/task.ts';
import { initialTask, transition } from '../../../src/core/tasks/lifecycle.ts';
import { reviewTask } from '../../../src/core/tasks/review.ts';
import { request, verdict } from '../../support/task.mjs';

function queued() {
  return initialTask('id', 'project', parseRequest(request('member', 'request')), {});
}

test('the state machine supports only the approved forward transitions', () => {
  const allowed = {
    queued: ['running', 'failed', 'cancelled', 'interrupted'],
    running: ['submitted', 'failed', 'cancelled', 'interrupted'],
    submitted: ['accepted', 'rejected'],
  };

  for (const from of statuses) {
    for (const to of statuses) {
      const apply = () => transition({ ...queued(), status: from }, to, 'finished', 'done');
      if (allowed[from]?.includes(to)) {
        assert.equal(apply().state.status, to);
      } else {
        assert.throws(apply);
      }
    }
  }
});

test('reviews require the submitted revision, complete unique criteria and consistent results', () => {
  const task = { ...queued(), status: 'submitted', delivery: { content: 'completed' } };
  const valid = verdict(1);
  const [first, second] = valid.checks;
  const check = (changes) => reviewTask(task, { ...valid, ...changes }, {});
  for (const changes of [
    { expectedRevision: 2 },
    { checks: [first] },
    { checks: [first, first] },
    { checks: [first, { ...second, criterionId: 'fake' }] },
    { checks: [first, { ...second, result: 'unverified' }] },
    { decision: 'reject', feedback: 'reason' },
    { evidence: [] },
    { ...verdict(1, 'reject'), feedback: undefined },
  ]) {
    assert.throws(() => check(changes));
  }
  assert.throws(() => reviewTask(queued(), valid, {}));
  assert.equal(check({}).state.status, 'accepted');
  assert.equal(check(verdict(1, 'reject')).state.status, 'rejected');
});
