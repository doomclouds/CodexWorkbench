import {
  fromBinary,
  fromJson,
  toBinary,
  toJson,
  type JsonObject,
  type MessageInitShape,
} from '@bufbuild/protobuf';
import {
  FeedbackRejectionReason,
  FeedbackService,
  FeedbackThreadStatus,
  type ApplyFeedbackRequestSchema,
  type FeedbackReceipt,
} from '@codexworkbench/luming-studio-ii-contracts/feedback/service';
import { BoardSuggestionService } from '@codexworkbench/luming-studio-ii-contracts/suggestions/service';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import * as z from 'zod';
import {
  feedbackAnchor,
  modelFeedbackTarget,
  suggestionOptions,
  type SubmitSuggestion,
  type SuggestionInput,
} from './artifact-feedback-input.js';
import {
  artifactIdentifier,
  artifactVersion,
  modelBoardId,
  modelCommandId,
  modelVersion,
} from './artifact-tool-input.js';
import type { DispatchLocalRequest } from './local-request.js';
import { BridgeError, invalidArgument } from './errors.js';
import {
  type ModelRequest,
  modelTool,
  success,
  failure,
  type ModelToolOptions,
} from './model-tool.js';
import { toolInput } from './tool-input.js';

const discussionActions = [
  'list',
  'get',
  'create',
  'reply',
  'edit',
  'delete',
  'resolve',
  'reopen',
  'receipt',
] as const;
const proposalActions = ['preview', 'choose', 'withdraw'] as const;

const feedbackSchema = z.strictObject({
  artifactId: artifactIdentifier.optional(),
  boardId: artifactIdentifier.optional(),
  action: z.enum([
    ...discussionActions,
    'suggest',
    ...proposalActions,
    'send',
    'attached',
    'processing',
  ]),
  feedbackId: artifactIdentifier.optional(),
  threadId: artifactIdentifier.optional(),
  replyId: artifactIdentifier.optional(),
  messageId: artifactIdentifier.optional(),
  operationId: artifactIdentifier.optional(),
  commandId: artifactIdentifier.optional(),
  type: z.enum(['comment', 'request']).optional(),
  text: z.string().trim().min(1).max(20000).optional(),
  expectedText: z.string().max(20000).optional(),
  expectedMessageVersion: artifactVersion.optional(),
  expectedThreadVersion: artifactVersion.optional(),
  anchor: feedbackAnchor.optional(),
  versions: z.record(artifactIdentifier, artifactVersion).optional(),
  cursor: z.string().min(1).max(2048).optional(),
  limit: z.number().int().min(1).max(20).optional(),
  status: z.enum(['all', 'open', 'unresolved', 'resolved']).optional(),
  sourceId: artifactIdentifier.optional(),
  proposalId: artifactIdentifier.optional(),
  optionId: artifactIdentifier.optional(),
  taskId: artifactIdentifier.optional(),
  generation: artifactIdentifier.optional(),
  expectedProposalVersion: artifactVersion.optional(),
  options: suggestionOptions(artifactIdentifier).optional(),
});

const discussionSchema = z.strictObject({
  action: z.enum(discussionActions),
  boardId: artifactIdentifier,
  threadId: artifactIdentifier.optional().describe('除 list、create、receipt 外必填。'),
  operationId: artifactIdentifier.optional().describe('写入必填。重试和查 receipt 时沿用原值。'),
  expectedThreadVersion: artifactVersion
    .optional()
    .describe('resolve、reopen、delete 用 get 返回的 thread.version。'),
  text: feedbackSchema.shape.text.describe('create、reply、edit 必填。'),
  messageId: artifactIdentifier.optional().describe('edit 的目标消息，省略时编辑首条。'),
  expectedMessageVersion: artifactVersion.optional().describe('edit 用消息的 version。'),
  expectedText: feedbackSchema.shape.expectedText.describe(
    '旧调用核对原文。edit 首选消息 ID 和版本，结果未知先查 receipt。',
  ),
  anchor: feedbackAnchor
    .omit({ regionId: true, sourceVersion: true })
    .optional()
    .describe('create 的位置。白板用 x/y，对象用 objectId 和相对位置 u/v。'),
  versions: feedbackSchema.shape.versions.describe('create 时按对象 ID 指定几何版本。'),
  cursor: feedbackSchema.shape.cursor,
  limit: feedbackSchema.shape.limit,
  status: z.enum(['all', 'open', 'resolved']).optional().describe('仅用于 list。'),
});

const proposalSchema = z.strictObject({
  action: z.enum(proposalActions),
  boardId: artifactIdentifier,
  proposalId: artifactIdentifier,
  expectedProposalVersion: artifactVersion.describe('当前建议的 proposalVersion。'),
  optionId: artifactIdentifier.optional().describe('preview、choose 必填。'),
  commandId: artifactIdentifier.optional().describe('choose、withdraw 必填。重试沿用原值。'),
  taskId: artifactIdentifier.optional().describe('choose 需要覆盖改动范围的工作区任务。'),
  generation: artifactIdentifier
    .optional()
    .describe('choose 用 artifact_activity 返回的当前代次。'),
});

type FeedbackInput = z.infer<typeof feedbackSchema>;
type FeedbackOperation = MessageInitShape<typeof ApplyFeedbackRequestSchema>['operation'];

export interface FeedbackToolOptions extends ModelToolOptions {
  readonly agentId?: string;
  readonly dispatchAgentChoice?: (body: Uint8Array, signal: AbortSignal) => Promise<Response>;
  readonly dispatchFeedback?: DispatchLocalRequest;
  readonly submitSuggestion?: SubmitSuggestion;
}

type FeedbackRequest = ModelRequest<FeedbackToolOptions>;

function feedbackClient(client: FeedbackRequest) {
  const { dispatchFeedback } = client.options;
  if (!dispatchFeedback) {
    throw new BridgeError('UNAVAILABLE', '当前连接未提供独立的 Agent 备注身份。');
  }

  return client.withDispatch(dispatchFeedback);
}

const maximumFeedbackReply = 768 * 1024;
const maximumSuggestionReply = 2 * 1024 * 1024;
const rejections = new Map<FeedbackRejectionReason, [string, string]>([
  [FeedbackRejectionReason.INVALID_TEXT, ['INVALID_ARGUMENT', '备注内容无效。']],
  [FeedbackRejectionReason.INVALID_ANCHOR, ['INVALID_ARGUMENT', '备注来源无效，请重新读取目标。']],
  [FeedbackRejectionReason.TARGET_CHANGED, ['CONFLICT', '备注目标已有变化，请重新读取后再操作。']],
  [FeedbackRejectionReason.NOT_FOUND, ['NOT_FOUND', '找不到对应的备注或回复。']],
  [FeedbackRejectionReason.FORBIDDEN, ['FORBIDDEN', '当前身份无权执行这项备注操作。']],
  [
    FeedbackRejectionReason.VERSION_CHANGED,
    ['CONFLICT', '备注或回复已有新版本，请先核对最新内容。'],
  ],
  [FeedbackRejectionReason.COMMAND_ID_REUSE, ['CONFLICT', '同一操作 ID 已用于不同的请求。']],
]);

function required<T>(value: T | undefined, detail: string): T {
  if (value === undefined) {
    throw invalidArgument(detail);
  }

  return value;
}

function threadId(input: FeedbackInput) {
  if (input.threadId && input.feedbackId && input.threadId !== input.feedbackId) {
    throw invalidArgument('threadId 和 feedbackId 应指向同一条备注。');
  }

  return required(input.threadId ?? input.feedbackId, '请指定讨论 threadId。');
}

function actionText(input: FeedbackInput) {
  return required(input.text, '请填写备注文本 text。');
}

function readThread(client: FeedbackRequest, boardId: string, input: FeedbackInput) {
  return feedbackClient(client).rpc(
    FeedbackService.method.getThread,
    {
      boardId,
      threadId: threadId(input),
      pageSize: input.limit ?? 10,
      cursor: input.cursor,
    },
    maximumFeedbackReply,
  );
}

function requireThreadVersion(input: FeedbackInput) {
  return required(
    modelVersion(input.expectedThreadVersion),
    '修改讨论状态前请读取备注并提供 expectedThreadVersion。',
  );
}

async function messageEdit(
  client: FeedbackRequest,
  boardId: string,
  input: FeedbackInput,
): Promise<FeedbackOperation> {
  const id = threadId(input);
  if (input.messageId && input.replyId && input.messageId !== input.replyId) {
    throw invalidArgument('messageId 和 replyId 应指向同一条回复。');
  }

  const messageId = input.messageId ?? input.replyId;
  const expected = modelVersion(input.expectedMessageVersion);
  const text = actionText(input);
  if (messageId && expected !== undefined && input.expectedText === undefined) {
    return {
      case: 'edit',
      value: { threadId: id, messageId, expectedMessageVersion: expected, text },
    };
  }

  const { thread, replies } = await readThread(client, boardId, input);
  const message = messageId
    ? [thread?.first, ...replies].find((candidate) => candidate?.messageId === messageId)
    : thread?.first;

  if (!message) {
    throw new BridgeError(
      'NOT_FOUND',
      '未读到要编辑的消息，请核对 messageId 和 expectedMessageVersion。',
    );
  }
  if (expected === undefined && input.expectedText === undefined) {
    throw invalidArgument('请提供 expectedMessageVersion 或读取时的 expectedText。');
  }
  if (input.expectedText !== undefined && input.expectedText !== message.text) {
    throw new BridgeError('CONFLICT', '备注已被修改，请读取新内容后再编辑。');
  }

  return {
    case: 'edit',
    value: {
      threadId: id,
      messageId: message.messageId,
      expectedMessageVersion: expected ?? message.version,
      text,
    },
  };
}

function feedbackReceipt(receipt: FeedbackReceipt | undefined, boardId: string, commandId: string) {
  if (receipt?.boardId !== boardId || receipt.commandId !== commandId) {
    throw new BridgeError('UNAVAILABLE', '未取得对应操作回执，请按 operationId 核对。');
  }

  switch (receipt.outcome.case) {
    case 'applied': {
      const { threadId, threadVersion, messageId, messageVersion, deleted } = receipt.outcome.value;

      return success({
        commandId,
        feedbackId: threadId,
        threadId,
        threadVersion: threadVersion.toString(),
        messageId,
        messageVersion: messageVersion?.toString(),
        deleted,
      });
    }
    case 'rejected': {
      const { reason, currentVersion } = receipt.outcome.value;
      const [code, message] = rejections.get(reason) ?? ['UNAVAILABLE', '备注操作被拒绝。'];

      return failure(code, message, {
        commandId,
        currentVersion: currentVersion?.toString(),
      });
    }
    case undefined:
      throw new BridgeError('UNAVAILABLE', '未得到完整回执，请核对原操作 ID。');
  }
}

async function mutateFeedback(
  client: FeedbackRequest,
  boardId: string,
  input: FeedbackInput,
  operation: FeedbackOperation,
) {
  const legacy =
    input.action === 'reply' && !input.commandId && !input.operationId ? input.replyId : undefined;
  const commandId = legacy ?? modelCommandId(input);
  const { receipt } = await feedbackClient(client).rpc(FeedbackService.method.applyFeedback, {
    boardId,
    commandId,
    operation,
  });

  return feedbackReceipt(receipt, boardId, commandId);
}

async function getReceipt(client: FeedbackRequest, boardId: string, input: FeedbackInput) {
  const commandId = modelCommandId(input);
  const { result } = await feedbackClient(client).rpc(FeedbackService.method.getFeedbackReceipt, {
    boardId,
    commandId,
  });

  return result.case === 'receipt'
    ? feedbackReceipt(result.value, boardId, commandId)
    : success({ commandId, state: 'notRecorded' });
}

function proposalTarget(input: FeedbackInput) {
  return {
    proposalId: required(input.proposalId, '请指定建议回执中的 proposalId。'),
    expectedProposalVersion: required(
      modelVersion(input.expectedProposalVersion),
      '请提供已读取的 expectedProposalVersion。',
    ),
  };
}

function proposalCommandId(input: FeedbackInput) {
  return input.operationId
    ? modelCommandId(input)
    : required(input.commandId, '请提供稳定的 commandId，重试时使用同一 ID。');
}

async function previewSuggestion(client: ModelRequest, boardId: string, input: FeedbackInput) {
  const method = BoardSuggestionService.method.previewBoardSuggestion;
  const result = await client.rpc(
    method,
    {
      ...proposalTarget(input),
      boardId,
      optionId: required(input.optionId, '请指定方案 optionId。'),
    },
    maximumSuggestionReply,
  );

  if (result.result.case !== 'preview') {
    const code = result.result.case === 'conflict' ? 'CONFLICT' : 'INVALID_ARGUMENT';

    return failure(code, '建议与当前保存状态不匹配，请重读后再预览。');
  }
  const { boardRevision, changedObjects, removedObjectIds, objectOrder } = result.result.value;
  const objects = changedObjects.map(({ objectId, label, kind, geometry }) => ({
    objectId,
    label,
    kind,
    geometry,
  }));

  return success({
    boardRevision: boardRevision?.toString(),
    changedObjects: objects,
    removedObjectIds,
    objectOrder,
  });
}

async function chooseSuggestion(client: FeedbackRequest, boardId: string, input: FeedbackInput) {
  const { agentId, dispatchAgentChoice } = client.options;
  if (!agentId || !dispatchAgentChoice) {
    throw new BridgeError(
      'FORBIDDEN',
      '当前会话没有 Agent 采纳能力。请在 Studio II 白板的「备注」面板打开建议，手动选择方案。',
    );
  }

  const method = BoardSuggestionService.method.chooseAgentBoardSuggestion;
  const commandId = proposalCommandId(input);
  const choice = client.withDispatch((request, requestSignal) => {
    if (!(request.body instanceof Uint8Array)) {
      throw invalidArgument('Agent 采纳请求必须使用白板协议。');
    }

    return dispatchAgentChoice(request.body, requestSignal);
  });
  const result = await choice.rpc(
    method,
    {
      ...proposalTarget(input),
      boardId,
      commandId,
      agentId,
      taskId: required(input.taskId, '请提供 artifact_activity 返回的 taskId。'),
      generation: required(input.generation, '请提供当前工作区 generation。'),
      optionId: required(input.optionId, '请指定方案 optionId。'),
    },
    maximumSuggestionReply,
  );
  const { receipt } = result;
  if (receipt?.commandId !== commandId || receipt.boardId !== boardId) {
    throw new BridgeError('UNAVAILABLE', '未取得该建议的保存回执。');
  }

  if (receipt.outcome.case === 'applied') {
    const { boardRevision, changedObjects, removedObjectIds } = receipt.outcome.value;

    return success({
      commandId,
      boardRevision: boardRevision?.toString(),
      changedIds: changedObjects.map(({ objectId }) => objectId),
      removedObjectIds,
    });
  }

  return failure(
    receipt.outcome.case === 'conflict' ? 'CONFLICT' : 'INVALID_ARGUMENT',
    '未保存该方案的更改。请核对工作区代次、实际影响范围和建议版本。',
    { commandId },
  );
}

async function withdrawSuggestion(client: ModelRequest, boardId: string, input: FeedbackInput) {
  const method = BoardSuggestionService.method.rejectBoardSuggestion;
  const commandId = proposalCommandId(input);
  const result = await client.rpc(method, { ...proposalTarget(input), boardId, commandId });

  if (!result.suggestion) {
    throw new BridgeError('UNAVAILABLE', '未取得建议关闭确认。');
  }

  return success({ commandId, proposal: toJson(method.output, result) });
}

export const maximumSuggestionBytes = 128 * 1024;
const maximumSubmissionReplyBytes = 32 * 1024;
const submission = BoardSuggestionService.method.submitBoardSuggestion;

function refusal(code: string, message: string) {
  return { ok: false, error: { code, message } };
}

function responseFailure(status: number) {
  if (status === 401 || status === 403) {
    return refusal('FORBIDDEN', '建议的冻结来源或 Agent 授权已失效。');
  }
  if (status === 413) {
    return refusal('TOO_LARGE', '建议内容超过单次提交限制。');
  }
  if (status >= 500) {
    return refusal('UNAVAILABLE', '本机白板服务暂时无法接收建议。');
  }

  return refusal('INVALID_ARGUMENT', '建议与当前冻结来源或支持的操作不匹配。');
}

function modelOption(option: SuggestionInput['options'][number]): JsonObject {
  const { optionId, label, description } = option;
  const edit = 'edit' in option ? option.edit : undefined;
  const operations = 'operations' in option ? option.operations : undefined;
  const metadata = { optionId, label, ...(description === undefined ? {} : { description }) };
  if (edit && operations === undefined) {
    return { ...metadata, ...edit };
  }
  if (!edit && operations?.length && operations.length <= 60) {
    return { ...metadata, operations: operations.map((item) => ({ ...item })) };
  }

  throw new TypeError('A model suggestion option requires one edit or a bounded list of edits.');
}

function toSubmitWire(input: SuggestionInput) {
  const wire = fromJson(submission.input, {
    boardId: input.boardId,
    commandId: input.commandId,
    sourceId: input.sourceId,
    observation: input.observation,
    options: input.options.map(modelOption),
  });

  return toBinary(submission.input, wire);
}

export function createModelSuggestionSubmitter(
  dispatch: (body: Uint8Array, signal: AbortSignal) => Promise<Response>,
): SubmitSuggestion {
  return async (input, signal) => {
    let wire: Uint8Array;
    try {
      wire = toSubmitWire(input);
    } catch (error) {
      if (!(error instanceof Error)) {
        throw error;
      }

      return refusal('INVALID_ARGUMENT', '建议选项必须是合法的 Protobuf JSON 几何或正文操作。');
    }
    if (wire.byteLength > maximumSuggestionBytes) {
      return refusal('TOO_LARGE', '建议内容超过单次提交限制。');
    }

    const response = await dispatch(wire, signal);
    if (!response.ok) {
      await response.body?.cancel();

      return responseFailure(response.status);
    }
    if (Number(response.headers.get('content-length')) > maximumSubmissionReplyBytes) {
      await response.body?.cancel();

      return refusal('TOO_LARGE', '建议确认超出可返回大小。');
    }

    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > maximumSubmissionReplyBytes) {
      return refusal('TOO_LARGE', '建议确认超出可返回大小。');
    }

    const result = fromBinary(submission.output, bytes, { readUnknownFields: false });
    if (!result.suggestion) {
      return refusal('UNAVAILABLE', '白板未返回建议确认。');
    }

    return { ok: true, data: toJson(submission.output, result) };
  };
}

async function submitSuggestion(client: FeedbackRequest, boardId: string, input: FeedbackInput) {
  const submit = client.options.submitSuggestion;
  if (!submit) {
    throw new BridgeError('UNAVAILABLE', '当前宿主没有 Agent 建议传输入口。');
  }

  const result = await submit(
    {
      boardId,
      commandId: modelCommandId(input),
      sourceId: required(
        input.sourceId,
        '请使用用户从白板备注附加到对话所提供的审阅来源 sourceId。',
      ),
      observation: actionText(input),
      options: required(input.options, '请提供两个到四个候选方案。'),
    },
    client.signal,
  );

  return { content: [], structuredContent: result, isError: !result.ok };
}

function readStatus(status: FeedbackInput['status']) {
  if (status === 'resolved') {
    return FeedbackThreadStatus.RESOLVED;
  }

  return status === 'open' || status === 'unresolved'
    ? FeedbackThreadStatus.OPEN
    : FeedbackThreadStatus.UNSPECIFIED;
}

async function listFeedback(client: FeedbackRequest, boardId: string, input: FeedbackInput) {
  const method = FeedbackService.method.listThreads;
  const result = await feedbackClient(client).rpc(
    method,
    {
      boardId,
      pageSize: input.limit ?? 10,
      cursor: input.cursor,
      status: readStatus(input.status),
    },
    maximumFeedbackReply,
  );

  const page = toJson(method.output, result) as JsonObject;

  return success({ threads: [], ...page, canWrite: result.canWrite });
}

async function readFeedback(client: FeedbackRequest, boardId: string, input: FeedbackInput) {
  const result = await readThread(client, boardId, input);

  const page = toJson(FeedbackService.method.getThread.output, result) as JsonObject;

  return success({ replies: [], ...page, canWrite: result.canWrite });
}

async function runFeedback(client: FeedbackRequest, input: FeedbackInput) {
  const boardId = modelBoardId(input);
  const mutate = (operation: FeedbackOperation) =>
    mutateFeedback(client, boardId, input, operation);

  switch (input.action) {
    case 'list':
      return listFeedback(client, boardId, input);
    case 'get':
      return readFeedback(client, boardId, input);
    case 'receipt':
      return getReceipt(client, boardId, input);
    case 'create': {
      const text = actionText(input);
      const anchor = await modelFeedbackTarget(client, boardId, input.anchor ?? {}, input.versions);

      return mutate({ case: 'create', value: { text, anchor } });
    }
    case 'reply':
      return mutate({
        case: 'reply',
        value: { threadId: threadId(input), text: actionText(input) },
      });
    case 'edit':
      return mutate(await messageEdit(client, boardId, input));
    case 'resolve':
    case 'reopen':
    case 'delete':
      return mutate({
        case: input.action,
        value: { threadId: threadId(input), expectedThreadVersion: requireThreadVersion(input) },
      });
    case 'suggest':
      return submitSuggestion(client, boardId, input);
    case 'preview':
      return previewSuggestion(client, boardId, input);
    case 'choose':
      return chooseSuggestion(client, boardId, input);
    case 'withdraw':
      return withdrawSuggestion(client, boardId, input);
    case 'send':
    case 'attached':
      return failure('APP_ONLY', '附加备注请从白板的备注或 Codex 对话界面操作。');
    case 'processing':
      return failure(
        'USE_ARTIFACT_ACTIVITY',
        '处理进度由 artifact_activity 的当前任务和代次维护。',
      );
  }
}

export function registerArtifactFeedbackTool(server: McpServer, options: FeedbackToolOptions) {
  server.registerTool(
    'artifact_feedback',
    {
      title: '读取与管理白板讨论',
      description:
        '按页查阅白板备注和回复。解决讨论无需工作区，先 get 核对 thread.canResolve 和版本，再 resolve，最后 get 确认。写入超时用原 operationId 查 receipt。',
      inputSchema: toolInput(feedbackSchema, discussionSchema),
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
      _meta: { ui: { visibility: ['model'] } },
    },
    modelTool(options, (input, client) => runFeedback(client, input)),
  );
  server.registerTool(
    'artifact_proposal',
    {
      title: '预览、选择或关闭白板建议',
      description:
        'preview 只读。仅按用户明确指示 choose 或 withdraw，禁止自动决定。choose 会应用方案，再次选择已应用项会尝试撤销。withdraw 关闭建议并保留已应用内容。提交新建议用 artifact_suggest。',
      inputSchema: toolInput(proposalSchema),
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
      _meta: { ui: { visibility: ['model'] } },
    },
    modelTool(options, (input, client) => runFeedback(client, input)),
  );
}
