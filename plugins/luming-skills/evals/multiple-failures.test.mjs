import test from 'node:test';
import assert from 'node:assert/strict';
import { findFailures } from '../skills/luming-test-challenge/scripts/counterexamples.mjs';

const spec = { factors: { x: [0, 1, 2], y: [true, false] }, exclude: [{ x: 2, y: false }] };

test('共同见证只复验一次，另一输入的新故障仍能独立发现', async () => {
  const result = await findFailures(spec, ({ x }) => x === 0 ? ['a', 'b', 'a'] : ['c'], 10);
  assert.equal(result.complete, true);
  assert.equal(result.searched, 5);
  assert.equal(result.trials.length, 7);
  assert.deepEqual(result.findings.map(f => f.target), ['a', 'b', 'c']);
  assert.ok(result.findings.every(f => f.status === 'found'));
  assert.ok(!result.trials.some(({input}) => input.x === 2 && !input.y));
});

test('目标逐个确认，复验新出现的错误不能冒充原目标', async () => {
  let calls = 0;
  const result = await findFailures(spec, () => ++calls === 1 ? ['a', 'b'] : ['b', 'new'], 2);
  assert.deepEqual(result.findings.map(f => f.status), ['unstable', 'found']);
  assert.deepEqual(result.trials[1].failures, ['b', 'new']);
  assert.equal(result.complete, false);
});

test('限额覆盖所有复验，探针修改输入也不改记录', async () => {
  for (let budget = 2; budget <= 12; budget++) {
    const result = await findFailures(spec, input => {
      const id = String(input.x) + input.y;
      input.x = -1;
      return [id];
    }, budget);
    assert.equal(result.searched, Math.min(5, Math.floor(budget / 2)));
    assert.equal(result.trials.length, result.searched * 2);
    assert.ok(result.trials.every(t => t.input.x >= 0));
  }
  const limited = await findFailures({ ...spec, limit: 1 }, () => [], 10);
  assert.equal(limited.complete, false);
  assert.deepEqual(limited.findings, []);
  const clean = await findFailures(spec, () => [], 6);
  assert.ok(clean.complete);
  assert.equal(clean.trials.length, 5);
});

test('异常和非法标识不计检出', async () => {
  for (const value of [null, 'fail', [' '], [2], Array(1)]) {
    await assert.rejects(findFailures(spec, () => value, 2), TypeError);
  }
  await assert.rejects(findFailures(spec, () => [], 1), TypeError);
  await assert.rejects(findFailures(spec, () => { throw Error('fixture'); }, 4), /fixture/);
});
