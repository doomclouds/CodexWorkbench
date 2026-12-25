import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';

function requireThat(ok, message) {
  if (!ok) throw new Error(message);
}

function name(value) {
  return typeof value === 'string' && value.trim() === value && value.length > 0;
}

function orderGroup(group) {
  const { events, before = [] } = group;
  requireThat(Array.isArray(events) && events.length > 0 && events.length <= 24 &&
    events.every(e => name(e) && !e.includes('>')) && new Set(events).size === events.length,
    'events 需要 1 至 24 个不同的事件名，不能含 >');
  requireThat(Array.isArray(before) && before.every(pair => Array.isArray(pair) &&
    pair.length === 2 && pair.every(e => events.includes(e))), 'before 只能引用同组事件对');
  const needs = new Map(events.map(e => [e, new Set()]));
  for (const [first, last] of before) needs.get(last).add(first);
  // Check cycles even in a group the exploration budget will never reach.
  const remaining = new Set(events);
  while (remaining.size) {
    const next = [...remaining].find(e => [...needs.get(e)].every(p => !remaining.has(p)));
    requireThat(next, 'before 存在环，无法生成合法顺序');
    remaining.delete(next);
  }
  return needs;
}

function* visit(needs, prefix = []) {
  if (prefix.length === needs.size) {
    yield prefix;
    return;
  }
  for (const [event, predecessors] of needs) {
    if (prefix.includes(event) || ![...predecessors].every(e => prefix.includes(e))) continue;
    yield* visit(needs, [...prefix, event]);
  }
}

export function makePlan({ scenario, groups, observe, limit = 4096 }) {
  requireThat(name(scenario) && Array.isArray(groups) && groups.length, '需指定 scenario 和 groups');
  requireThat(Number.isInteger(limit) && limit >= 1 && limit <= 4096, 'limit 须为 1 至 4096 的整数');
  const schedules = groups.map(orderGroup);
  requireThat(Array.isArray(observe) && observe.length && observe.every(o =>
    name(o.field) && schedules.some(group => group.has(o.event))), 'observe 须指明已声明事件及观察字段');
  requireThat(schedules.every(g => observe.some(o => g.has(o.event))), '每组至少需要一个观察点');
  const cases = [];
  const ids = new Set();
  for (const group of schedules) {
    for (const events of visit(group)) {
      const id = events.join('>');
      if (ids.has(id)) continue;
      if (cases.length === limit) return { scenario, groups, limit, complete: false, observe, cases };
      ids.add(id);
      cases.push({ id, events });
    }
  }
  return { scenario, groups, limit, complete: true, observe, cases };
}

function indexRun(plan, run) {
  requireThat(run.scenario === plan.scenario && [run.runId, run.fixture, run.subject].every(name),
    '场景不符或缺少运行、夹具和被测版本身份');
  for (const [built, loaded] of [['artifact', 'loaded'], ['testArtifact', 'testLoaded']]) {
    requireThat(typeof run[built] === 'string' && /^[a-f0-9]{64}$/i.test(run[built]) &&
      typeof run[loaded] === 'string' && run[built].toLowerCase() === run[loaded].toLowerCase(),
      `${run.runId} 的构建与加载摘要缺失或不符：${built} / ${loaded}`);
  }
  requireThat(Array.isArray(run.cases), '缺少 cases');
  const ids = new Set(plan.cases.map(c => c.id));
  const index = new Map();
  for (const c of run.cases) {
    requireThat(ids.has(c.id) && !index.has(c.id), `${run.runId} 出现计划外或重复的路径：${c.id}`);
    index.set(c.id, c);
  }
  return index;
}

function inspect(c, path, side, observe, gaps) {
  const gap = reason => gaps.push({ id: path.id, side, reason });
  if (!c) {
    gap('没有命中该路径');
    return null;
  }
  const { processed, observations, stop, reason } = c;
  if (!Array.isArray(processed) || !isDeepStrictEqual(processed, path.events.slice(0, processed.length)) ||
      !Array.isArray(observations) || !['complete', 'terminal', 'blocked'].includes(stop) ||
      (stop === 'complete' ? processed.length !== path.events.length : !name(reason))) {
    gap('执行顺序、停止状态或观察记录无效');
    return null;
  }
  if (stop === 'blocked') gap(reason);
  const values = new Map();
  const ambiguous = new Set();
  let last = 1;
  for (const o of observations) {
    if (!o || !Number.isInteger(o.at) || o.at < last || o.at > processed.length ||
        !name(o.field) || !Object.hasOwn(o, 'value')) {
      gap('观察点无效或记录乱序');
      continue;
    }
    const key = JSON.stringify([o.at, o.field]);
    if (values.has(key) || ambiguous.has(key)) {
      gap('同一步重复记录同一字段，请用有序数组表示事件流');
      ambiguous.add(key);
      values.delete(key);
      continue;
    }
    values.set(key, o);
    last = o.at;
  }
  let reached = false;
  for (const { event, field } of observe) {
    const at = processed.indexOf(event) + 1;
    if (!at) continue;
    reached = true;
    if (!values.has(JSON.stringify([at, field]))) gap(`缺少观察：${event} / ${field}`);
  }
  if (stop === 'terminal' && !reached) gap('提前终止前未触达任何必查事件');
  return { values, processed, stop, reason };
}

export function compare(plan, left, right) {
  requireThat(isDeepStrictEqual(plan, makePlan(plan)), '计划与声明不符，请重新生成');
  requireThat(left.fixture === right.fixture && left.runId !== right.runId, '夹具不一致或复用了同一次运行');
  const a = indexRun(plan, left);
  const b = indexRun(plan, right);
  const gaps = [];
  const differences = [];
  const coverage = [];
  if (!plan.complete) gaps.push({ reason: '已达枚举上限，还有未生成的顺序' });
  for (const path of plan.cases) {
    const l = inspect(a.get(path.id), path, 'left', plan.observe, gaps);
    const r = inspect(b.get(path.id), path, 'right', plan.observe, gaps);
    const stopInfo = s => s && ({
      stop: s.stop, reason: s.reason, processed: s.processed,
      remaining: path.events.slice(s.processed.length),
    });
    coverage.push({ id: path.id, left: stopInfo(l), right: stopInfo(r) });
    if (!l || !r) continue;
    if (l.stop !== r.stop || l.reason !== r.reason || l.processed.length !== r.processed.length) {
      gaps.push({ id: path.id, reason: '双方停止位置或原因不同，后续步骤不可比' });
    }
    const deltas = [];
    for (const key of new Set([...l.values.keys(), ...r.values.keys()])) {
      const x = l.values.get(key);
      const y = r.values.get(key);
      if (!x || !y) {
        gaps.push({ id: path.id, reason: `只有一方记录了 ${key}` });
      } else if (!isDeepStrictEqual(x.value, y.value)) {
        deltas.push({ at: x.at, field: x.field, left: x.value, right: y.value });
      }
    }
    if (deltas.length) {
      const first = deltas[0].at;
      differences.push({ id: path.id, first, prefix: path.events.slice(0, first), deltas });
    }
  }
  const identity = ({ runId, subject, artifact, testArtifact }) => ({ runId, subject, artifact, testArtifact });
  return { scenario: plan.scenario, fixture: left.fixture, left: identity(left), right: identity(right),
    completePlan: plan.complete, coverage, differences, gaps };
}

function read(file) {
  return JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [command, ...paths] = process.argv.slice(2);
    let result;
    if (command === 'plan' && paths.length === 1) {
      result = makePlan(read(paths[0]));
      if (!result.complete) process.exitCode = 2;
    } else if (command === 'compare' && paths.length === 3) {
      result = compare(...paths.map(read));
      process.exitCode = result.gaps.length ? 2 : result.differences.length ? 1 : 0;
    } else {
      throw new Error('用法：plan spec.json 或 compare plan.json left.json right.json');
    }
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
