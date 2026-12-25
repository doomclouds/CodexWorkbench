import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const normalize = path => path.replaceAll('\\', '/');
const nonempty = value => typeof value === 'string' && value.trim().length > 0;

function inspectLog(log, file, rule, project) {
  const matches = [];
  const otherErrors = [];
  const summaries = new Set();
  const ambiguous = [];
  for (const [i, line] of log.split(/\r?\n/).entries()) {
    const summary = line.match(/^\s*(\d+)\s*(?:个错误|Errors?(?:\(s\))?)\s*$/i);
    if (summary) summaries.add(Number(summary[1]));
    const diagnostic = line.match(/^\s*(.*?)\((\d+),(\d+)\)\s*:\s*(error|warning|info)\s+([\w.-]+)\s*:/i);
    const origin = line.match(/\[([^\]]+)\]\s*$/)?.[1];
    const target = diagnostic && normalize(diagnostic[1]) === normalize(file) && diagnostic[5] === rule;
    if (!diagnostic && /\b(?:warning|info|error)\b/i.test(line) &&
        normalize(line).includes(normalize(file)) && line.includes(rule)) {
      ambiguous.push(i + 1);
    } else if (target && (!origin || normalize(origin).startsWith(normalize(project) + '::'))) {
      ambiguous.push(i + 1);
    } else if (target && normalize(origin) === normalize(project)) {
      matches.push({ line: i + 1, row: +diagnostic[2], column: +diagnostic[3], level: diagnostic[4].toLowerCase() });
    } else if (/\berror\b\s+[\w.-]+\s*:|:\s*error\b/i.test(line)) {
      otherErrors.push(i + 1);
    }
  }
  return { matches, ambiguous, otherErrors, errorCounts: [...summaries] };
}

function assess(item, rule, project) {
  const { id, file, role, metadata, exit, log } = item;
  if (![id, file].every(nonempty) || !['deny', 'allow', 'probe'].includes(role) || typeof log !== 'string') {
    throw new Error('样例需要 id、file、role 和原始构建日志 log');
  }
  const evidence = inspectLog(log, file, rule, project);
  const { matches, otherErrors, errorCounts } = evidence;
  const result = { id, file, role, hits: item.hits, metadata, exit, ...evidence };
  const unresolved = reason => ({ ...result, status: 'unknown', reason });
  if (evidence.ambiguous.length) return unresolved('目标诊断缺少明确的工程或目标框架归属');
  if (item.hits !== 1) return unresolved('缺少唯一目标文件命中证据');
  if (typeof metadata !== 'string') return unresolved('缺少有效元数据');
  if (item.build !== 'complete' || !Number.isSafeInteger(exit) || exit < 0) {
    return unresolved('构建未完成或退出状态未知');
  }
  if (otherErrors.length || errorCounts.length !== 1) return unresolved('存在其他错误或缺少唯一错误数汇总');
  const errors = matches.filter(m => m.level === 'error');
  if (exit === 0 && errorCounts[0] === 0 && !errors.length) {
    return { ...result, status: matches.length ? 'reported' : 'passed' };
  }
  if (exit > 0 && errorCounts[0] === 1 && errors.length && errors.length === matches.length &&
      errors.every(m => m.row === errors[0].row && m.column === errors[0].column)) {
    return { ...result, status: 'blocked' };
  }
  return unresolved('诊断、错误数和退出状态无法对应');
}

export function check({ rule, project, cases }) {
  if (!nonempty(rule) || !nonempty(project) || !Array.isArray(cases) || !cases.length) {
    throw new Error('需要规则编号 rule、正式工程 project 和非空样例 cases');
  }
  const results = cases.map(item => assess(item, rule, project));
  if (new Set(results.map(r => r.id)).size !== results.length) throw new Error('重复样例编号');
  const denied = results.filter(r => r.role === 'deny');
  const allowed = results.filter(r => r.role === 'allow');
  const has = (rows, status) => rows.some(r => r.status === status);
  let verdict = 'inconclusive';
  if (has(allowed, 'blocked') || has(allowed, 'reported')) verdict = 'legal-diagnostic';
  else if (has(denied, 'passed') || has(denied, 'reported')) verdict = 'not-blocked';
  else if (denied.length && allowed.length && denied.every(r => r.status === 'blocked') &&
           allowed.every(r => r.status === 'passed')) verdict = 'confirmed';
  return { rule, project, verdict, approval: 'unknown', cases: results };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) throw new Error('用法: node check.mjs <evidence.json>');
    const input = JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
    console.log(JSON.stringify(check(input), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
