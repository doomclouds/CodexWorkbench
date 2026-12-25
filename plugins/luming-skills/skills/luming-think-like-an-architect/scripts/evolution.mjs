import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';

const validId = value => typeof value === 'string' && value.trim().length > 0;
const costKinds = ['callers', 'implementation'];

function comparable(value) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') {
    return Number.isFinite(value) && (!Number.isInteger(value) || Number.isSafeInteger(value));
  }
  return typeof value === 'object' && Object.values(value).every(comparable);
}

function list(value, label, issues) {
  if (Array.isArray(value)) return value;
  issues.push(`${label} 缺少数组`);
  return [];
}

function groupById(entries, key, label, issues) {
  const groups = new Map();
  for (const entry of entries) {
    const id = entry?.[key];
    if (!validId(id)) {
      issues.push(`${label} 缺少 ${key}`);
      continue;
    }
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(entry);
    if (groups.get(id).length === 2) issues.push(`${label} 重复 ${id}`);
  }
  return groups;
}

function updateBehaviors(round, active, used, issues) {
  const added = new Set();
  const additions = list(Object.hasOwn(round, 'add') ? round.add : [], `${round.id}.add`, issues);
  for (const [id, entries] of groupById(additions, 'id', round.id, issues)) {
    if (used.has(id)) {
      issues.push(`${round.id} 重用行为标识 ${id}`);
      continue;
    }
    used.add(id);
    const [entry] = entries;
    if (entries.length !== 1 || !comparable(entry.input) || !comparable(entry.expected)) {
      issues.push(`${round.id} 无法确定 ${id} 的输入或预期`);
      continue;
    }
    added.add(id);
    active.set(id, entry);
  }
  const retired = list(Object.hasOwn(round, 'retire') ? round.retire : [], `${round.id}.retire`, issues);
  for (const [id, entries] of groupById(retired, 'id', round.id, issues)) {
    const [entry] = entries;
    if (entries.length !== 1 || !active.has(id) || added.has(id) || !validId(entry.reason) ||
        (Object.hasOwn(entry, 'replacement') && !added.has(entry.replacement))) {
      issues.push(`${round.id} 无效退出 ${id}`);
      continue;
    }
    active.delete(id);
  }
  if (!active.size) issues.push(`${round.id} 没有可核对的行为`);
  return added;
}

function compareResults(plan, runs, active, added, previous, label, issues) {
  const report = {
    plan, hits: [], newFailures: [], regressions: [], recoveries: [], failures: [],
    missing: [], duplicates: [], inputMismatches: [], changes: {},
  };
  const results = runs.flatMap(run => list(run.results, `${label}.results`, issues));
  const observed = groupById(results, 'id', label, issues);
  for (const id of observed.keys()) {
    if (!active.has(id)) issues.push(`${label} 未登记或已退出 ${id}`);
  }
  for (const [id, behavior] of active) {
    const entries = observed.get(id) ?? [];
    if (entries.length > 1) report.duplicates.push(id);
    const matches = entries.filter(entry => comparable(entry.input) &&
      isDeepStrictEqual(entry.input, behavior.input));
    if (matches.length !== entries.length) {
      report.inputMismatches.push(id);
      issues.push(`${label} 输入不一致 ${id}`);
    }
    const actuals = matches.filter(entry => comparable(entry.actual));
    if (!entries.length || entries.some(entry => !comparable(entry.actual))) {
      report.missing.push(id);
      issues.push(`${label} 缺少可比较的结果 ${id}`);
    }
    // 重复记录无法证明通过，但其中一次有效的失败仍然成立。
    const failed = actuals.some(entry => !isDeepStrictEqual(entry.actual, behavior.expected));
    if (failed) report.failures.push(id);
    if (runs.length !== 1 || entries.length !== 1 || actuals.length !== 1) continue;
    if (failed) {
      if (added.has(id)) report.newFailures.push(id);
      if (previous?.hits.includes(id)) report.regressions.push(id);
    } else {
      report.hits.push(id);
      if (previous?.failures.includes(id) && !previous.duplicates.includes(id)) {
        report.recoveries.push(id);
      }
    }
  }
  for (const kind of costKinds) {
    const items = runs.length === 1 ? runs[0].changes?.[kind] : null;
    if (!Array.isArray(items) || !items.every(validId) || new Set(items).size !== items.length) {
      issues.push(`${label} 缺少有效的 changes.${kind}`);
      report.changes[kind] = null;
    } else {
      report.changes[kind] = items;
    }
  }
  return report;
}

function summarize(plan, rounds) {
  const total = { plan };
  for (const kind of costKinds) {
    const changes = rounds.map(round => round.runs.find(run => run.plan === plan).changes[kind]);
    const items = changes.flat();
    total[kind] = changes.includes(null) ? null : { touches: items.length, unique: new Set(items).size };
  }
  return total;
}

export function compareEvolution(input) {
  const issues = [];
  const plans = list(input?.plans, 'plans', issues);
  const groups = groupById(plans, 'id', 'plans', issues);
  const approaches = new Set(plans.map(plan => validId(plan?.approach) ? plan.approach.trim() : null));
  if (plans.length !== 2 || groups.size !== 2 || approaches.size !== 2 || ![...approaches].every(validId)) {
    issues.push('需要两个不同的方案标识和设计说明');
  }
  const history = list(input?.rounds, 'rounds', issues);
  if (history.length < 2) issues.push('至少需要两轮');
  groupById(history, 'id', 'rounds', issues);
  const active = new Map();
  const used = new Set();
  const rounds = [];
  let previous = new Map();
  for (const [index, entry] of history.entries()) {
    const round = validId(entry?.id) ? entry : { ...entry, id: `#${index + 1}` };
    const added = updateBehaviors(round, active, used, issues);
    const runs = groupById(list(round.runs, round.id, issues), 'plan', round.id, issues);
    for (const plan of runs.keys()) {
      if (!groups.has(plan)) issues.push(`${round.id} 未登记方案 ${plan}`);
    }
    const reports = [...groups.keys()].map(plan => compareResults(
      plan, runs.get(plan) ?? [], active, added, previous.get(plan), `${round.id}/${plan}`, issues,
    ));
    rounds.push({ id: round.id, runs: reports });
    previous = new Map(reports.filter(report => runs.get(report.plan)?.length === 1)
      .map(report => [report.plan, report]));
  }
  const totals = [...groups.keys()].map(plan => summarize(plan, rounds));
  const failed = rounds.some(round => round.runs.some(run => run.failures.length));
  return { exitCode: failed ? 1 : issues.length ? 2 : 0, issues, rounds, totals };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) throw new Error('node scripts/evolution.mjs history.json');
    const input = JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
    const report = compareEvolution(input);
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = report.exitCode;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
