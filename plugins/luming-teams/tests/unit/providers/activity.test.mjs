import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createActivityTracker } from '../../../src/providers/acp/activity.ts';

test('periodically records active chunks and tool progress without duplicating timeline entries', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 100_000 });
  const activity = createActivityTracker();
  const thought = {
    sessionUpdate: 'agent_thought_chunk',
    content: { type: 'text', text: 'sensitive thought' },
  };
  assert.deepEqual(activity.observe(thought), [
    { kind: 'analysis', message: '正在分析任务', toolsActive: false },
  ]);
  t.mock.timers.tick(14_999);
  assert.deepEqual(activity.observe(thought), []);
  t.mock.timers.tick(1);
  assert.deepEqual(activity.observe(thought), [
    { kind: 'heartbeat', message: '正在分析任务', toolsActive: false },
  ]);
  assert.deepEqual(activity.observe(thought), []);

  const start = {
    sessionUpdate: 'tool_call',
    toolCallId: 'sensitive-id',
    title: 'bash',
    kind: 'other',
    status: 'in_progress',
    rawInput: { command: 'sensitive command' },
  };
  const update = {
    sessionUpdate: 'tool_call_update',
    toolCallId: start.toolCallId,
    status: 'in_progress',
    rawOutput: 'sensitive output',
  };
  assert.deepEqual(activity.observe(start), [
    { kind: 'tool_started', message: '开始运行命令', toolsActive: true },
  ]);
  t.mock.timers.tick(15_000);
  assert.deepEqual(activity.observe({ ...update, toolCallId: 'other' }), []);
  assert.deepEqual(activity.observe(update), [
    { kind: 'heartbeat', message: '正在运行命令', toolsActive: true },
  ]);
  assert.deepEqual(activity.observe(update), []);
  assert.deepEqual(activity.observe({ ...update, status: 'completed' }), [
    { kind: 'tool_completed', message: '运行命令已完成', toolsActive: false },
  ]);
  t.mock.timers.tick(15_000);
  assert.deepEqual(activity.observe(update), []);
  assert.deepEqual(activity.observe({ ...update, status: 'completed' }), []);

  const reply = { ...thought, sessionUpdate: 'agent_message_chunk' };
  assert.deepEqual(activity.observe(reply), [
    { kind: 'reply', message: '正在生成回复', toolsActive: false },
  ]);
  t.mock.timers.tick(15_000);
  assert.deepEqual(activity.observe({ ...reply, content: { type: 'text', text: '' } }), []);
  assert.deepEqual(activity.observe(reply), [
    { kind: 'heartbeat', message: '正在生成回复', toolsActive: false },
  ]);
});
