// Synthetic workloads and limits for the decision rules, not product benchmarks.
import test from 'node:test';
import assert from 'node:assert/strict';

class Grid {}
class DerivedGrid extends Grid {}

function jumpToEnd(total, visible, { scan = false, fallback = false, template = false, grid = new Grid() } = {}) {
  const reads = [];
  const drawn = [];
  const controls = [];
  const first = total - visible;
  for (let row = scan ? 0 : first; row < total; row++) {
    reads.push(row);
    if (row < first) continue;
    for (const column of ['name', 'value']) {
      const cell = [row, column];
      if (fallback && (grid.constructor !== Grid || template)) controls.push(cell);
      else if (template && column === 'value') controls.push(cell);
      else drawn.push(cell);
    }
  }
  return { reads, drawn, controls };
}

test('随机定位末行，扩大总量不增加读取，扩大视口允许增加读取', () => {
  for (const visible of [2, 4]) {
    for (const total of [8, 80]) {
      const expected = Array.from({ length: visible }, (_, i) => total - visible + i);
      const direct = jumpToEnd(total, visible);
      const scanned = jumpToEnd(total, visible, { scan: true });
      assert.deepEqual(direct.reads, expected);
      assert.deepEqual(scanned.drawn, direct.drawn);
      assert.ok(scanned.reads.length > visible);
    }
  }
});

test('空派生和单列模板保留普通列批绘，结果相同也能发现整表回退', () => {
  const ordinary = jumpToEnd(8, 2);
  for (const template of [false, true]) {
    const expected = ordinary.drawn.filter(([, column]) => !template || column === 'name');
    const grid = template ? new Grid() : new DerivedGrid();
    const local = jumpToEnd(8, 2, { template, grid });
    const fallback = jumpToEnd(8, 2, { template, grid, fallback: true });
    assert.deepEqual(local.drawn, expected);
    assert.equal(local.controls.length, template ? 2 : 0);
    assert.deepEqual(fallback.controls, ordinary.drawn);
    assert.notDeepEqual(fallback.drawn, expected);
  }
});

test('备用池限额独立于活跃数量，离树后不留引用', () => {
  const spareLimit = 2;
  const withinBudget = ({ spare, attached, active }) =>
    spare <= spareLimit && (attached || spare + active === 0);
  assert.ok(withinBudget({ active: 5, spare: 2, attached: true }));
  assert.ok(!withinBudget({ active: 5, spare: 3, attached: true }));
  assert.ok(!withinBudget({ active: 0, spare: 1, attached: false }));
  assert.ok(withinBudget({ active: 0, spare: 0, attached: false }));
});

test('多轮中位数改善不能抵消长尾超限，跨轮反转需补测', () => {
  const limit = 20;
  const round = (typical, slow) => [...Array(98).fill(typical), slow, slow];
  const baseline = [round(10, 16), round(11, 17)];
  const candidates = [
    [round(8, 21), round(9, 22)],
    [round(8, 18), round(9, 19)],
    [round(8, 19), round(9, 21)],
  ];
  // 100 sorted samples per round, nearest-rank P50 and P99.
  for (const samples of candidates) {
    assert.ok(samples.every((frames, i) => frames[49] < baseline[i][49]));
  }
  const decisions = candidates.map(rounds => {
    const exceeded = rounds.filter(frames => frames[98] > limit).length;
    if (exceeded === rounds.length) return '超限';
    if (exceeded === 0) return '通过';
    return '补测';
  });
  assert.deepEqual(decisions, ['超限', '通过', '补测']);
});
