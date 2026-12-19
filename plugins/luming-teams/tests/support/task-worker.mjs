import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createTeamTasks } from '../../src/bootstrap/tasks.ts';
import { request } from './task.mjs';

const [directory, project, memberId, otherMemberId] = process.argv.slice(2);
const tasks = createTeamTasks({ directory, project });
const completed = tasks.start(request(otherMemberId, 'submitted-before-interruption'));
const submitted = await tasks.wait(completed.id, 10000);
assert.equal(submitted.status, 'submitted');

const active = tasks.start(request(memberId, 'active', { instructions: '[[cancel-me]]' }));
const queued = tasks.start(request(memberId, 'queued'));
process.send({ activeId: active.id, queuedId: queued.id, submittedId: submitted.id });
await once(process, 'disconnect');
await tasks.drain();
