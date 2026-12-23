import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTeamConfiguration } from '../../src/bootstrap/configuration.ts';
import { createCredentials } from '../../src/bootstrap/credentials.ts';
import { createTeamTasks } from '../../src/bootstrap/tasks.ts';
import { defaultProviderId } from '../../src/contracts/configuration.ts';
import { memberInput } from '../support/member.mjs';
import { request } from '../support/task.mjs';

const allowedModels = ['deepseek-flash', 'deepseek-v4-flash'];
const promptTimeoutMs = 120_000;
const controlTimeoutMs = 30_000;
const operationTool =
  /开始(?:读取|写入|编辑|删除|移动|搜索|运行|文件编辑器|应用补丁|网页搜索|获取资料|切换模式)/u;

function requireCondition(condition, code) {
  if (!condition) {
    throw new VerificationFailure(code);
  }
}

class VerificationFailure extends Error {}

function apiFlash(options) {
  const model = options.find((option) => option.id === 'model');
  for (const modelId of allowedModels) {
    const choice = model?.choices.find(
      (entry) => entry.value === JSON.stringify(['deepseek-official', modelId]),
    );

    if (choice) {
      return choice;
    }
  }

  throw new VerificationFailure('api_flash_unavailable');
}

function isActive(task) {
  return task.status === 'queued' || task.status === 'running';
}

async function verifyDelivery(tasks, taskId, modelId, answer, marker) {
  const task = tasks.get(taskId);
  console.log('task_status', task.status);
  requireCondition(!isActive(task), 'task_deadline_exceeded');
  requireCondition(
    task.status === 'submitted' && task.stopReason === 'end_turn',
    'task_not_submitted',
  );
  requireCondition(task.snapshot?.actualModelId === modelId, 'model_mismatch');
  requireCondition(answer && marker, 'communication_incomplete');
  requireCondition(task.delivery?.content.includes(marker), 'delivery_missing_challenge');
  console.log('delivery_challenge_verified');

  const [receipt] = await tasks.waitForUpdates([{ taskId, afterSequence: answer.sequence - 1 }], 0);
  const recordedAnswer = receipt.messages.find((message) => message.sequence === answer.sequence);
  requireCondition(recordedAnswer?.status === 'acknowledged', 'answer_acknowledgement_missing');
  console.log('answer_acknowledged');
}

async function verifyCommunication(tasks, taskId, modelId) {
  const deadline = Date.now() + promptTimeoutMs + controlTimeoutMs;
  let afterSequence = 0;
  let reportSequence;
  let question;
  let answer;
  let marker;
  let afterEvent = 0;

  while (Date.now() < deadline) {
    const [update] = await tasks.waitForUpdates(
      [{ taskId, afterSequence }],
      Math.max(0, Math.min(2_000, deadline - Date.now())),
    );
    requireCondition(update?.task.id === taskId, 'unexpected_task_update');
    afterSequence = update.nextSequence;
    for (const event of tasks.events(taskId, afterEvent)) {
      afterEvent = event.sequence;
      requireCondition(
        event.kind !== 'tool_started' || !operationTool.test(event.message),
        'operation_tool_detected',
      );
    }

    for (const message of update.messages) {
      if (message.sender !== 'member') {
        continue;
      }

      if (
        message.kind === 'report' &&
        message.text.includes('42') &&
        reportSequence === undefined
      ) {
        reportSequence = message.sequence;
        console.log('report_received');
      }

      if (message.kind === 'question' && !question) {
        requireCondition(
          reportSequence !== undefined && reportSequence < message.sequence,
          'report_missing_before_question',
        );
        requireCondition(message.text.includes('TEST_TOKEN'), 'unexpected_question');
        requireCondition(update.task.status === 'running', 'question_not_received_while_running');
        question = message;
        console.log('question_received_while_running');
        marker = randomBytes(12).toString('hex');
        answer = await tasks.sendMessage(taskId, {
          requestId: randomUUID(),
          kind: 'answer',
          replyTo: question.sequence,
          text: `TEST_TOKEN=${marker}`,
        });
        requireCondition(
          answer?.sender === 'leader' && answer.replyTo === question.sequence,
          'answer_not_recorded',
        );
        console.log('answer_recorded');
      }
    }

    if (!isActive(update.task) && !update.hasMore) {
      break;
    }
  }

  await verifyDelivery(tasks, taskId, modelId, answer, marker);
}

async function run() {
  const directory = mkdtempSync(join(tmpdir(), 'luming-teams-dsh-communication-'));
  const project = join(directory, 'workspace');
  const teamsDirectory = join(directory, 'teams');
  const cwd = process.cwd();
  let tasks;
  let taskId;
  let attempts = 0;
  let stage = 'preflight';

  try {
    mkdirSync(project);
    process.env.DSH_AGENTS_HOME = join(directory, 'agents');
    mkdirSync(process.env.DSH_AGENTS_HOME);
    process.chdir(project);

    const credentials = createCredentials(join(import.meta.dirname, '../../runtime'));
    const { provider, members } = createTeamConfiguration(teamsDirectory, credentials);
    const settings = provider.get(defaultProviderId);
    provider.update(settings.id, settings.revision, {
      settings: {
        ...settings.settings,
        controlTimeoutMs,
        promptTimeoutMs,
        permissionMode: 'read-only',
      },
    });
    const model = apiFlash(await provider.discoverOptions(defaultProviderId));
    console.log('api_flash_discovered');

    const member = members.create(
      memberInput('Synthetic communication', {
        description: 'Synthetic in-memory task with no files or external actions.',
        modelId: model.value,
        permissionMode: 'read-only',
        instructions:
          'Use only the Teams communication tools. Do not read files, run commands, use the network, delegate or modify anything.',
      }),
    );
    tasks = createTeamTasks({
      credentials,
      project,
      directory: teamsDirectory,
      origin: { threadId: randomUUID() },
    });
    requireCondition(
      typeof tasks.waitForUpdates === 'function' && typeof tasks.sendMessage === 'function',
      'communication_service_unavailable',
    );

    stage = 'dispatch';
    attempts += 1;
    console.log('synthetic_task_attempt', attempts);
    const task = tasks.start(
      request(member.id, randomUUID(), {
        title: 'Synthetic communication challenge',
        objective:
          'Complete a small verbal task that requires a value supplied by the team leader.',
        instructions: [
          'No files, commands, other tools, delegation or network access. Only use the Teams communication tools.',
          'First compute 19 + 23 mentally and report this checkpoint to the team leader, including the sum as decimal digits.',
          'Then ask the leader for the opaque TEST_TOKEN, which only the leader knows.',
          'Wait for the answer and confirm receipt. Do not make up a token or finish without an answer.',
          'Finally include exactly the leader-provided TEST_TOKEN in your delivery text and finish.',
        ].join('\n'),
        scope: { access: 'read-only', paths: [] },
        references: [],
        acceptanceCriteria: [
          { id: 'token', description: 'The delivery contains the exact leader-provided token.' },
        ],
      }),
    );
    taskId = task.id;

    stage = 'communication';
    await verifyCommunication(tasks, taskId, model.value);
    requireCondition(readdirSync(project).length === 0, 'workspace_changed');
    console.log('single_task_verified');
  } catch (error) {
    console.error(
      'verification_failed',
      stage,
      error instanceof VerificationFailure ? error.message : 'unexpected_error',
    );
    process.exitCode = 1;
  } finally {
    try {
      if (taskId && isActive(tasks.get(taskId))) {
        tasks.cancel(taskId);
        console.log('cancellation_requested');
      }

      await tasks?.drain();
      if (taskId) {
        requireCondition(!isActive(tasks.get(taskId)), 'task_still_active_after_drain');
      }
    } catch (error) {
      console.error(
        'cleanup_failed',
        error instanceof VerificationFailure ? error.message : 'unexpected_error',
      );
      process.exitCode = 1;
    } finally {
      process.chdir(cwd);
      rmSync(directory, { recursive: true, force: true });
      console.log('synthetic_task_attempts', attempts);
    }
  }
}

if (process.argv.length !== 3 || process.argv[2] !== '--shared-one-task') {
  console.error('Explicit authorization required: --shared-one-task');
  process.exitCode = 1;
} else {
  await run();
}
