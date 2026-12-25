import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const scalar = value => value === null || ['boolean','string'].includes(typeof value) ||
  (Number.isFinite(value) && (!Number.isInteger(value) || Number.isSafeInteger(value)));
const maximum = 4096;

function requireInput(ok, reason) {
  if (!ok) throw new TypeError(reason);
}

function domain(spec) {
  requireInput(record(spec) && record(spec.factors) &&
    Object.keys(spec).every(k => ['factors','exclude','limit'].includes(k)), '需要 factors，可选 exclude 和 limit');
  const { factors, exclude = [], limit = maximum } = spec;
  const keys = Object.keys(factors);
  requireInput(keys.length > 0 && keys.length <= 12, '需要 1 到 12 个因素');
  requireInput(Number.isInteger(limit) && limit >= 1 && limit <= maximum, 'limit 应为 1 到 4096 的整数');
  let size = 1;
  for (const key of keys) {
    const values = factors[key];
    requireInput(key.trim() && Array.isArray(values) && values.length > 0 &&
      new Set(values).size === values.length && Array.from(values).every(scalar), '因素需要非空名称和互异的 JSON 标量');
    size *= values.length;
    requireInput(size <= maximum, '原始组合超过 4096，请先按业务等价类缩小输入域');
  }
  requireInput(Array.isArray(exclude) && exclude.every(pattern => record(pattern) &&
    Object.keys(pattern).length && Object.entries(pattern).every(([k,v]) =>
      Object.hasOwn(factors,k) && factors[k].includes(v))), 'exclude 只能列出已声明的因素和值');
  const allowed = input => !exclude.some(pattern =>
    Object.entries(pattern).every(([key,value]) => input[key] === value));
  const cases = [];
  function visit(i, pairs) {
    if (i === keys.length) {
      const input = Object.fromEntries(pairs);
      if (allowed(input)) cases.push(input);
      return;
    }
    const key = keys[i];
    for (const value of factors[key]) visit(i+1, [...pairs,[key,value]]);
  }
  visit(0, []);
  requireInput(cases.length, '排除条件没有留下合法输入');
  return { factors, keys, allowed, cases, limit };
}

// Cover the most still-unseen feasible pairs first. Ties use declaration order.
// Once pairs are exhausted, continue with remaining full combinations up to limit.
function schedule({ keys, cases, limit }) {
  const groups = new Map();
  for (const [i,input] of cases.entries()) {
    for (let a = 0; a < keys.length; a++) {
      for (let b = a + (keys.length > 1 ? 1 : 0); b < keys.length; b++) {
        const id = JSON.stringify([a,input[keys[a]],b,input[keys[b]]]);
        if (!groups.has(id)) groups.set(id, []);
        groups.get(id).push(i);
      }
    }
  }
  const memberships = cases.map(() => []);
  for (const group of groups.values()) for (const i of group) memberships[i].push(group);
  const scores = memberships.map(ms => ms.length);
  const selected = [];
  let covered = 0;
  while (selected.length < Math.min(limit,cases.length)) {
    let next = 0;
    for (let i = 1; i < scores.length; i++) if (scores[i] > scores[next]) next = i;
    selected.push(cases[next]);
    for (const group of memberships[next]) {
      if (!group.length) continue;
      covered++;
      for (const i of group) scores[i]--;
      group.length = 0;
    }
    scores[next] = -1;
  }
  return { legal: cases.length, complete: selected.length === cases.length,
    coverage: { strength: Math.min(2, keys.length), covered, total: groups.size }, cases: selected };
}

export function planCases(spec) {
  return schedule(domain(spec));
}

// The caller supplies a local, isolated oracle. A thrown error is never a counterexample.
export async function findCounterexample(spec, probe, shrinkLimit = 64) {
  requireInput(Number.isSafeInteger(shrinkLimit) && shrinkLimit >= 0, '缩减预算应为非负整数');
  const inputs = domain(spec);
  const { cases } = schedule(inputs);
  const trials = [];
  async function test(input, phase) {
    const failure = await probe({ ...input });
    requireInput(failure === null || (typeof failure === 'string' && failure.trim()), '探针应返回 null 或目标失败标识');
    trials.push({ phase, input, failure });
    return failure;
  }
  for (const initial of cases) {
    const target = await test(initial,'search');
    if (target === null) continue;
    let current = initial;
    let reductions = 0;
    let minimal = true;
    shrink: while (true) {
      for (const key of inputs.keys) {
        for (const value of inputs.factors[key]) {
          if (value === current[key]) break;
          const candidate = { ...current, [key]: value };
          if (!inputs.allowed(candidate)) continue;
          if (reductions >= shrinkLimit) { minimal = false; break shrink; }
          reductions++;
          if (await test(candidate,'shrink') === target) {
            current = candidate;
            continue shrink;
          }
        }
      }
      break;
    }
    const verified = await test(current,'replay') === target;
    return { status: verified ? 'found' : 'unstable', target, initial, input: current,
      locallyMinimal: verified && minimal, trials };
  }
  return { status: cases.length === inputs.cases.length ? 'no-failure' : 'incomplete', trials };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    if (process.argv.length !== 3) throw new Error('用法：node counterexamples.mjs spec.json');
    const plan = planCases(JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, '')));
    console.log(JSON.stringify(plan, null, 2));
    if (!plan.complete) process.exitCode = 2;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
