// 一个时长编辑器的调用原型。只验证编辑契约，布局与渲染要在实际控件中检查。
import assert from 'node:assert/strict';
import test from 'node:test';

function editDuration(item, { format = String, commit, release } = {}) {
  let state = 'editing';
  let draft = String(item.minutes);
  let cleanupPending = false;

  // 这里的释放操作是同步、可重试的。已确认的写入不随清理重试。
  function retryCleanup() {
    if (!cleanupPending) return;
    release();
    cleanupPending = false;
  }

  return {
    display: () => format(item.minutes),
    get draft() { return draft; },
    get state() { return state; },
    get cleanupPending() { return cleanupPending; },
    retryCleanup,
    async save(text) {
      if (state !== 'editing') return;
      draft = text;
      const minutes = Number(text);
      if (!text.trim() || !Number.isFinite(minutes) || minutes < 0) {
        throw new Error('请输入非负时长');
      }
      state = 'saving';
      try {
        // 此原型只模拟明确接受或拒绝。真实远端的未知结果需另行核对。
        if (commit) await commit(item, minutes);
        else item.minutes = minutes;
      } catch (error) {
        state = 'editing';
        throw error;
      }
      state = 'saved';
      cleanupPending = Boolean(release);
      retryCleanup();
    },
  };
}

function sample(store = { minutes: 30 }) {
  let writes = 0;
  return {
    get minutes() { return store.minutes; },
    set minutes(value) { store.minutes = value; writes++; },
    get writes() { return writes; },
  };
}

test('普通调用只提供可写对象，重复完成不再写入', async () => {
  const task = sample();
  const editor = editDuration(task);
  await editor.save('45');
  await editor.save('45');
  assert.equal(task.minutes, 45);
  assert.equal(task.writes, 1);
});

test('只定制显示，原值、显示、无效草稿和最终写入各自可观察', async () => {
  const task = sample();
  const editor = editDuration(task, { format: n => n + ' min' });
  assert.equal(editor.display(), '30 min');
  await assert.rejects(editor.save('45 min'), /非负/);
  assert.equal(editor.draft, '45 min');
  assert.equal(task.minutes, 30);
  assert.equal(task.writes, 0);
  await editor.save('45');
  assert.equal(editor.display(), '45 min');
  assert.equal(task.minutes, 45);
  assert.equal(task.writes, 1);
});

test('业务接管时只提交一次，确认前的重复输入不触发默认写入', async () => {
  const store = { minutes: 30 };
  const task = sample(store);
  const gate = Promise.withResolvers();
  let calls = 0;
  const editor = editDuration(task, {
    async commit(target, value) {
      assert.equal(target, task);
      calls++;
      await gate.promise;
      store.minutes = value;
    },
  });
  const pending = editor.save('45');
  await editor.save('50');
  assert.equal(editor.state, 'saving');
  assert.equal(editor.display(), '30');
  gate.resolve();
  await pending;
  assert.equal(calls, 1);
  assert.equal(store.minutes, 45);
  assert.equal(editor.display(), '45');
  assert.equal(task.writes, 0);
});

test('明确拒绝可修正重试，提交生效后的清理失败不能重放写入', async () => {
  const task = sample();
  let calls = 0;
  let releases = 0;
  const editor = editDuration(task, {
    commit(target, value) {
      calls++;
      if (value > 60) throw new Error('超过业务上限');
      target.minutes = value;
    },
    release() { if (++releases === 1) throw new Error('清理失败'); },
  });
  await assert.rejects(editor.save('90'), /超过业务上限/);
  assert.equal(task.writes, 0);
  assert.equal(editor.draft, '90');
  assert.equal(editor.state, 'editing');
  await assert.rejects(editor.save('45'), /清理失败/);
  assert.equal(editor.state, 'saved');
  assert.equal(editor.cleanupPending, true);
  editor.retryCleanup();
  editor.retryCleanup();
  assert.equal(editor.cleanupPending, false);
  assert.equal(releases, 2);
  await editor.save('45');
  assert.equal(task.minutes, 45);
  assert.equal(task.writes, 1);
  assert.equal(calls, 2);
});
