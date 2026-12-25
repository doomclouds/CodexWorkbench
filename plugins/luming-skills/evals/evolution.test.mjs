import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { compareEvolution } from '../skills/luming-think-like-an-architect/scripts/evolution.mjs';

function history() {
  const plans = [{ id: 'A', approach: '重新计算' }, { id: 'B', approach: '增量维护' }];
  const read = { id: 'read', input: { a: 1, b: 2 }, expected: 3 };
  const empty = { id: 'empty', input: null, expected: 0 };
  function round(id, add, behaviors) {
    return {
      id, add,
      runs: plans.map(({ id: plan }) => ({
        plan, results: behaviors.map(({ id, input, expected }) => ({ id, input, actual: expected })),
        changes: { callers: id === '1' ? ['page'] : [], implementation: ['sum'] },
      })),
    };
  }
  return { plans, rounds: [round('1', [read], [read]), round('2', [empty], [read, empty])] };
}

test('沿用行为，按结构比较输入，分别累计触碰与去重', () => {
  const input = history();
  input.rounds[1].runs[0].results[0].input = { b: 2, a: 1 };
  const report = compareEvolution(input);
  assert.equal(report.exitCode, 0);
  assert.deepEqual(report.rounds[1].runs[0].hits, ['read', 'empty']);
  assert.deepEqual(report.totals[0], {
    plan: 'A', callers: { touches: 1, unique: 1 }, implementation: { touches: 2, unique: 1 },
  });
});

test('新失败、回归和恢复按方案与相邻轮判断，历史失败保留', () => {
  const input = history();
  const second = input.rounds[1];
  const third = structuredClone(second);
  third.id = '3';
  delete third.add;
  input.rounds.push(third);
  second.runs[0].results[0].actual = 1;
  second.runs[0].results[1].actual = null;
  const report = compareEvolution(input);
  assert.equal(report.exitCode, 1);
  assert.deepEqual(report.rounds[1].runs[0].newFailures, ['empty']);
  assert.deepEqual(report.rounds[1].runs[0].regressions, ['read']);
  assert.deepEqual(report.rounds[2].runs[0].recoveries, ['read', 'empty']);
  assert.deepEqual(report.rounds[2].runs[1].recoveries, []);
});

test('退出需理由，替代项需当轮新增，旧标识不能重用', () => {
  const input = history();
  const second = input.rounds[1];
  second.retire = [{ id: 'read', reason: '已取消旧入口', replacement: 'empty' }];
  for (const run of second.runs) run.results.shift();
  assert.equal(compareEvolution(input).exitCode, 0);
  second.retire[0].replacement = 'missing';
  assert.deepEqual(compareEvolution(input).rounds[1].runs[0].missing, ['read']);
  second.retire[0].replacement = 'empty';
  second.retire[0].reason = ' ';
  assert.equal(compareEvolution(input).exitCode, 2);
  second.retire[0].reason = '已取消旧入口';
  second.add.push(input.rounds[0].add[0]);
  assert.equal(compareEvolution(input).exitCode, 2);
});

test('漏测、重复、输入不符和未知成本均不能算通过', () => {
  const input = history();
  const [a, b] = input.rounds[1].runs;
  a.results.pop();
  a.results.push(a.results[0]);
  b.results[0].input = null;
  b.results[0].actual = 9;
  delete b.changes.callers;
  const report = compareEvolution(input);
  assert.equal(report.exitCode, 2);
  assert.deepEqual(report.rounds[1].runs[0].missing, ['empty']);
  assert.deepEqual(report.rounds[1].runs[0].duplicates, ['read']);
  assert.deepEqual(report.rounds[1].runs[1].inputMismatches, ['read']);
  assert.equal(report.totals[1].callers, null);
  assert.equal(report.totals[1].implementation.touches, 2);
  a.results[1] = { ...a.results[0], actual: 4 };
  assert.equal(compareEvolution(input).exitCode, 1);
});

test('无效字段和缺失方案保留其他可确认的失败', () => {
  const input = history();
  input.plans[0].approach = {};
  input.rounds[0].runs.pop();
  input.rounds[1].runs[0].results[0].actual = 7;
  input.rounds[1].runs[1].results.push(null);
  const report = compareEvolution(input);
  assert.equal(report.exitCode, 1);
  assert.deepEqual(report.rounds[1].runs[0].failures, ['read']);
  assert.equal(report.totals[1].callers, null);
});

test('重复方案记录不提供下一轮已恢复的依据', () => {
  const input = history();
  const [a] = input.rounds[0].runs;
  a.results[0].actual = 5;
  input.rounds[0].runs.push({ ...a, results: [] });
  const report = compareEvolution(input);
  assert.equal(report.exitCode, 1);
  assert.deepEqual(report.rounds[0].runs[0].failures, ['read']);
  assert.deepEqual(report.rounds[1].runs[0].recoveries, []);
});

test('不能把丢失精度的结果当作匹配或覆盖其他独立失败', () => {
  const input = history();
  const record = input.rounds[1].runs[0].results[1];
  input.rounds[1].add[0].expected = { key: [2 ** 53] };
  record.actual = JSON.parse('{"key":[9007199254740993]}');
  input.rounds[1].runs[1].results[1].actual = record.actual;
  assert.equal(compareEvolution(input).exitCode, 2);
  input.rounds[1].runs[0].results[0].actual = 'changed';
  assert.equal(compareEvolution(input).exitCode, 1);
});

test('CLI 只读 JSON，区分通过、失败与无效证据', t => {
  const dir = mkdtempSync(join(tmpdir(), 'evolution-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'history.json');
  const script = fileURLToPath(new URL('../skills/luming-think-like-an-architect/scripts/evolution.mjs', import.meta.url));
  const input = history();
  function run(data) {
    writeFileSync(file, data);
    const result = spawnSync(process.execPath, [script, file], { encoding: 'utf8' });
    if (result.stdout) assert.equal(JSON.parse(result.stdout).exitCode, result.status);
    return result.status;
  }
  assert.equal(run(JSON.stringify(input)), 0);
  input.rounds[0].runs[0].results[0].actual = 9;
  assert.equal(run(JSON.stringify(input)), 1);
  assert.equal(run('{}'), 2);
  assert.equal(run('{'), 2);
});
