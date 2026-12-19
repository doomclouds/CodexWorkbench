import { defaultProviderId } from '../../src/contracts/configuration.ts';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTeamSessions } from '../../src/bootstrap/sessions.ts';
import { createTeamConfiguration } from '../../src/bootstrap/configuration.ts';
import { memberInput } from '../support/member.mjs';
import { verifyTaskBinding } from './task-lifecycle.mjs';

const shared = process.argv[2] === '--shared-two-prompts';
const directory = mkdtempSync(join(tmpdir(), 'luming-teams-dsh-'));
const project = join(directory, '空项目 ACP');

function start() {
  return createTeamSessions({ directory: join(directory, 'teams') });
}

async function checkMemory(target, binding) {
  const marker = randomBytes(12).toString('hex');
  const first = await start().prompt(
    target,
    'Do not use tools. Remember this synthetic marker for the next message. Reply only OK. Marker ' +
      marker,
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
  mkdirSync(project);
  if (!shared) {
    process.env.DSH_HOME = join(directory, 'dsh');
    process.env.DSH_AGENTS_HOME = join(directory, 'agents');
    delete process.env.DEEPSEEK_API_KEY;
  }

  const { provider, members } = createTeamConfiguration(join(directory, 'teams'));
  const connection = await provider.testConnection(defaultProviderId);
  assert.equal(connection.protocolVersion, 1);
  const options = await provider.discoverOptions(defaultProviderId);
  const model = options.find((option) => option.id === 'model');
  const choice =
    model.choices.find((entry) => /deepseek.*flash/i.test(entry.value)) ??
    model.choices.find((entry) => /deepseek/i.test(entry.value));
  assert.ok(choice, 'No DeepSeek model advertised');
  if (!shared) {
    const sessions = join(process.env.DSH_HOME, 'sessions');
    assert.deepEqual(existsSync(sessions) ? readdirSync(sessions) : [], []);
  }

  const member = members.create(
    memberInput('integration', {
      modelId: choice.value,
      instructions: 'Do not use tools.',
    }),
  );
  const target = { project, memberId: member.id };
  assert.deepEqual(members.bindings(member.id), []);
  console.log('Connection and model discovery passed without a member binding.');
  const first = await start().inspect(target);
  const next = await start().inspect(target);
  assert.deepEqual(next.binding, first.binding);
  assert.ok(next.options.some((option) => option.id === 'model'));
  console.log(
    'Session restored. Options:',
    next.options.map((option) => option.id),
  );

  if (shared) {
    await checkMemory(target, next.binding);
  } else {
    await verifyTaskBinding(join(directory, 'teams'), project, members, member, next.binding);
  }
} finally {
  rmSync(directory, { recursive: true, force: true });
}
