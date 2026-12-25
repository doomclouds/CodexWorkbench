import test from 'node:test';
import assert from 'node:assert/strict';
import { check } from '../skills/luming-rule-check/scripts/check.mjs';

const rule = 'R42';
const file = 'C:/src/target.cs';
const error = 'C:\\src\\target.cs(7,3): error R42: forbidden [app.csproj]';
const deny = { id: 'bad', file, role: 'deny', hits: 1, metadata: '', build: 'complete', exit: 1, log: error + '\n1 Error(s)' };
const allow = { ...deny, id: 'good', role: 'allow', log: '0 个错误', exit: 0 };
const assess = (...cases) => check({ rule, project: 'app.csproj', cases });

test('同一诊断重复打印，按文件、位置和规则核对', () => {
  const result = assess({ ...deny, log: error + '\n' + error + '\n1 个错误' }, allow);
  assert.equal(result.verdict, 'confirmed');
  assert.equal(result.approval, 'unknown');
  assert.deepEqual(result.cases[0].matches.map(m => m.line), [1, 2]);
});

test('缺少对照或仅有加载记录时保留未知', () => {
  assert.equal(assess(allow).verdict, 'inconclusive');
  assert.equal(assess(deny).verdict, 'inconclusive');
  assert.equal(assess({ ...deny, log: 'Loaded R42' }, allow).verdict, 'inconclusive');
});

test('错误文件、编号、无关编译错误和不完整构建均不能证明阻断', () => {
  for (const patch of [
    { file: 'C:/other/target.cs' }, { log: deny.log.replace('app.csproj', 'other.csproj') }, { log: deny.log.replace('R42', 'R420') },
    { log: deny.log + '\nerror CS123: unrelated' }, { log: error },
    { exit: 0 }, { hits: 0 }, { hits: 2 }, { build: 'timeout' }, { metadata: null },
  ]) {
    assert.equal(assess({ ...deny, ...patch }, allow).verdict, 'inconclusive');
  }
});

test('警告与阻断不同，合法诊断单列', () => {
  const warning = { ...deny, log: deny.log.replace('error', 'warning').replace('1 Error', '0 Error'), exit: 0 };
  assert.equal(assess(warning, allow).verdict, 'not-blocked');
  assert.equal(assess(deny, { ...warning, role: 'allow', id: 'other' }).verdict, 'legal-diagnostic');
});

test('未知授权范围保留单独观察，重复样例拒绝', () => {
  const probe = { ...allow, id: 'probe', role: 'probe', metadata: 'true' };
  const result = assess(deny, allow, probe);
  assert.equal(result.verdict, 'confirmed');
  assert.equal(result.cases[2].metadata, 'true');
  assert.throws(() => assess(deny, deny), /重复/);
});

test('目标文件的警告无法绑定到单一工程时不把合法样例算作通过', () => {
  for (const suffix of ['', ' [app.csproj::TargetFramework=net10.0]']) {
    const log = file + '(7,3): warning R42: unexpected' + suffix + '\n0 Error(s)';
    assert.equal(assess(deny, { ...allow, log }).verdict, 'inconclusive');
  }
});
