import assert from 'node:assert/strict';
import test from 'node:test';
import { compare, makePlan } from '../skills/luming-verify-interleavings/scripts/interleavings.mjs';

const spec = {
  scenario: 'handoff',
  groups: [{ events: ['B', 'R', 'C'] }, { events: ['B', 'R', 'U'] }],
  observe: ['C', 'U'].map(event => ({ event, field: 'phase' })),
};
const plan = makePlan(spec);

function run(runId) {
  return {
    runId, scenario: spec.scenario, subject: 'ref', fixture: 'same',
    artifact: 'a'.repeat(64), loaded: 'a'.repeat(64),
    testArtifact: 'b'.repeat(64), testLoaded: 'b'.repeat(64),
    cases: plan.cases.map(({ id, events }) => ({
      id, processed: [...events], stop: 'complete',
      observations: [{ at: events.findIndex(e => /[CU]/.test(e)) + 1, field: 'phase', value: 'ready' }],
    })),
  };
}

test('分别枚举互斥应答，尊重先后约束，预算截断不能算全量', () => {
  assert.equal(plan.cases.length, 12);
  const restricted = makePlan({ ...spec, observe: [spec.observe[0]], groups: [{...spec.groups[0], before: [['B','R']]}] });
  assert.deepEqual(restricted.cases.map(x => x.id), ['B>R>C','B>C>R','C>B>R']);
  const short = makePlan({...spec, limit: 3});
  assert.equal(short.complete, false);
  const trim = id => ({...run(id), cases: run(id).cases.slice(0, 3)});
  assert.equal(compare(short, trim('one'), trim('two')).gaps.length, 1);
  assert.equal(makePlan({...spec, limit: 12}).complete, true);
  assert.throws(() => makePlan({...spec, groups:[{events:['C','R'],before:[['C','R'],['R','C']]}]}));
  assert.throws(() => makePlan({...spec, groups:[{events:['C','C']}]}));
  assert.throws(() => makePlan({...spec, observe:[{event:'Z',field:'phase'}]}));
});

test('同一终态不能覆盖中途错误，比较不依赖用例排列或对象键顺序', () => {
  const a = run('one'), b = run('two');
  const x = a.cases.find(c => c.id === 'B>C>R'), y = b.cases.find(c => c.id === x.id);
  x.observations.push({ at:3, field:'final', value:{phase:'paused', count:1} });
  y.observations.push({ at:3, field:'final', value:{count:1, phase:'paused'} });
  b.cases.reverse();
  assert.deepEqual(compare(plan,a,b).differences, []);
  y.observations[0].value = 'running';
  const result = compare(plan,a,b);
  assert.deepEqual(result.gaps, []);
  assert.deepEqual(result.differences, [{id:'B>C>R',first:2,prefix:['B','C'],
    deltas:[{at:2,field:'phase',left:'ready',right:'running'}]}]);
});

test('运行、夹具或产物身份错误，以及重复命中和删改计划均拒绝', () => {
  const a = run('one'), b = run('two');
  for (const patch of [{runId:'one'},{fixture:'other'},{scenario:'new'},
    {testLoaded:'c'.repeat(64)}, {loaded:''}, {cases:[...b.cases,b.cases[0]]}]) {
    assert.throws(() => compare(plan,a,{...b,...patch}));
  }
  assert.throws(() => compare({...plan,cases:[]},a,b));
});

test('保留已观察差异，同时报告未命中、错误顺序、阻塞和缺失观察点', () => {
  const b = run('two');
  b.cases[0].observations[0].value = null;
  b.cases[1].processed.reverse();
  b.cases[2].observations = [];
  b.cases[3].observations.push(b.cases[3].observations[0]);
  b.cases[4].stop = 'blocked';
  b.cases[4].reason = 'timeout';
  b.cases.pop();
  const result = compare(plan,run('one'),b);
  assert.equal(result.differences.length,1);
  for (const i of [1,2,3,4,11]) assert.ok(result.gaps.some(g => g.id === plan.cases[i].id));
  assert.ok(compare(plan,run('one'),{...b,cases:[]}).gaps.length >= 12);
});

test('提前终止保留后缀，未触达任何必查事件时不能报一致', () => {
  const a = run('one'), b = run('two');
  for (const data of [a,b]) {
    Object.assign(data.cases.find(c => c.id === 'U>B>R'), {processed:['U'],stop:'terminal',reason:'pending'});
  }
  const result = compare(plan,a,b);
  assert.deepEqual(result.gaps, []);
  assert.deepEqual(result.coverage.find(c => c.id === 'U>B>R').left.remaining, ['B','R']);
  for (const data of [a,b]) {
    Object.assign(data.cases.find(c => c.id === 'B>U>R'), {processed:['B'],observations:[],stop:'terminal',reason:'done'});
  }
  assert.ok(compare(plan,a,b).gaps.length);
});

test('合法终止只核对已执行事件，已执行的读数缺失仍须报告', () => {
  const p = makePlan({...spec, observe:[...spec.observe, {event:'R',field:'result'}]});
  const a = run('one'), b = run('two');
  for (const data of [a,b]) {
    for (const c of data.cases) {
      if (c.id === 'U>B>R') {
        Object.assign(c,{processed:['U'],stop:'terminal',reason:'settled'});
      } else {
        c.observations.push({at:c.processed.indexOf('R')+1,field:'result',value:true});
        c.observations.sort((x,y) => x.at-y.at);
      }
    }
  }
  const trace = data => data.cases.find(c => c.id === 'U>B>R');
  assert.deepEqual(compare(p,a,b).gaps, []);
  trace(b).observations = [];
  assert.deepEqual(compare(p,a,b).gaps.filter(g => g.side === 'right'), [
    {id:'U>B>R',side:'right',reason:'缺少观察：U / phase'},
  ]);
  Object.assign(trace(b),{processed:['U','B','R'],stop:'complete',reason:undefined,
    observations:[{at:1,field:'phase',value:'changed'}, {at:3,field:'result',value:true}]});
  const asymmetric = compare(p,a,b);
  assert.equal(asymmetric.differences[0].first,1);
  assert.ok(asymmetric.gaps.some(g => g.id === 'U>B>R' && g.reason.includes('停止')));
  assert.deepEqual(asymmetric.coverage.find(c => c.id === 'U>B>R').left.remaining, ['B','R']);
  trace(b).observations.pop();
  assert.ok(compare(p,a,b).gaps.some(g => g.side === 'right' && g.reason.includes('R / result')));
});

test('后续损坏的记录不能冲掉已观察到的差异；重复字段不能作为判据', () => {
  const a = run('one'), b = run('two');
  const trace = b.cases.find(c => c.id === 'C>B>R');
  trace.observations[0].value = 'running';
  trace.observations.push({at:2,field:'incomplete'});
  const result = compare(plan,a,b);
  assert.equal(result.differences[0].first, 1);
  assert.ok(result.gaps.length);
  trace.observations[1] = {at:1,field:'phase',value:'ready'};
  const duplicate = compare(plan,a,b);
  assert.deepEqual(duplicate.differences, []);
  assert.ok(duplicate.gaps.length);
});
