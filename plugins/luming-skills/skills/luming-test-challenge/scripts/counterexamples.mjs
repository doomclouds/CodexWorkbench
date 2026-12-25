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

// Each group represents one feasible interaction. Remove it after its first hit.
function schedule({ keys, cases, limit }, preferTriples = false) {
  const groups = new Map();
  const triples = new Map();
  function add(map, parts, index) {
    const id = JSON.stringify(parts);
    if (!map.has(id)) map.set(id, []);
    map.get(id).push(index);
  }
  for (const [i,input] of cases.entries()) {
    for (let a = 0; a < keys.length; a++) {
      for (let b = a + (keys.length > 1 ? 1 : 0); b < keys.length; b++) {
        const pair = [a,input[keys[a]],b,input[keys[b]]];
        add(groups, pair, i);
        if (preferTriples) {
          for (let c = b+1; c < keys.length; c++) add(triples, [...pair,c,input[keys[c]]], i);
        }
      }
    }
  }
  function index(map) {
    const memberships = cases.map(() => []);
    for (const group of map.values()) for (const i of group) memberships[i].push(group);
    const scores = memberships.map(ms => ms.length);
    function cover(next) {
      for (const group of memberships[next]) {
        if (!group.length) continue;
        for (const i of group) scores[i]--;
        group.length = 0;
      }
      scores[next] = -1;
    }
    return { scores, cover };
  }
  const pairs = index(groups);
  const tie = preferTriples ? index(triples) : null;
  const selected = [];
  let covered = 0;
  while (selected.length < Math.min(limit,cases.length)) {
    let next = 0;
    for (let i = 1; i < cases.length; i++) {
      if (pairs.scores[i] > pairs.scores[next] ||
          (tie && pairs.scores[i] === pairs.scores[next] && tie.scores[i] > tie.scores[next])) next = i;
    }
    selected.push(cases[next]);
    covered += pairs.scores[next];
    pairs.cover(next);
    tie?.cover(next);
  }
  return { legal: cases.length, complete: selected.length === cases.length,
    coverage: { strength: Math.min(2, keys.length), covered, total: groups.size }, cases: selected };
}

export function planCases(spec) {
  return schedule(domain(spec));
}

// Keep looking after the first witness. Reserve one replay per distinct witness input.
export async function findFailures(spec, probe, maxCalls) {
  requireInput(Number.isSafeInteger(maxCalls) && maxCalls >= 2, '总预算至少为两次调用，需留一次复验');
  const inputs = domain(spec);
  inputs.limit = Math.min(inputs.limit, maxCalls - 1);
  const trials = [], witnesses = [], seen = new Set();
  async function observe(input, phase) {
    const result = await probe({ ...input });
    requireInput(Array.isArray(result) && Array.from(result).every(id =>
      typeof id === 'string' && id.trim()), '探针应返回失败标识数组，无失败用空数组');
    const failures = [...new Set(result)];
    trials.push({ phase, input, failures });
    return failures;
  }
  for (const input of schedule(inputs, inputs.keys.length >= 3).cases) {
    if (trials.length + witnesses.length + 2 > maxCalls) break;
    const failures = await observe(input, 'search');
    const fresh = failures.filter(id => !seen.has(id));
    if (!fresh.length) continue;
    for (const id of fresh) seen.add(id);
    witnesses.push({ input, targets: fresh });
  }
  const searched = trials.length;
  const findings = [];
  for (const { input, targets } of witnesses) {
    const actual = await observe(input, 'replay');
    for (const target of targets) {
      findings.push({ input, target, status: actual.includes(target) ? 'found' : 'unstable' });
    }
  }
  return { legal: inputs.cases.length, searched, complete: searched === inputs.cases.length, findings, trials };
}

// The caller supplies a local, isolated oracle. A thrown error is never a counterexample.
export async function findCounterexample(spec, probe, shrinkLimit = 64) {
  requireInput(Number.isSafeInteger(shrinkLimit) && shrinkLimit >= 0, '缩减预算应为非负整数');
  return search(spec, probe, shrinkLimit, Infinity);
}

export async function findWithinBudget(spec, probe, maxCalls) {
  requireInput(Number.isSafeInteger(maxCalls) && maxCalls >= 2, '总预算至少为两次调用，需留一次复验');
  return search(spec, probe, Infinity, maxCalls);
}

async function search(spec, probe, shrinkLimit, maxCalls) {
  const inputs = domain(spec);
  inputs.limit = Math.min(inputs.limit, maxCalls - 1);
  // The first legal input wins every initial tie. No interaction index is needed for one trial.
  const cases = inputs.limit === 1 ? inputs.cases.slice(0, 1) :
    schedule(inputs, Number.isFinite(maxCalls) && inputs.keys.length >= 3).cases;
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
          if (reductions >= shrinkLimit || trials.length >= maxCalls-1) { minimal = false; break shrink; }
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
