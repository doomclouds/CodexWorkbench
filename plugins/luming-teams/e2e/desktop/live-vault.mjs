import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defaultProviderId } from '../../src/contracts/configuration.ts';
import { memberInput } from '../../tests/support/member.mjs';
import { request } from '../../tests/support/task.mjs';

const modelId = JSON.stringify(['deepseek-official', 'deepseek-flash']);
const memberInstructions =
  'Complete only the synthetic task. Use only Teams communication tools. Do not read or write files, run commands, delegate, or access the network using tools.';
const questionMarker = 'TEST_MARKER';
const trustedFailureCodes = new Set([
  'credential_unavailable',
  'credential_untrusted',
  'provider_auth_required',
  'provider_model_unavailable',
  'provider_reasoning_effort_unavailable',
  'provider_timeout',
  'provider_control_timeout',
  'provider_disconnected',
  'provider_update_failed',
  'provider_request_failed',
  'preparation_failed',
  'outcome_unknown',
  'member_busy',
  'write_denied',
  'empty_delivery',
]);
const knownStatuses = new Set([
  'queued',
  'running',
  'submitted',
  'accepted',
  'rejected',
  'cancelled',
  'failed',
  'interrupted',
]);

class VerificationFailure extends Error {}

function requireCondition(condition, code) {
  if (!condition) {
    throw new VerificationFailure(code);
  }
}

export function reportLiveVault(event, fields = {}) {
  console.log(JSON.stringify({ mode: 'live-vault', event, ...fields }));
}

export function reportLiveVaultFailure(error) {
  reportLiveVault('verification_failed', {
    code: error instanceof VerificationFailure ? error.message : 'unexpected_error',
  });
}

export function liveHostEnvironment(root) {
  requireCondition(process.platform === 'win32', 'windows_required');
  const system = {};
  for (const name of [
    'Path',
    'SystemRoot',
    'WINDIR',
    'SystemDrive',
    'ComSpec',
    'PATHEXT',
    'OS',
    'PROCESSOR_ARCHITECTURE',
    'PROCESSOR_IDENTIFIER',
    'NUMBER_OF_PROCESSORS',
    'ProgramFiles',
    'ProgramFiles(x86)',
    'ProgramW6432',
    'ProgramData',
    'ALLUSERSPROFILE',
  ]) {
    if (process.env[name] !== undefined) {
      system[name] = process.env[name];
    }
  }

  const temp = join(root, 'temp');
  const dsh = join(root, 'dsh');
  const agents = join(root, 'agents');
  return {
    ...system,
    TEMP: temp,
    TMP: temp,
    TMPDIR: temp,
    DSH_HOME: dsh,
    DSH_AGENTS_HOME: agents,
    DSH_TELEMETRY_DISABLED: '1',
  };
}

export function prepareLiveVault(config) {
  const current = config.provider.get(defaultProviderId);
  requireCondition(
    current.enabled && current.settings.entryPath === null,
    'automatic_dsh_required',
  );
  config.provider.update(current.id, current.revision, {
    settings: {
      ...current.settings,
      controlTimeoutMs: 30000,
      promptTimeoutMs: 120000,
      permissionMode: 'read-only',
    },
  });

  return [
    config.members.create(
      memberInput('通信验证员', {
        description: 'Synthetic communication challenge.',
        modelId,
        permissionMode: 'read-only',
        instructions: memberInstructions,
      }),
    ),
    config.members.create(
      memberInput('计算验证员', {
        description: 'Synthetic arithmetic challenge.',
        avatar: 'owl',
        sortOrder: 20,
        modelId,
        permissionMode: 'read-only',
        instructions: memberInstructions,
      }),
    ),
  ];
}

export function prepareLiveHostConfig(env) {
  for (const directory of [
    env.APPDATA,
    env.LOCALAPPDATA,
    env.TEMP,
    env.DSH_HOME,
    env.DSH_AGENTS_HOME,
  ]) {
    mkdirSync(directory, { recursive: true });
  }
  writeFileSync(
    join(env.CODEX_HOME, 'config.toml'),
    [
      'cli_auth_credentials_store = "file"',
      'mcp_oauth_credentials_store = "file"',
      'chatgpt_base_url = "http://127.0.0.1:9/"',
      'model_provider = "isolated_probe"',
      'model = "no-app-server-turns"',
      '[model_providers.isolated_probe]',
      'name = "Isolated App Server"',
      'base_url = "http://127.0.0.1:9/v1"',
      'wire_api = "responses"',
      '[analytics]',
      'enabled = false',
      '',
    ].join('\n'),
  );
}

function isActive(update) {
  return update.status === 'queued' || update.status === 'running';
}

function taskStatus(update) {
  return {
    status: knownStatuses.has(update.status) ? update.status : 'unknown',
    errorCode: trustedFailureCodes.has(update.errorCode) ? update.errorCode : undefined,
  };
}

async function invoke(thread, name, args) {
  const response = await thread.tool(name, args);
  requireCondition(!response.isError && !!response.structuredContent, 'tool_call_failed');
  return response.structuredContent;
}

function makeTasks(members, left, right) {
  const shared = {
    scope: { access: 'read-only', paths: [] },
    references: [],
  };
  const execution = {
    id: 'execution',
    description: 'The task runs successfully on the selected read-only API Flash member.',
  };

  return [
    request(members[0].id, randomUUID(), {
      ...shared,
      title: 'Synthetic marker',
      objective: 'Complete a challenge using a marker only the leader knows.',
      instructions: [
        'Use only Teams communication tools.',
        'Call mcp__luming-teams__ask_leader with a new requestId and ask for ' +
          questionMarker +
          ' (waitMs 15000).',
        'Wait for the answer, using mcp__luming-teams__check_messages if necessary.',
        'Acknowledge the received answer by its message sequence with check_messages.',
        'Include the exact leader-provided ' +
          questionMarker +
          ' value in your final delivery. Do not invent a value or finish before the reply.',
      ].join('\n'),
      acceptanceCriteria: [
        execution,
        {
          id: 'marker',
          description: 'Delivery includes the exact marker supplied after the question.',
        },
        {
          id: 'communication',
          description: 'The member question received a reply and the reply was acknowledged.',
        },
      ],
    }),
    request(members[1].id, randomUUID(), {
      ...shared,
      title: 'Synthetic calculation',
      objective: 'Perform a small mental calculation.',
      instructions:
        'Calculate ' +
        left +
        ' + ' +
        right +
        ' mentally. Use only Teams communication tools if needed. Return only the decimal result.',
      acceptanceCriteria: [
        execution,
        {
          id: 'calculation',
          description: 'Delivery is the independently calculated decimal result.',
        },
      ],
    }),
  ];
}

async function answerQuestion(thread, item, update) {
  const question = update.messages.find(
    (message) => message.sender === 'member' && message.kind === 'question',
  );

  if (!question || item.answer) {
    return;
  }

  requireCondition(
    item.kind === 'marker' && question.text.includes(questionMarker),
    'unexpected_question',
  );
  requireCondition(update.status === 'running', 'question_not_received_while_running');
  const marker = randomBytes(12).toString('hex');
  const { message } = await invoke(thread, 'team_send_message', {
    taskId: item.taskId,
    requestId: randomUUID(),
    kind: 'answer',
    replyTo: question.sequence,
    text: questionMarker + '=' + marker,
  });
  requireCondition(
    message.sender === 'leader' &&
      message.replyTo === question.sequence &&
      message.status === 'queued',
    'answer_not_recorded',
  );
  item.answer = { marker, questionSequence: question.sequence, sequence: message.sequence };
  reportLiveVault('question_and_reply', {
    task: item.kind,
    questionReceived: true,
    answerRecorded: true,
  });
}

async function waitForTasks(thread, items) {
  const deadline = Date.now() + 155000;
  while (items.some((item) => !item.delivery) && Date.now() < deadline) {
    const pending = items.filter((item) => !item.delivery);
    const targets = pending.map(({ taskId, afterSequence }) => ({ taskId, afterSequence }));
    const { tasks } = await invoke(thread, 'team_wait', {
      targets,
      timeoutMs: Math.min(5000, Math.max(0, deadline - Date.now())),
    });
    requireCondition(tasks.length === pending.length, 'unexpected_task_update');
    for (const [index, item] of pending.entries()) {
      const update = tasks[index];
      requireCondition(
        update.taskId === item.taskId &&
          update.memberId === item.memberId &&
          update.nextSequence >= item.afterSequence,
        'unexpected_task_update',
      );
      const changed = item.lastStatus !== update.status;
      item.lastStatus = update.status;
      if (changed) {
        reportLiveVault('task_status', { task: item.kind, ...taskStatus(update) });
      }
      item.afterSequence = update.nextSequence;
      await answerQuestion(thread, item, update);
      if (!isActive(update) && !update.hasMore) {
        item.delivery = update;
      }
    }
  }
  requireCondition(
    items.every((item) => item.delivery),
    'task_deadline_exceeded',
  );
}

async function acknowledged(thread, item) {
  if (!item.answer) {
    return false;
  }

  const { questionSequence, sequence } = item.answer;
  const { messages } = await invoke(thread, 'team_get', {
    taskId: item.taskId,
    afterSequence: questionSequence - 1,
    limit: 99,
  });

  return (
    messages.some(
      (message) =>
        message.sequence === questionSequence &&
        message.kind === 'question' &&
        message.status === 'replied',
    ) &&
    messages.some(
      (message) =>
        message.sequence === sequence &&
        message.kind === 'answer' &&
        message.status === 'acknowledged' &&
        message.replyTo === questionSequence,
    )
  );
}

function check(criterionId, passed, reason) {
  return { criterionId, result: passed ? 'passed' : 'failed', reason };
}

async function reviewDelivery(thread, item, expectedSum) {
  const task = item.delivery;
  if (task.status !== 'submitted') {
    return false;
  }

  const execution =
    task.modelId === modelId &&
    task.scope?.access === 'read-only' &&
    task.stopReason === 'end_turn';
  const checks = [
    check(
      'execution',
      execution,
      'Independently compared the reported model, task scope and stop reason.',
    ),
  ];

  if (item.kind === 'marker') {
    const markerMatches = !!item.answer && task.delivery?.content.includes(item.answer.marker);
    const answerAcknowledged = await acknowledged(thread, item);
    checks.push(
      check(
        'marker',
        markerMatches,
        'Compared the delivery to the random value generated after the member question.',
      ),
      check(
        'communication',
        answerAcknowledged,
        'Read back the question, linked answer and acknowledgement from the task history.',
      ),
    );
    reportLiveVault('marker_check', { exactMarkerFound: markerMatches, answerAcknowledged });
  } else {
    const calculationMatches = task.delivery?.content.trim() === String(expectedSum);
    checks.push(
      check(
        'calculation',
        calculationMatches,
        'Compared the delivered decimal result to the independently computed arithmetic sum.',
      ),
    );
    reportLiveVault('calculation_check', { matches: calculationMatches });
  }
  const passed = checks.every(({ result }) => result === 'passed');
  const decision = passed ? 'accept' : 'reject';
  const review = await invoke(thread, 'team_review', {
    taskId: item.taskId,
    reviewToken: task.reviewToken,
    expectedRevision: task.revision,
    decision,
    summary: passed
      ? 'Independent synthetic verification passed.'
      : 'Independent synthetic verification failed.',
    checks,
    evidence: [
      {
        kind: 'inspection',
        description:
          'Recomputed the expected result from local synthetic inputs and compared the submitted delivery.',
      },
    ],
    ...(passed
      ? {}
      : { feedback: 'One or more independently verified acceptance criteria failed.' }),
  });
  requireCondition(review.status === (passed ? 'accepted' : 'rejected'), 'review_not_recorded');
  reportLiveVault('review_recorded', {
    task: item.kind,
    status: review.status,
    checksPassed: checks.filter(({ result }) => result === 'passed').length,
    checksTotal: checks.length,
    modelMatches: task.modelId === modelId,
  });

  return passed;
}

async function cancelOutstanding(thread, items) {
  const active = items.filter(
    ({ lastStatus }) => knownStatuses.has(lastStatus) && isActive({ status: lastStatus }),
  );

  for (const item of active) {
    await invoke(thread, 'team_cancel', { taskId: item.taskId });
    reportLiveVault('cancellation_requested', { task: item.kind });
  }
  const deadline = Date.now() + 20000;
  while (active.length && Date.now() < deadline) {
    const { tasks } = await invoke(thread, 'team_wait', {
      targets: active.map(({ taskId, afterSequence }) => ({ taskId, afterSequence })),
      timeoutMs: Math.min(3000, Math.max(0, deadline - Date.now())),
    });

    for (const update of tasks) {
      const index = active.findIndex(({ taskId }) => taskId === update.taskId);
      requireCondition(index >= 0, 'unexpected_cancellation_update');
      const item = active[index];
      item.afterSequence = update.nextSequence;
      if (!isActive(update)) {
        active.splice(index, 1);
        reportLiveVault('cancellation_result', { task: item.kind, ...taskStatus(update) });
      }
    }
  }
  requireCondition(active.length === 0, 'cancellation_not_confirmed');
}

export async function verifyLiveVault(thread, admin, members, project) {
  requireCondition(thread.items.length === 0, 'isolated_project_not_empty');
  reportLiveVault('installed_host_ready');
  const catalog = await admin.command({ action: 'catalog' });
  const provider = catalog.providers.find(({ id }) => id === defaultProviderId);
  requireCondition(
    provider?.enabled && provider.settings.entryPath === null,
    'automatic_dsh_required',
  );
  const target = { providerId: provider.id, expectedRevision: provider.revision };
  const credentials = await admin.command({ action: 'providerCredentialStatus', ...target });
  reportLiveVault('credential_status', {
    configured: credentials.configured === true,
    canManage: credentials.canManage === true,
  });
  requireCondition(
    credentials.status === 'current' &&
      credentials.configured === true &&
      credentials.canManage === true,
    'vault_credential_unavailable',
  );
  const discovery = await admin.command({ action: 'discoverOptions', ...target });
  const modelAvailable = discovery.options
    .find(({ id }) => id === 'model')
    ?.choices.some(({ value }) => value === modelId);
  requireCondition(modelAvailable, 'official_flash_unavailable');
  reportLiveVault('official_flash_discovered', { model: 'deepseek-official/deepseek-flash' });

  const left = randomInt(11, 100);
  const right = randomInt(11, 100);
  const tasks = makeTasks(members, left, right);
  const started = await invoke(thread, 'team_start_group', {
    title: 'Live vault verification',
    tasks,
  });
  requireCondition(started.tasks.length === tasks.length, 'unexpected_group');
  const items = started.tasks.map(({ taskId, memberId, status }, index) => {
    requireCondition(memberId === tasks[index].memberId, 'unexpected_group_member');
    return {
      taskId,
      memberId,
      kind: index === 0 ? 'marker' : 'calculation',
      afterSequence: 0,
      lastStatus: status,
    };
  });
  requireCondition(
    new Set(items.map(({ taskId }) => taskId)).size === items.length,
    'duplicate_group_task',
  );
  reportLiveVault('group_started', { count: items.length, access: 'read-only' });

  try {
    await waitForTasks(thread, items);
    const reviews = [];
    for (const item of items) {
      reviews.push(await reviewDelivery(thread, item, left + right));
    }
    const empty = readdirSync(project).length === 0;
    reportLiveVault('workspace_check', { empty });
    requireCondition(empty, 'workspace_changed');
    requireCondition(reviews.every(Boolean), 'independent_review_failed');
    reportLiveVault('verification_passed', { accepted: reviews.length, questionRoundTrip: true });
  } finally {
    await cancelOutstanding(thread, items);
  }
}
