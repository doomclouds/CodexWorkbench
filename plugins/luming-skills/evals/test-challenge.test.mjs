import test from 'node:test';
import assert from 'node:assert/strict';
import { compare } from '../skills/luming-test-challenge/scripts/compare.mjs';

function sample() {
  const suites = { baseline: { id: 'old', executed: 1 }, candidate: { id: 'new', executed: 2 } };
  function scenario(id, kind, left, right) {
    function run(suite, caught) {
      return {
        subject: id, suite: suite.id, executed: suite.executed, skipped: 0, complete: true,
        exit: caught ? 1 : 0, evidence: 'run.log',
        failures: caught ? [{ kind: 'assertion', assertion: 'readback', evidence: 'run.log:7' }] : [],
      };
    }
    return { id, kind, targets: ['readback'], baseline: run(suites.baseline, left), candidate: run(suites.candidate, right) };
  }
  return { suites, cases: [
    scenario('base', 'correct', false, false), scenario('same', 'legal', false, false),
    scenario('a', 'fault', false, true), scenario('b', 'fault', true, false),
    scenario('c', 'fault', true, true), scenario('d', 'fault', false, false),
  ] };
}

test('原有保护、增减和漏检分别列出', () => {
  assert.deepEqual(compare(sample()).rows.map(r => r.verdict),
    ['accepted', 'accepted', 'added', 'lost', 'retained', 'uncovered']);
});

test('合法改写被拦时，暂停比较并保留具体失败方', () => {
  const input = sample();
  input.cases[1].candidate = { ...input.cases[2].candidate, subject: 'same' };
  const result = compare(input);
  assert.deepEqual(result.blocked, ['candidate']);
  assert.equal(result.rows[1].verdict, 'false-positive');
  assert.equal(result.rows[2].verdict, 'unknown');
});

test('运行身份、命中数和失败依据缺失时拒绝判定', () => {
  for (const patch of [
    { subject: 'base' }, { suite: 'old' }, { executed: 0 }, { executed: 1 },
    { complete: false }, { skipped: 1 }, { exit: 0 }, { failures: [] },
    { failures: [{ kind: 'timeout', assertion: 'readback', evidence: 'log' }] },
    { failures: [{ kind: 'assertion', assertion: 'other', evidence: 'log' }] },
  ]) {
    const input = sample();
    Object.assign(input.cases[2].candidate, patch);
    assert.equal(compare(input).rows[2].verdict, 'unknown');
    assert.equal(compare(input).rows[3].verdict, 'lost');
  }
});

test('缺失对照或重复标识不能产生结论', () => {
  const input = sample();
  input.cases[1].id = 'base';
  assert.throws(() => compare(input));
  input.cases.splice(1, 1);
  assert.throws(() => compare(input));
});

test('同一个套件标识不能证明保护变化', () => {
  const input = sample();
  input.suites.candidate.id = input.suites.baseline.id;
  for (const c of input.cases) c.candidate.suite = input.suites.candidate.id;
  assert.throws(() => compare(input), /标识/);
});

test('一个用例可以记录多条独立的软断言', () => {
  const input = sample();
  const row = input.cases[3];
  row.targets.push('unchanged');
  row.baseline.failures.push({kind:'assertion', assertion:'unchanged', evidence:'run.log:8'});
  assert.equal(compare(input).rows[3].verdict, 'lost');
});
