import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { planCases, findCounterexample, findWithinBudget } from '../skills/luming-test-challenge/scripts/counterexamples.mjs';

const spec = { factors: { a: [0,1], b: [0,1], c: [0,1] } };

test('总预算包括缩减和同输入复验，最后一个试探命中也不超支', async () => {
  for (const budget of [2, 3, 4, 5, 9, 12]) {
    const clean = await findWithinBudget(spec, () => null, budget);
    const target = clean.trials.at(-1).input;
    const seen = [];
    const result = await findWithinBudget(spec, x => {
      seen.push(x);
      return isDeepStrictEqual(x, target) ? 'target' : null;
    }, budget);
    assert.equal(result.status,'found');
    assert.ok(seen.length <= budget);
    assert.deepEqual(seen, result.trials.map(t => t.input));
    assert.deepEqual(seen.at(-1),result.input);
    assert.equal(result.trials.at(-1).phase,'replay');
    assert.deepEqual(result.input,target);
    assert.ok(seen.slice(0,-1).some(x => isDeepStrictEqual(x,result.input)));
  }
});

test('只够试探一次时仍跳过非法首项，对同一合法输入复验', async () => {
  const factors=Object.fromEntries(Array.from({length:12},(_,i)=>[i,[false,true]]));
  const s={factors,exclude:[{0:false}]};
  const result=await findWithinBudget(s, () => 'wrong', 2);
  assert.equal(result.status,'found');
  assert.deepEqual(Object.values(result.input),[true,...Array(11).fill(false)]);
  assert.deepEqual(result.trials.map(t=>t.phase),['search','replay']);
  assert.equal((await findCounterexample({...s,limit:1}, () => null)).status,'incomplete');
});

test('预算内按同一目标缩减，其他偏差不接替原失败', async () => {
  const result=await findWithinBudget(spec, x => x.b ? 'b' : (x.c ? 'c' : null), 12);
  assert.equal(result.status,'found');
  assert.equal(result.target,'b');
  assert.deepEqual(result.input,{a:0,b:1,c:0});
  assert.equal(result.locallyMinimal,true);
  assert.ok(result.trials.some(t=>t.phase==='shrink' && t.failure==='c'));
});

test('输入计划与执行总数分别生效，局部通过或复跑变化不可报成功', async () => {
  for (const bad of [0, 1, 2.5, Infinity, undefined]) {
    await assert.rejects(findWithinBudget(spec, () => null, bad), /总预算/);
  }
  const partial = await findWithinBudget(spec, () => null, 8);
  assert.equal(partial.status,'incomplete');
  assert.equal(partial.trials.length,7);
  assert.equal((await findWithinBudget(spec, () => null, 9)).status,'no-failure');
  assert.equal((await findWithinBudget({...spec,limit:2}, () => null, 9)).trials.length,2);
  let first=true;
  const unstable=await findWithinBudget(spec, () => first ? (first=false,'a') : 'b', 2);
  assert.equal(unstable.status,'unstable');
  await assert.rejects(findWithinBudget(spec, () => {throw Error('fixture')}, 9),/fixture/);
});

test('受限搜索避开排除项，优先保留可行配对，再补三项交互', async () => {
  const factors={a:[0,1,2], b:[0,1], c:[0,1], d:[0,1,2], e:[0,1]};
  const s={factors,exclude:[{a:2,b:0}]};
  const coverage=(xs,n)=>new Set(xs.flatMap(x=>Object.keys(x).reduce((ps,k)=>
    [...ps,...ps.map(p=>[...p,[k,x[k]]])],[[]]).filter(p=>p.length===n).map(p=>JSON.stringify(p))));
  const all=planCases(s).cases;
  const result=await findWithinBudget(s, () => null, 18);
  const xs=result.trials.map(t=>t.input);
  assert.equal(xs.length,17);
  assert.ok(xs.every(x=>x.a!==2 || x.b!==0));
  assert.deepEqual(coverage(xs,2),coverage(all,2));
  assert.ok(coverage(xs,3).size > coverage(all.slice(0,17),3).size);
});

test('用独立枚举核对两两覆盖，覆盖全部配对仍可能漏掉三因素故障', async () => {
  const short = { ...spec, limit: 4 };
  const p = planCases(short);
  assert.deepEqual(p, planCases(short));
  assert.equal(p.legal, 8);
  assert.equal(p.complete, false);
  assert.deepEqual(p.coverage, { strength:2, covered:12, total:12 });
  for (const [a,b] of ['ab','ac','bc']) {
    assert.deepEqual(new Set(p.cases.map(x => ''+x[a]+x[b])),new Set(['00','01','10','11']));
  }
  const missing = planCases(spec).cases.find(c => !p.cases.some(v => v.a===c.a && v.b===c.b && v.c===c.c));
  const oracle = x => x.a===missing.a && x.b===missing.b && x.c===missing.c ? 'wrong' : null;
  assert.equal((await findCounterexample(short,oracle)).status, 'incomplete');
  assert.equal((await findCounterexample(spec,oracle)).status, 'found');
});

test('只统计可行组合，保留 null、数字、布尔和文本的区别', async () => {
  const s = {factors:{a:[null,0,'0',false],b:[1,2]}, exclude:[{a:0},{a:null,b:2}]};
  const p = planCases(s);
  assert.equal(p.legal, 5);
  assert.equal(p.coverage.total, 5);
  assert.equal(p.complete, true);
  assert.ok(p.cases.every(x => x.a!==0 && !(x.a===null && x.b===2)));
  assert.deepEqual(planCases({factors:{one:[false,true]}}).coverage,{strength:1,covered:2,total:2});
  const out = await findCounterexample(s,async input=>{input.a=0;return null;});
  assert.equal(out.status,'no-failure');
  assert.deepEqual(out.trials.map(t=>t.input),p.cases);
});

test('缩减只接受同一故障并重新执行，预算耗尽不声称最小', async () => {
  const oracle = x => x.b ? 'lost' : null;
  const result = await findCounterexample(spec,oracle);
  assert.equal(result.status,'found');
  assert.equal(result.target,'lost');
  assert.deepEqual(result.initial,{a:0,b:1,c:1});
  assert.deepEqual(result.input,{a:0,b:1,c:0});
  assert.equal(result.locallyMinimal,true);
  const other = await findCounterexample(spec, x => !x.b ? null : x.c ? 'lost' : 'other');
  assert.ok(other.trials.some(t=>t.failure==='other' && t.phase==='shrink'));
  assert.equal(other.input.c,1);
  assert.equal(result.trials.at(-1).phase,'replay');
  const limited=await findCounterexample(spec,oracle,0);
  assert.equal(limited.locallyMinimal,false);
  assert.deepEqual(limited.input,limited.initial);
  const restricted=await findCounterexample({...spec,exclude:[{a:0,b:1}]},oracle);
  assert.equal(restricted.input.a,1);
  assert.ok(restricted.trials.every(t=>!(t.input.a===0 && t.input.b===1)));
});

test('重放不一致、漏返回与夹具异常都不能充当已证实反例', async () => {
  let first=true;
  const result=await findCounterexample(spec,()=>{if(first){first=false;return 'once';}return null;});
  assert.equal(result.status,'unstable');
  assert.equal(result.locallyMinimal,false);
  await assert.rejects(findCounterexample(spec,()=>undefined));
  await assert.rejects(findCounterexample(spec,async()=>{throw Error('fixture');}),/fixture/);
  await assert.rejects(findCounterexample(spec,()=>null,-1));
});

test('拒绝空域、超预算和写错的约束，不能悄悄少测', () => {
  for (const s of [{}, {factors:{}}, {factors:{x:[1,1]}}, {factors:{x:[{}]}},
    {factors:{x:[2 ** 53]}},
    {...spec,limit:0}, {...spec,limt:2}, {...spec,exclude:[{d:0}]}, {...spec,exclude:[{}]},
    {...spec,exclude:[{a:0},{a:1}]}, {factors:{x:Array.from({length:4097},(_,i)=>i)}}]) {
    assert.throws(()=>planCases(s));
  }
});

test('文档输入可在独立目录运行，部分计划与非法输入都不能报全量', t => {
  const dir=mkdtempSync(join(tmpdir(),'组合 对照-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const path=join(dir,'spec.json');
  const here=new URL('../skills/luming-test-challenge/',import.meta.url);
  const example=readFileSync(new URL('references/counterexamples.md',here),'utf8').match(/~~~json\s*([\s\S]*?)~~~/)[1];
  const run=s=>{
    writeFileSync(path,s);
    return spawnSync(process.execPath,[fileURLToPath(new URL('scripts/counterexamples.mjs',here)),path],{cwd:dir,encoding:'utf8'});
  };
  const normal=run(example);
  assert.equal(normal.status,0);
  assert.deepEqual(JSON.parse(normal.stdout),planCases(JSON.parse(example)));
  const short=run(JSON.stringify({...spec,limit:2}));
  assert.equal(short.status,2);
  assert.equal(JSON.parse(short.stdout).complete,false);
  const invalid=run('{');
  assert.equal(invalid.status,2);
  assert.equal(invalid.stdout,'');
});
