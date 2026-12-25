// Small independent models for testing the acceptance criteria, not UI timings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { findCounterexample } from '../skills/luming-test-challenge/scripts/counterexamples.mjs';

test('存量一样，精确收缩仍会在边界反复分配。备用容量和双阈值分别验证', () => {
  function run(policy, demand) {
    let allocated = 0;
    let capacity = 0;
    return demand.map(active => {
      const next = policy(active, capacity);
      allocated += Math.max(next - capacity, 0);
      capacity = next;
      return { active, capacity, allocated };
    });
  }
  const exact = n => n;
  const spare = n => n === 0 ? 0 : n + 1;
  const hysteresis = (n, cap) => n === 0 || n > cap || cap - n > 1 ? n : cap;
  const demand = [3, 4, 3, 4, 3, 4, 1, 0];
  const tight = run(exact, demand);
  // Holding a fixed margin while resizing every frame just moves the boundary.
  const padded = run(spare, demand);
  const retained = run(hysteresis, demand);
  assert.deepEqual([tight, padded, retained].map(xs => xs.at(-1).allocated), [6, 7, 4]);
  assert.deepEqual(retained.map(x => x.capacity), [3, 4, 4, 4, 4, 4, 1, 0]);
  assert.equal(padded[0].capacity, padded[2].capacity);
  assert.notEqual(retained[0].capacity, retained[2].capacity);
  assert.ok(retained.every(({active,capacity}) => active <= capacity && capacity <= active+1));
});

test('回收后按新位置校验与写入，旧回执不能跟着迁移', async () => {
  const spec = { factors: { move:[false,true], value:[1,2], late:[false,true] } };
  function evaluate({move,value,late}, captureFirst, checkOwner) {
    const view = { address:'old', version:0 };
    const start = { ...view };
    const log = [];
    const commit = () => {
      const target = captureFirst ? start.address : view.address;
      if (value <= (target === 'old' ? 2 : 1)) log.push(target);
    };
    if (move) Object.assign(view, { address:'new', version:1 });
    commit();
    if (late && (!checkOwner || start.version === view.version)) log.push('receipt');
    const expected = move ? (value === 1 ? ['new'] : []) : (late ? ['old','receipt'] : ['old']);
    return JSON.stringify(log) === JSON.stringify(expected) ? null : 'wrong-target';
  }
  for (const [capture,owner] of [[true,true],[false,false],[false,true]]) {
    const result=await findCounterexample(spec,x=>evaluate(x,capture,owner));
    if (!capture && owner) assert.equal(result.status,'no-failure');
    else {
      assert.equal(result.status,'found');
      assert.equal(result.input.move,true);
      assert.equal(result.input.late,!owner);
    }
  }
});

test('内容身份不变仍可能反复挂载，通用池不能接管活动对象', () => {
  const keep = new Set(['focused','editing','menu','custom']);
  function cycle(remount, exclude) {
    const row = ['plain', ...keep].map(role => ({ role, address:0 }));
    let mounts = row.length;
    for (const address of [1,2,0]) {
      for (const view of row) {
        if (exclude && keep.has(view.role)) continue;
        view.address=address;
        if (remount) mounts++;
      }
      if (row.some(x => keep.has(x.role) && x.address !== 0)) return 'moved-active';
    }
    return { live:row.length, mounts };
  }
  assert.equal(cycle(false,false),'moved-active');
  assert.deepEqual(cycle(true,true),{live:5,mounts:8});
  assert.deepEqual(cycle(false,true),{live:5,mounts:5});
});

test('发布后的旧快照不随补读变化，延迟读取仍需核对源版本', () => {
  function publish(copy) {
    const source = { first:1, second:2 };
    const pending = new Map([['first',source.first]]);
    const prior = copy ? new Map(pending) : pending;
    source.second = 3;
    pending.set('second',source.second);
    return [prior.has('second'),pending.get('second')];
  }
  assert.deepEqual(publish(false),[true,3]);
  assert.deepEqual(publish(true),[false,3]);
  // A correctly isolated published map cannot reconstruct the uncaptured 2.
});

test('仅用可见列会丢掉扩窗预绘，额外挂载整行又增加模板成本', () => {
  const viewport = 85;
  const columns = [48,48,24,80];
  function render(prefetch, extraRow) {
    let width=0, i=0;
    while (width < viewport) width += columns[i++];
    if (prefetch) width+=columns[i];
    return { width, templates:2+Number(extraRow) };
  }
  const enough = frame => frame.width >= 112 && frame.templates === 2;
  assert.equal(enough(render(false,false)),false);
  assert.equal(enough(render(true,true)),false);
  assert.equal(enough(render(true,false)),true);
});

test('显示通知可合并，结构顺序、跨区依赖与换源隔离都不能丢', () => {
  function run({ collapse=false, localOnly=false, cancel=true }) {
    const events=[];
    const dirty=new Set();
    const pending=[];
    let version=0;
    function flush() {
      const targets=[...dirty];
      const source=version;
      pending.push(()=>{ if (!cancel || source===version) events.push(...targets); });
      dirty.clear();
    }
    dirty.add('old');
    flush();
    version++;
    for (const key of ['left','left','right']) {
      dirty.add(key);
      if (key==='left' && !localOnly) dirty.add('frozen');
    }
    for (const move of ['insert','move']) {
      if (collapse) events.length=0;
      events.push(move);
    }
    flush();
    pending.forEach(f=>f());
    return events;
  }
  const expected=['insert','move','left','frozen','right'];
  assert.deepEqual(run({}),expected);
  for (const change of [{collapse:true},{localOnly:true},{cancel:false}]) {
    assert.notDeepEqual(run(change),expected);
  }
});

test('分组先校正预热偏移。最高代回收总数无法解释每次长尾', () => {
  const warmup=3;
  const frames = Array.from({length:200},(_,i) => ({
    time:(warmup+i)%20===0 ? 60 : 8, gen2:i===10 ? 1 : 0,
  }));
  const times=frames.map(f=>f.time).sort((a,b)=>a-b);
  const select=offset=>frames.filter((_,i)=>(i+offset)%20===0);
  assert.equal(times[Math.ceil(times.length*.5)-1],8);
  assert.equal(times[Math.ceil(times.length*.99)-1],60);
  assert.ok(select(0).every(f=>f.time===8));
  assert.equal(select(warmup).length,10);
  assert.ok(select(warmup).every(f=>f.time===60 && f.gen2===0));
});
