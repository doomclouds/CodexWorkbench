import { fromBinary, type DescMethodUnary } from '@bufbuild/protobuf';
import { BoardAgentWriteService } from '@codexworkbench/luming-studio-ii-contracts/agent-write/service';
import { BoardCatalogService } from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import { FeedbackService } from '@codexworkbench/luming-studio-ii-contracts/feedback/service';
import { BoardRoomService } from '@codexworkbench/luming-studio-ii-contracts/rooms/service';
import { BoardHistoryService } from '@codexworkbench/luming-studio-ii-contracts/whiteboard/history';
import { WhiteboardService } from '@codexworkbench/luming-studio-ii-contracts/whiteboard/service';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { expect, test } from 'vitest';
import { createStudioMcpServer, type LocalRequest } from '../../src/entrypoints/mcp/index.js';
import { actorHeader, callWhiteboard } from '../support/whiteboard-client.js';
import {
  editorId,
  lockedId,
  mainBoardId,
  outsiderId,
  shapeId,
  viewerId,
} from '../support/whiteboard-database.js';
import { useWhiteboardTestServer } from './whiteboard-test-server.js';

const http = useWhiteboardTestServer((request) => {
  const principalId = request.headers[actorHeader];
  if (typeof principalId !== 'string') {
    return;
  }

  const authorId = request.headers['x-test-feedback-author'];
  const model = request.headers['x-test-agent-transport'] === 'agent';

  return model
    ? {
        id: principalId,
        kind: 'agent',
        feedbackAuthorId: typeof authorId === 'string' ? authorId : undefined,
      }
    : { id: principalId, kind: 'human' };
});

let fixtureSequence = 0;

async function fixture(actor = editorId, artifactId = mainBoardId, agentWrites?: Uint8Array[]) {
  const files: { filename: string; bytes: Uint8Array }[] = [];
  const connection = ++fixtureSequence;
  let next = 0;

  function dispatch(
    request: LocalRequest,
    signal: AbortSignal,
    agent?: { readonly feedbackAuthorId?: string },
  ) {
    const headers = new Headers({ [actorHeader]: actor });
    if (request.mediaType) {
      headers.set('content-type', request.mediaType);
    }
    if (agent) {
      headers.set('x-test-agent-transport', 'agent');
      if (agent.feedbackAuthorId) {
        headers.set('x-test-feedback-author', agent.feedbackAuthorId);
      }
    }

    return fetch(new URL(request.route, http.address), {
      method: request.method,
      body: request.body instanceof Uint8Array ? Buffer.from(request.body) : request.body,
      headers,
      signal,
    });
  }

  function forwardAgent(method: DescMethodUnary, body: Uint8Array, signal: AbortSignal) {
    const route = '/' + method.parent.typeName + '/' + method.name;

    return dispatch({ route, method: 'POST', mediaType: 'application/protobuf', body }, signal, {});
  }

  const server = createStudioMcpServer({
    html: '<html></html>',
    pluginVersion: '1.0.0',
    now: () => 0,
    allocateId: () => `artifact-tool-${connection}-${++next}`,
    createFile: () => Promise.reject(new Error('Unexpected app spool request.')),
    async writeExportFile(filename, bytes) {
      files.push({ filename, bytes });

      return 'fixture-exports/' + filename;
    },
    dispatch,
    dispatchAgentFeedback: (feedbackAuthorId, request, signal) =>
      dispatch(request, signal, { feedbackAuthorId }),
    dispatchAgentActivity:
      agentWrites &&
      ((body, signal) => forwardAgent(BoardRoomService.method.changeAgentActivity, body, signal)),
    dispatchAgentWrite:
      agentWrites &&
      ((body, signal) => {
        agentWrites.push(body);

        return forwardAgent(BoardAgentWriteService.method.applyAgentBoardEdit, body, signal);
      }),
    dispatchAgentReceipt:
      agentWrites &&
      ((body, signal) =>
        forwardAgent(BoardAgentWriteService.method.getAgentBoardEditReceipt, body, signal)),
    onError() {},
  });
  const client = new Client({ name: 'artifact-tool-check', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  return {
    client,
    files,
    call: (name: string, request: Record<string, unknown>) =>
      client.callTool({ name, arguments: { artifactId, ...request } }),
    list: () => client.listTools(),
    async close() {
      await client.close();
      await server.close();
    },
  };
}

const feedbackTool = 'artifact_feedback';
const proposalTool = 'artifact_proposal';
const exportTool = 'artifact_export';

test('discovers discussion and proposal inputs separately and preserves private action guards', async () => {
  const client = await fixture();
  try {
    const { tools } = await client.list();
    const feedback = tools.find(({ name }) => name === feedbackTool);
    const proposal = tools.find(({ name }) => name === proposalTool);
    assert.ok(feedback && proposal);
    expect(feedback.description).toContain('无需工作区');
    expect(feedback.inputSchema.required?.toSorted()).toEqual(['action', 'boardId']);
    expect(feedback.inputSchema.properties?.action).toMatchObject({
      enum: ['list', 'get', 'create', 'reply', 'edit', 'delete', 'resolve', 'reopen', 'receipt'],
    });
    expect(Object.keys(feedback.inputSchema.properties ?? {}).toSorted()).toEqual([
      'action',
      'anchor',
      'boardId',
      'cursor',
      'expectedMessageVersion',
      'expectedText',
      'expectedThreadVersion',
      'limit',
      'messageId',
      'operationId',
      'status',
      'text',
      'threadId',
      'versions',
    ]);
    expect(proposal._meta).toEqual({ ui: { visibility: ['model'] } });
    expect(proposal.inputSchema.required?.toSorted()).toEqual([
      'action',
      'boardId',
      'expectedProposalVersion',
      'proposalId',
    ]);
    expect(proposal.inputSchema.properties?.action).toMatchObject({
      enum: ['preview', 'choose', 'withdraw'],
    });
    expect(Object.keys(proposal.inputSchema.properties ?? {}).toSorted()).toEqual([
      'action',
      'boardId',
      'commandId',
      'expectedProposalVersion',
      'generation',
      'optionId',
      'proposalId',
      'taskId',
    ]);

    for (const action of ['send', 'attached', 'processing']) {
      const result = await client.call(feedbackTool, { action });
      expect(result.structuredContent).toMatchObject({
        ok: false,
        error: { code: action === 'processing' ? 'USE_ARTIFACT_ACTIVITY' : 'APP_ONLY' },
      });
    }
  } finally {
    await client.close();
  }
});

test('requires canonical identifiers and versions without accepting conflicting aliases', async () => {
  const session = await fixture();
  const { client } = session;
  try {
    const boardId = mainBoardId;
    const threadId = 'thread-id';
    const proposal = { boardId, proposalId: 'proposal-id', expectedProposalVersion: '0' };
    const invalid = async (name: string, args: Record<string, unknown>, field: string) => {
      const result = await client.callTool({ name, arguments: args });
      expect(result.structuredContent).toMatchObject({
        ok: false,
        error: { code: 'INVALID_ARGUMENT', message: expect.stringContaining(field) },
      });
    };
    await invalid(feedbackTool, { action: 'list' }, 'boardId');
    await invalid(feedbackTool, { action: 'get', boardId }, 'threadId');
    await invalid(
      feedbackTool,
      { action: 'get', boardId, threadId, feedbackId: 'other' },
      'threadId',
    );
    await invalid(feedbackTool, { action: 'receipt', boardId }, 'operationId');
    await invalid(feedbackTool, { action: 'resolve', boardId, threadId }, 'expectedThreadVersion');
    await invalid(proposalTool, { ...proposal, action: 'preview' }, 'optionId');
    await invalid(proposalTool, { ...proposal, action: 'withdraw' }, 'commandId');
    const forbidden = await client.callTool({
      name: proposalTool,
      arguments: { ...proposal, action: 'choose', optionId: 'first', commandId: 'choose' },
    });
    expect(forbidden.structuredContent).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });
    const unrelated = await client.callTool({
      name: proposalTool,
      arguments: { ...proposal, action: 'resolve', threadId },
    });
    expect(unrelated.isError).toBe(true);
  } finally {
    await session.close();
  }
});

test('resolves a thread on an empty board without opening an editing workspace or replying', async () => {
  const { receipt } = await callWhiteboard(
    http.address,
    editorId,
    BoardCatalogService.method.createBoard,
    {
      commandId: 'empty-discussion-board',
      title: '仅有讨论',
    },
  );
  assert.ok(receipt?.outcome.case === 'created');
  const { boardId } = receipt.outcome.value;
  const session = await fixture();
  const call = (args: Record<string, unknown>) =>
    session.client.callTool({ name: feedbackTool, arguments: { boardId, ...args } });

  try {
    expect((await call({ action: 'list' })).structuredContent).toMatchObject({
      ok: true,
      data: { threads: [], canWrite: true },
    });
    const text = '请确认留白。';
    const { threadId } = applied(
      await call({
        action: 'create',
        operationId: 'comment',
        text,
        anchor: { coordinateSpace: 'board', x: 10, y: 5 },
      }),
    );
    const before = await call({ action: 'get', threadId });
    const { data } = before.structuredContent as {
      data: { thread: { version: string; anchor: object } };
    };
    expect(data).toMatchObject({
      canWrite: true,
      replies: [],
      thread: { canResolve: true, first: { text } },
    });
    const operationId = 'resolve';
    const resolved = applied(
      await call({
        action: 'resolve',
        threadId,
        operationId,
        expectedThreadVersion: data.thread.version,
      }),
    );
    expect(applied(await call({ action: 'receipt', operationId }))).toEqual(resolved);
    expect((await call({ action: 'get', threadId })).structuredContent).toMatchObject({
      ok: true,
      data: {
        replies: [],
        thread: {
          threadId,
          version: resolved.threadVersion,
          status: 'FEEDBACK_THREAD_STATUS_RESOLVED',
          first: { text },
          anchor: data.thread.anchor,
        },
      },
    });
  } finally {
    await session.close();
  }
});

test('rejects retired whiteboard HTML source, exports and node feedback in MCP', async () => {
  const client = await fixture();
  try {
    expect(
      (await client.call('artifact_read', { mode: 'converted-source', elementId: shapeId }))
        .isError,
    ).toBe(true);
    expect((await client.call(exportTool, { format: 'html-source', ids: [shapeId] })).isError).toBe(
      true,
    );
    expect(
      (
        await client.call(feedbackTool, {
          action: 'create',
          commandId: 'retired-html-feedback',
          text: 'A retired HTML node.',
          anchor: { coordinateSpace: 'html', objectId: shapeId, targetIds: ['old-node'] },
        })
      ).isError,
    ).toBe(true);
    expect(client.files).toHaveLength(0);
  } finally {
    await client.close();
  }
});

function createObject(
  kind: 'section' | 'text',
  objectId: string,
  section?: { transparent: boolean },
) {
  const object = {
    kind,
    objectId,
    label: objectId,
    geometry: { x: 500, y: 500, width: 240, height: 120 },
  };

  return { geometry: { create: { object: section ? { ...object, section } : object } } };
}

async function startSectionTask(client: Client, boardId: string, taskId: string) {
  const started = await client.callTool({
    name: 'artifact_activity',
    arguments: {
      boardId,
      taskId,
      action: 'begin',
      scope: { bounds: { x: 420, y: 420, width: 620, height: 420 } },
    },
  });
  const frame = started.structuredContent as
    | { readonly data?: { readonly generation?: string } }
    | undefined;
  assert.ok(frame?.data?.generation);

  return { boardId, taskId, generation: frame.data.generation };
}

test('reports the incomplete section before writing and preserves valid Agent creates and receipts', async () => {
  const { receipt } = await callWhiteboard(
    http.address,
    editorId,
    BoardCatalogService.method.createBoard,
    { commandId: 'section-creation-board', title: 'Agent creates sections' },
  );
  assert.ok(receipt?.outcome.case === 'created');
  const { boardId } = receipt.outcome.value;
  const taskId = 'create-sections';
  const writes: Uint8Array[] = [];
  const agentFixture = await fixture(editorId, boardId, writes);
  const { client } = agentFixture;
  try {
    const { tools } = await agentFixture.list();
    const tool = tools.find(({ name }) => name === 'artifact_apply');
    expect
      .soft(tool?.description)
      .toContain('创建 kind=section 的分区必填 geometry.create.object.section');
    const identity = await startSectionTask(client, boardId, taskId);

    const missing = await client.callTool({
      name: 'artifact_apply',
      arguments: {
        ...identity,
        commandId: 'missing-section-detail',
        operations: [createObject('text', 'label'), createObject('section', 'missing')],
      },
    });
    expect(missing.isError).toBe(true);
    expect.soft(missing.structuredContent).toEqual({
      ok: false,
      error: {
        code: 'INVALID_ARGUMENT',
        message:
          '第 2 项创建分区需要填写 operations[1].geometry.create.object.section，例如 section:{transparent:true}。',
      },
    });
    expect.soft(writes).toHaveLength(0);
    writes.length = 0;

    const original = {
      ...identity,
      commandId: 'valid-section-details',
      operations: [
        createObject('section', 'transparent', { transparent: true }),
        createObject('section', 'solid', { transparent: false }),
      ],
    };
    const applied = await client.callTool({ name: 'artifact_apply', arguments: original });
    expect(applied.structuredContent).toMatchObject({
      ok: true,
      data: { receipt: { applied: { boardRevision: '1' } } },
    });
    expect(writes).toHaveLength(1);
    const sent = fromBinary(BoardAgentWriteService.method.applyAgentBoardEdit.input, writes[0]!);
    const details = sent.operations.map(({ edit }) => {
      if (edit.case !== 'geometry' || edit.value.operation.case !== 'create') {
        throw new Error('Expected a geometry creation operation');
      }

      return edit.value.operation.value.object?.geometryDetail;
    });
    expect(details).toMatchObject([
      { case: 'section', value: { transparent: true } },
      { case: 'section', value: { transparent: false } },
    ]);

    const lookup = await client.callTool({
      name: 'artifact_read',
      arguments: { ...original, mode: 'operation-receipt' },
    });
    expect(lookup.structuredContent).toMatchObject({
      ok: true,
      data: { receipt: { applied: { boardRevision: '1' } } },
    });
  } finally {
    await agentFixture.close();
  }
});

function applySectionWrites(
  client: Client,
  identity: Awaited<ReturnType<typeof startSectionTask>>,
) {
  return (commandId: string, ...operations: readonly Record<string, unknown>[]) =>
    client.callTool({ name: 'artifact_apply', arguments: { ...identity, commandId, operations } });
}

function namedSection(objectId: string, label: string | undefined, blankBody = false) {
  const { object } = createObject('section', objectId, { transparent: true }).geometry.create;

  return {
    geometry: {
      create: {
        object: { ...object, label },
        initialPayload: blankBody ? { text: { text: '', bold: true } } : undefined,
      },
    },
  };
}

function selectionSection(sectionId: string, title: string | undefined) {
  const targets = ['outline', 'diagram'].map((objectId) => ({
    objectId,
    expectedGeometryVersion: '0',
  }));

  return { geometry: { createSection: { sectionId, title, targets } } };
}

function sectionRename(objectId: string, text: string) {
  return { content: { objectId, expectedPayloadVersion: '0', text: { text } } };
}

async function expectSavedSectionTitles(
  boardId: string,
  revision: bigint,
  titles: readonly { objectId: string; title: string; bold?: boolean }[],
) {
  const { getBoardVersionScene, getBoardVersionPayloads } = BoardHistoryService.method;
  const version = { boardId, revision };
  const read = await callWhiteboard(http.address, editorId, getBoardVersionScene, version);
  const payloads = await callWhiteboard(http.address, editorId, getBoardVersionPayloads, {
    ...version,
    objectIds: titles.map(({ objectId }) => objectId),
  });
  expect(read.scene?.boardRevision).toBe(revision);
  expect(payloads.revision).toBe(revision);
  for (const { objectId, title, bold } of titles) {
    expect(read.scene?.objects.find((object) => object.objectId === objectId)).toMatchObject({
      kind: 'section',
      label: title,
    });
    const result = payloads.results.find((payload) => payload.objectId === objectId)?.result;
    expect(result).toMatchObject({
      case: 'payload',
      value: {
        body: { case: 'text', value: { text: title, ...(bold === undefined ? {} : { bold }) } },
      },
    });
  }
}

function expectRejectedSectionEdit(result: Awaited<ReturnType<Client['callTool']>>) {
  expect(result.isError).toBe(true);
  expect(result.structuredContent).toMatchObject({
    ok: false,
    data: { receipt: { rejected: { reason: 'BOARD_EDIT_REJECTION_REASON_INVALID_EDIT' } } },
  });
}

test('requires MCP section titles and preserves the visible title at the saved revision', async () => {
  const { receipt } = await callWhiteboard(
    http.address,
    editorId,
    BoardCatalogService.method.createBoard,
    { commandId: 'section-titles-board', title: 'Section titles' },
  );
  assert.ok(receipt?.outcome.case === 'created');
  const { boardId } = receipt.outcome.value;
  const agent = await fixture(editorId, boardId, []);
  try {
    const identity = await startSectionTask(agent.client, boardId, 'name-sections');
    const apply = applySectionWrites(agent.client, identity);
    const seed = await apply(
      'seed-selection',
      createObject('text', 'outline'),
      createObject('text', 'diagram'),
    );
    expect(seed.structuredContent).toMatchObject({ ok: true });

    const invalidNames = [undefined, '', ' \t '];
    for (const [index, name] of invalidNames.entries()) {
      expectRejectedSectionEdit(
        await apply('direct-' + index, namedSection('direct-' + index, name)),
      );
      expectRejectedSectionEdit(
        await apply('selection-' + index, selectionSection('selection-' + index, name)),
      );
    }

    const created = await apply(
      'named-sections',
      namedSection('protocol', '  通讯协议  ', true),
      namedSection('resources', ' 项目资源 '),
      selectionSection('selected', '  发布范围  '),
    );
    expect(created.structuredContent).toMatchObject({
      ok: true,
      data: { receipt: { applied: { boardRevision: '2' } } },
    });
    await expectSavedSectionTitles(boardId, 2n, [
      { objectId: 'protocol', title: '通讯协议', bold: true },
      { objectId: 'resources', title: '项目资源' },
      { objectId: 'selected', title: '发布范围' },
    ]);

    for (const [index, name] of ['', ' \t '].entries()) {
      expectRejectedSectionEdit(await apply('rename-' + index, sectionRename('protocol', name)));
    }
    const { scene } = await callWhiteboard(
      http.address,
      editorId,
      WhiteboardService.method.getBoardScene,
      { boardId },
    );
    expect(scene?.boardRevision).toBe(2n);
    expect(scene?.objects).toHaveLength(5);
    expect(scene?.objects.find(({ objectId }) => objectId === 'protocol')).toMatchObject({
      label: '通讯协议',
      payloadVersion: 0n,
    });

    const renamed = await apply('rename-valid', sectionRename('protocol', '  通讯报文  '));
    expect(renamed.structuredContent).toMatchObject({
      ok: true,
      data: { receipt: { applied: { boardRevision: '3' } } },
    });
    await expectSavedSectionTitles(boardId, 3n, [
      { objectId: 'protocol', title: '通讯报文', bold: true },
    ]);
  } finally {
    await agent.close();
  }
});

interface FeedbackData {
  readonly threadId: string;
  readonly threadVersion: string;
  readonly messageId: string;
  readonly messageVersion: string;
}

type ToolFixture = Awaited<ReturnType<typeof fixture>>;
type ToolResult = Awaited<ReturnType<ToolFixture['call']>>;

function applied(result: ToolResult): FeedbackData {
  const content = result.structuredContent as { ok?: boolean; data?: FeedbackData };
  if (!content.ok || !content.data) {
    throw new Error('Feedback change did not apply: ' + JSON.stringify(result));
  }

  return content.data;
}

function createComment(client: ToolFixture) {
  return client.call(feedbackTool, {
    action: 'create',
    operationId: 'create-feedback',
    text: '请核对初始布局',
    anchor: {
      coordinateSpace: 'element',
      objectId: shapeId,
      geometryVersion: '0',
      u: 0.5,
      v: 0.25,
    },
  });
}

test('changes model feedback through real versioned routes and recovers a durable receipt', async () => {
  const client = await fixture();
  try {
    const tools = await client.list();
    expect(tools.tools.find(({ name }) => name === feedbackTool)?._meta).toEqual({
      ui: { visibility: ['model'] },
    });
    const thread = applied(await createComment(client));
    expect(applied(await createComment(client))).toEqual(thread);
    const reply = {
      action: 'reply',
      operationId: 'reply-once',
      feedbackId: thread.threadId,
      text: '确认前一处。',
    };
    const message = applied(await client.call(feedbackTool, reply));
    expect(applied(await client.call(feedbackTool, reply))).toEqual(message);
    expect(
      applied(
        await client.call(feedbackTool, {
          action: 'receipt',
          operationId: 'reply-once',
        }),
      ),
    ).toEqual(message);
    const before = (
      await client.call(feedbackTool, {
        action: 'get',
        feedbackId: thread.threadId,
      })
    ).structuredContent;
    expect(before).toMatchObject({ ok: true, data: { replies: [{ text: '确认前一处。' }] } });

    const edited = applied(
      await client.call(feedbackTool, {
        action: 'edit',
        operationId: 'edit-reply',
        feedbackId: thread.threadId,
        replyId: message.messageId,
        expectedMessageVersion: message.messageVersion,
        text: '确认全部已更新。',
      }),
    );
    const stale = await client.call(feedbackTool, {
      action: 'edit',
      operationId: 'stale-reply',
      feedbackId: thread.threadId,
      replyId: message.messageId,
      expectedMessageVersion: message.messageVersion,
      text: '不应覆盖',
    });
    expect(stale.structuredContent).toMatchObject({ ok: false, error: { code: 'CONFLICT' } });
    const resolved = applied(
      await client.call(feedbackTool, {
        action: 'resolve',
        operationId: 'resolve-feedback',
        feedbackId: thread.threadId,
        expectedThreadVersion: edited.threadVersion,
      }),
    );
    const open = await client.call(feedbackTool, { action: 'list', status: 'open' });
    expect(JSON.stringify(open.structuredContent)).not.toContain(thread.threadId);
    const reopened = applied(
      await client.call(feedbackTool, {
        action: 'reopen',
        operationId: 'reopen-feedback',
        feedbackId: thread.threadId,
        expectedThreadVersion: resolved.threadVersion,
      }),
    );
    const removed = await client.call(feedbackTool, {
      action: 'delete',
      operationId: 'delete-feedback',
      feedbackId: thread.threadId,
      expectedThreadVersion: reopened.threadVersion,
    });
    expect(removed.structuredContent).toMatchObject({ ok: true, data: { deleted: true } });
    const missing = await client.call(feedbackTool, { action: 'receipt', operationId: 'absent' });
    expect(missing.structuredContent).toMatchObject({ ok: true, data: { state: 'notRecorded' } });
  } finally {
    await client.close();
  }
});

test('separates the browser owner and two MCP connections when signing and editing messages', async () => {
  const owner = 'browser-owner';
  const { applyFeedback, getThread } = FeedbackService.method;
  const created = await callWhiteboard(
    http.address,
    owner,
    BoardCatalogService.method.createBoard,
    {
      commandId: 'owner-board',
      title: 'Browser owner and agents',
    },
  );

  if (created.receipt?.outcome.case !== 'created') {
    throw new Error('The browser owner could not create the board.');
  }

  const { boardId } = created.receipt.outcome.value;
  const { receipt } = await callWhiteboard(http.address, owner, applyFeedback, {
    boardId,
    commandId: 'owner-comment',
    operation: {
      case: 'create',
      value: {
        text: '房主备注',
        anchor: { target: { case: 'boardPoint', value: { x: 4, y: 9 } } },
      },
    },
  });

  if (receipt?.outcome.case !== 'applied') {
    throw new Error('The browser owner could not create the thread.');
  }

  const { threadId, messageId, messageVersion } = receipt.outcome.value;
  const first = await fixture(owner, boardId);
  const second = await fixture(owner, boardId);
  try {
    const comment = {
      action: 'create',
      commandId: 'owner-comment',
      text: '模型备注',
      anchor: { coordinateSpace: 'board', x: 4, y: 9 },
    };
    const [firstComment, secondComment] = await Promise.all([
      first.call(feedbackTool, comment),
      second.call(feedbackTool, comment),
    ]);
    const firstThread = applied(firstComment).threadId;
    const secondThread = applied(secondComment).threadId;
    expect(new Set([threadId, firstThread, secondThread]).size).toBe(3);
    const reviewed = await callWhiteboard(http.address, owner, getThread, {
      boardId,
      threadId: firstThread,
    });
    expect(reviewed.thread).toMatchObject({ canDelete: true, first: { canEdit: false } });

    const reply = { action: 'reply', threadId, commandId: 'same-command' };
    const firstReply = applied(
      await first.call(feedbackTool, { ...reply, text: 'Agent 一的回复' }),
    );
    const secondReply = applied(
      await second.call(feedbackTool, { ...reply, text: 'Agent 二的回复' }),
    );
    expect(firstReply.messageId).not.toBe(secondReply.messageId);
    expect(
      applied(await first.call(feedbackTool, { action: 'receipt', commandId: 'same-command' })),
    ).toEqual(firstReply);
    expect(
      applied(await second.call(feedbackTool, { action: 'receipt', commandId: 'same-command' })),
    ).toEqual(secondReply);

    const saved = await callWhiteboard(http.address, owner, getThread, {
      boardId,
      threadId,
    });
    expect(saved.thread?.first).toMatchObject({ authorActorId: owner, canEdit: true });
    const authors = saved.replies.map((message) => message.authorActorId);
    expect(new Set([owner, ...authors]).size).toBe(3);
    expect(new Set(saved.replies.map((message) => message.authorName)).size).toBe(2);
    expect(saved.replies.map(({ authorName, canEdit }) => [authorName, canEdit])).toEqual([
      [expect.stringMatching(/^Codex · /u), false],
      [expect.stringMatching(/^Codex · /u), false],
    ]);

    const firstView = await first.call(feedbackTool, { action: 'get', threadId });
    expect(firstView.structuredContent).toMatchObject({
      ok: true,
      data: {
        replies: expect.arrayContaining([
          expect.objectContaining({
            messageId: firstReply.messageId,
            authoredByViewer: true,
            canEdit: true,
          }),
          expect.objectContaining({ messageId: secondReply.messageId }),
        ]),
      },
    });
    expect(firstView.structuredContent).not.toMatchObject({
      data: {
        replies: expect.arrayContaining([
          expect.objectContaining({ messageId: secondReply.messageId, canEdit: true }),
        ]),
      },
    });
    const impersonation = await first.call(feedbackTool, {
      ...reply,
      commandId: 'forged-author',
      authorActorId: owner,
      text: '不能把模型回复署名为房主',
    });
    expect(impersonation.isError).toBe(true);

    const edit = (target: string | undefined, version: string | bigint | undefined) =>
      first.call(feedbackTool, {
        action: 'edit',
        threadId,
        commandId: 'edit-' + target,
        messageId: target,
        expectedMessageVersion: String(version),
        text: '修改留痕',
      });
    expect((await edit(messageId, messageVersion)).structuredContent).toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });
    expect(
      (await edit(secondReply.messageId, secondReply.messageVersion)).structuredContent,
    ).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });
    expect(
      (await edit(firstReply.messageId, firstReply.messageVersion)).structuredContent,
    ).toMatchObject({ ok: true });
  } finally {
    await Promise.all([first.close(), second.close()]);
  }
});

test('leaves feedback write permissions to the authenticated whiteboard actor', async () => {
  const readOnly = await fixture(viewerId);
  try {
    const list = await readOnly.call(feedbackTool, { action: 'list' });
    expect(list.structuredContent).toMatchObject({ ok: true, data: { canWrite: false } });
    const comment = await createComment(readOnly);
    expect(comment.structuredContent).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });
    const pending = await readOnly.call(feedbackTool, { action: 'receipt', operationId: 'absent' });
    expect(pending.structuredContent).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });
  } finally {
    await readOnly.close();
  }
});

test('freezes a grouped model feedback anchor against its saved object versions', async () => {
  const client = await fixture();
  try {
    const created = await client.call(feedbackTool, {
      action: 'create',
      operationId: 'group-feedback',
      text: '请核对这两个对象。',
      anchor: {
        coordinateSpace: 'selection',
        elementIds: [shapeId, lockedId],
        expectedBoardRevision: '0',
        x: 30,
        y: 40,
      },
    });
    const { threadId } = applied(created);
    const read = await client.call(feedbackTool, { action: 'get', feedbackId: threadId });
    expect(read.structuredContent).toMatchObject({
      ok: true,
      data: {
        thread: {
          anchor: {
            target: {
              selection: {
                point: { x: 30, y: 40 },
                objects: [{ objectId: shapeId }, { objectId: lockedId }],
              },
            },
          },
        },
      },
    });
  } finally {
    await client.close();
  }
});

test('writes real saved and historical files and tells rich exports apart from browser plans', async () => {
  const client = await fixture(viewerId);
  try {
    const html = await client.call(exportTool, { format: 'html' });
    expect(html.structuredContent).toMatchObject({
      ok: true,
      data: {
        kind: 'file',
        revision: '0',
        mimeType: 'text/html',
        downloadPath: 'fixture-exports/Architecture.html',
      },
    });
    const markup = new TextDecoder().decode(client.files[0]?.bytes);
    expect(markup).toContain('<!doctype html>');
    expect(markup).toContain('Architecture');

    const png = await client.call(exportTool, { format: 'png', ids: [shapeId], atRevision: '0' });
    expect(png.structuredContent).toMatchObject({
      ok: true,
      data: { kind: 'file', revision: '0', mimeType: 'image/png' },
    });
    expect(png.content).toMatchObject([{ type: 'image', mimeType: 'image/png' }]);
    expect([...client.files[1]!.bytes.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);

    const rich = await client.call(exportTool, { format: 'svg' });
    expect(rich.structuredContent).toMatchObject({
      ok: true,
      data: { kind: 'browserRenderRequired' },
    });
    expect(client.files).toHaveLength(2);
  } finally {
    await client.close();
  }
});

test('enforces board access and reports revision and scope conflicts before writing files', async () => {
  const allowed = await fixture();
  const denied = await fixture(outsiderId);
  try {
    const old = await allowed.call(exportTool, { format: 'json', expectedRevision: '999' });
    expect(old.structuredContent).toMatchObject({
      ok: false,
      error: { code: 'CONFLICT', currentRevision: '0' },
    });
    const archive = await allowed.call(exportTool, { format: 'zip', ids: [shapeId] });
    expect(archive.structuredContent).toMatchObject({
      ok: false,
      error: { code: 'INVALID_ARGUMENT' },
    });
    const closed = await denied.call(exportTool, { format: 'json' });
    expect(closed.structuredContent).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });
    expect(allowed.files).toHaveLength(0);
    expect(denied.files).toHaveLength(0);
  } finally {
    await Promise.all([allowed.close(), denied.close()]);
  }
});

test('exports an exact world rectangle as PNG with independent pixel scaling', async () => {
  const client = await fixture(viewerId);
  try {
    const rect = { x: 8, y: -20, w: 64, h: 40 };
    const base = await client.call(exportTool, { format: 'png', rect });
    expect(base.content).toMatchObject([{ type: 'image', mimeType: 'image/png' }]);
    expect(base.structuredContent).toMatchObject({
      ok: true,
      data: { kind: 'file', revision: '0', bounds: rect, width: 64, height: 40 },
    });

    const scaled = await client.call(exportTool, {
      format: 'png',
      rect,
      scale: 1.5,
      atRevision: '0',
      includeImage: false,
    });
    expect(scaled.content).toEqual([]);
    expect(scaled.structuredContent).toMatchObject({
      ok: true,
      data: { kind: 'file', revision: '0', bounds: rect, width: 96, height: 60 },
    });
    const png = Buffer.from(client.files[1]!.bytes);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([96, 60]);

    const browser = await client.call(exportTool, {
      format: 'png',
      rect: { x: 104, y: 26, w: 30, h: 25 },
      scale: 2,
    });
    expect(browser.structuredContent).toMatchObject({
      ok: true,
      data: { kind: 'browserRenderRequired', width: 60, height: 50 },
    });
    expect(client.files).toHaveLength(2);
  } finally {
    await client.close();
  }
});

test('preserves static SVG and HTML alongside scaled PNG and rejects invalid crops', async () => {
  const client = await fixture(viewerId);
  const selection = { ids: [shapeId] };
  try {
    await client.call(exportTool, { ...selection, format: 'svg' });
    await client.call(exportTool, { ...selection, format: 'html' });
    await client.call(exportTool, { ...selection, format: 'png', scale: 0.5 });
    expect(client.files.map(({ filename }) => filename)).toEqual([
      'Architecture.svg',
      'Architecture.html',
      'Architecture.png',
    ]);
    const svg = new TextDecoder().decode(client.files[0]!.bytes);
    expect(svg).toContain('width="164" height="144"');
    expect(new TextDecoder().decode(client.files[1]!.bytes)).toContain('<!doctype html>');
    const png = Buffer.from(client.files[2]!.bytes);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([82, 72]);

    const rect = { x: 15, y: 20, w: 40, h: 30 };
    for (const request of [
      { format: 'png', rect, ...selection },
      { format: 'svg', rect },
      { format: 'html', scale: 0.5 },
    ]) {
      const invalid = await client.call(exportTool, request);
      expect(invalid.structuredContent).toMatchObject({
        ok: false,
        error: { code: 'INVALID_ARGUMENT' },
      });
    }
    const empty = await client.call(exportTool, {
      format: 'png',
      rect: { ...rect, x: -1000 },
    });
    expect(empty.structuredContent).toMatchObject({
      ok: false,
      error: { code: 'EMPTY_CAPTURE' },
    });
    expect(client.files).toHaveLength(3);
  } finally {
    await client.close();
  }
});

test('downloads an actual whole-board ZIP when called by the board owner', async () => {
  const client = await fixture();
  try {
    const created = await client.call('artifact_manage', {
      action: 'create',
      commandId: 'create-for-model-backup',
      artifactId: undefined,
      title: '模型备份验收',
    });
    const frame = created.structuredContent as { data?: { artifact?: { id?: string } } };
    const artifactId = frame.data?.artifact?.id;
    expect(artifactId).toBeTypeOf('string');

    const archive = await client.call(exportTool, { format: 'zip', artifactId });
    expect(archive.structuredContent).toMatchObject({
      ok: true,
      data: {
        kind: 'file',
        filename: '模型备份验收.studio.zip',
        revision: '0',
        mimeType: 'application/zip',
      },
    });
    expect([...client.files[0]!.bytes.slice(0, 4)]).toEqual([80, 75, 3, 4]);
  } finally {
    await client.close();
  }
});
