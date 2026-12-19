import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTeamSessions } from '../../src/bootstrap/sessions.ts';

const shared = process.argv[2] === '--shared-two-prompts';
const directory = mkdtempSync(join(tmpdir(), 'luming-teams-dsh-'));
const target = { project: join(directory, '空项目 ACP'), memberId: 'integration' };

function start() {
  return createTeamSessions({ directory: join(directory, 'teams') });
}

async function checkMemory(binding, options) {
  const model = options.find((option) => option.id === 'model');
  const choice =
    model.choices.find((entry) => /deepseek.*flash/i.test(entry.value)) ??
    model.choices.find((entry) => /deepseek/i.test(entry.value));
  assert.ok(choice, 'No DeepSeek model advertised');
  const marker = randomBytes(12).toString('hex');
  const first = await start().prompt(
    target,
    'Do not use tools. Remember this synthetic marker for the next message. Reply only OK. Marker ' +
      marker,
    { model: choice.value },
  );
  assert.equal(first.reply.stopReason, 'end_turn');
  assert.deepEqual(first.binding, binding);
  const second = await start().prompt(
    target,
    'Do not use tools. Reply only with the exact synthetic marker from my preceding message.',
  );
  assert.equal(second.reply.stopReason, 'end_turn');
  assert.deepEqual(second.binding, binding);
  assert.equal(second.reply.text.trim(), marker);
  console.log('Shared DSH session recovered the marker after restart in two prompts.');
}

try {
  mkdirSync(target.project);
  if (!shared) {
    process.env.DSH_HOME = join(directory, 'dsh');
    process.env.DSH_AGENTS_HOME = join(directory, 'agents');
    delete process.env.DEEPSEEK_API_KEY;
  }

  const first = await start().inspect(target);
  const next = await start().inspect(target);
  assert.deepEqual(next.binding, first.binding);
  assert.ok(next.options.some((option) => option.id === 'model'));
  console.log(
    'Session restored. Options:',
    next.options.map((option) => option.id),
  );

  if (shared) {
    await checkMemory(next.binding, next.options);
  }
} finally {
  rmSync(directory, { recursive: true, force: true });
}
