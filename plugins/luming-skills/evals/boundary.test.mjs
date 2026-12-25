import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkBoundary } from '../skills/luming-guardrails/scripts/boundary.mjs';

const rule = { from: 'page', to: 'store', includeTypes: false };
const mediated = { ...rule, via: 'api' };
const edge = (from, to, line) => ({ from, to, typeOnly: false, line });
const graph = (...edges) => ({ complete: true, nodes: ['page', 'api', 'store', 'helper'], edges });
const legal = [edge('page', 'api', 7), edge('api', 'store', 13)];

test('无路与全部经中介分别报告，未使用的中介不能证明覆盖', () => {
  assert.deepEqual(checkBoundary(graph(), rule), { status: 'pass', reason: 'no-path', path: [] });
  assert.deepEqual(checkBoundary(graph(), mediated), {
    status: 'unknown', reason: 'no-path-to-verify', path: [],
  });
  assert.deepEqual(checkBoundary(graph(...legal), mediated), {
    status: 'pass', reason: 'via-required', path: legal,
  });
  assert.deepEqual(checkBoundary(graph(...legal), rule), {
    status: 'violation', reason: 'forbidden-path', path: legal,
  });
});

test('合法路径与循环共存时仍找出最短旁路，保留每条边的行号', () => {
  const bypass = [edge('page', 'helper', 4), edge('helper', 'store', 8)];
  const input = graph(...legal, ...bypass, edge('helper', 'page', 5));
  assert.deepEqual(checkBoundary(input, mediated), { status: 'violation', reason: 'bypass', path: bypass });
  const direct = edge('page', 'store', 19);
  input.edges.push(direct);
  assert.deepEqual(checkBoundary(input, mediated).path, [direct]);
});

test('同一端点只检查非空回路，含自环和绕过中介的回路', () => {
  const cycle = { ...rule, to: 'page' };
  assert.equal(checkBoundary(graph(), cycle).reason, 'no-path');
  const loop = [legal[0], edge('api', 'page', 3)];
  assert.deepEqual(checkBoundary(graph(...loop), cycle).path, loop);
  const self = edge('page', 'page', 5);
  assert.deepEqual(checkBoundary(graph(...loop, self), { ...cycle, via: 'api' }).path, [self]);
});

test('仅类型和混合路径按逐边过滤，行号可省略', () => {
  const type = { from: 'page', to: 'store', typeOnly: true };
  const mixed = [{ ...legal[0], typeOnly: true }, legal[1]];
  for (const path of [[type], mixed]) {
    assert.equal(checkBoundary(graph(...path), rule).reason, 'no-path');
    assert.deepEqual(checkBoundary(graph(...path), { ...rule, includeTypes: true }).path, path);
  }
});

test('同名文件按完整标识区分，缺失端点与未扫描图不能通过', () => {
  const input = { complete: true, nodes: ['page', 'a/store', 'b/store'], edges: [edge('page', 'a/store', 2)] };
  assert.equal(checkBoundary(input, { ...rule, to: 'b/store' }).reason, 'no-path');
  assert.equal(checkBoundary(input, rule).reason, 'missing-endpoint');
  assert.equal(checkBoundary({ ...input, nodes: [], edges: [] }, rule).reason, 'missing-endpoint');
  assert.equal(checkBoundary(graph(), { ...mediated, via: 'absent' }).reason, 'missing-endpoint');
});

test('扫描缺口保留违规证据，已有合法路也不能证明全部合法', () => {
  const input = { ...graph(...legal), complete: false };
  assert.equal(checkBoundary(input, mediated).reason, 'incomplete');
  assert.equal(checkBoundary({ ...graph(), complete: false }, rule).reason, 'incomplete');
  assert.deepEqual(checkBoundary(input, rule), { status: 'violation', reason: 'forbidden-path', path: legal });
  const direct = edge('page', 'store', 2);
  input.edges.push(direct);
  assert.deepEqual(checkBoundary(input, mediated), { status: 'violation', reason: 'bypass', path: [direct] });
});

test('拒绝重复节点、隐式节点、错误字段和非法值', () => {
  for (const patch of [
    { complete: 'true' }, { nodes: ['page', 'store', 'page'] }, { nodes: ['page', 'store', ' '] },
    { edges: [edge('page', 'missing', 1)] }, { edges: [null] },
    { edges: [{ ...legal[0], typeOnly: 0 }] }, { edges: [edge('page', 'store', 0)] },
  ]) {
    assert.equal(checkBoundary({ ...graph(), ...patch }, rule).reason, 'invalid-input');
  }
  for (const patch of [{ from: '' }, { to: null }, { includeTypes: 1 }, { via: 'page' }, { vIa: 'api' }]) {
    assert.equal(checkBoundary(graph(), { ...rule, ...patch }).reason, 'invalid-input');
  }
});

test('深图按边数还原路径，避免递归栈溢出', () => {
  const nodes = Array.from({ length: 25000 }, (_, i) => String(i));
  const edges = nodes.slice(1).map((to, i) => edge(nodes[i], to, i + 1));
  const result = checkBoundary({ complete: true, nodes, edges }, { ...rule, from: '0', to: nodes.at(-1) });
  assert.equal(result.status, 'violation');
  assert.deepEqual(result.path, edges);
});

test('CLI 按判定退出并输出同一证据，解析失败退出 2', t => {
  const root = mkdtempSync(join(tmpdir(), 'boundary-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const script = fileURLToPath(new URL('../skills/luming-guardrails/scripts/boundary.mjs', import.meta.url));
  writeFileSync(join(root, 'rule.json'), JSON.stringify(mediated));
  const run = () => spawnSync(process.execPath, [script, 'graph.json', 'rule.json'], { cwd: root, encoding: 'utf8' });
  for (const [input, code] of [
    [graph(...legal), 0], [graph(edge('page', 'store', 18)), 1], [graph(), 2],
    [{ ...graph(...legal), complete: false }, 2],
  ]) {
    writeFileSync(join(root, 'graph.json'), JSON.stringify(input));
    const result = run();
    assert.equal(result.status, code, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), checkBoundary(input, mediated));
  }
  writeFileSync(join(root, 'graph.json'), '{');
  const result = run();
  assert.equal(result.status, 2);
  assert.equal(JSON.parse(result.stdout).reason, 'invalid-input');
});
