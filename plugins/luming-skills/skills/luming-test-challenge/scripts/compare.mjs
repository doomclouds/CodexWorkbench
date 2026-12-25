import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const valid = value => typeof value === 'string' && value.trim().length > 0;
const versions = ['baseline', 'candidate'];

function judge(run, subject, suite) {
  const unknown = reason => ({ result: 'unknown', reason });
  if (!run || run.subject !== subject.id || run.suite !== suite.id) {
    return unknown('identity');
  }
  if (!valid(run.evidence) || run.complete !== true || run.skipped !== 0 ||
      !Number.isSafeInteger(run.executed) || run.executed < 1 ||
      run.executed !== suite.executed || !Array.isArray(run.failures)) {
    return unknown('incomplete');
  }
  const { failures, exit } = run;
  if (exit === 0 && failures.length === 0) return { result: 'pass' };
  if (!Number.isSafeInteger(exit) || exit < 1 || !failures.length ||
      !failures.every(f => f?.kind === 'assertion' && valid(f.assertion) &&
        valid(f.evidence) && subject.targets.includes(f.assertion))) {
    return unknown('unexpected-failure');
  }
  return { result: 'caught', assertions: failures.map(f => f.assertion) };
}

export function compare(input) {
  const { suites, cases } = input;
  if (!versions.every(k => valid(suites?.[k]?.id) &&
      Number.isSafeInteger(suites[k].executed) && suites[k].executed > 0) ||
      suites.baseline.id === suites.candidate.id ||
      !Array.isArray(cases) || new Set(cases.map(c => c.id)).size !== cases.length ||
      !['correct', 'fault', 'legal'].every(kind => cases.some(c => c.kind === kind))) {
    throw new Error('需要两个不同的套件标识、唯一实现标识及正常、故障和合法对照');
  }
  const rows = cases.map(c => {
    if (!valid(c.id) || !['correct', 'fault', 'legal'].includes(c.kind) ||
        !Array.isArray(c.targets) || !c.targets.length || !c.targets.every(valid)) {
      throw new Error('缺少实现标识、类型或目标断言');
    }
    const baseline = judge(c.baseline, c, suites.baseline);
    const candidate = judge(c.candidate, c, suites.candidate);
    return { id: c.id, kind: c.kind, baseline, candidate };
  });
  const controls = rows.filter(r => r.kind !== 'fault');
  const blocked = versions.filter(k => controls.some(r => r[k].result !== 'pass'));
  for (const r of rows) {
    const left = r.baseline.result;
    const right = r.candidate.result;
    if (r.kind !== 'fault') {
      r.verdict = [left, right].includes('caught') ? 'false-positive' :
        [left, right].includes('unknown') ? 'unknown' : 'accepted';
    } else if (blocked.length || [left, right].includes('unknown')) {
      r.verdict = 'unknown';
    } else if (left === right) {
      r.verdict = left === 'caught' ? 'retained' : 'uncovered';
    } else {
      r.verdict = right === 'caught' ? 'added' : 'lost';
    }
  }
  return { source: input.source, blocked, rows };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) throw new Error('node compare.mjs <matrix.json>');
    const result = compare(JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, '')));
    console.log(JSON.stringify(result, null, 2));
    if (result.rows.some(r => ['lost', 'false-positive'].includes(r.verdict))) process.exitCode = 1;
    else if (result.rows.some(r => r.verdict === 'unknown')) process.exitCode = 2;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
