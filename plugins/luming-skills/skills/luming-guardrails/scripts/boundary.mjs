import { readFileSync } from 'node:fs';

function validId(value) {
  return typeof value === 'string' && value.length > 0 && value.trim() === value;
}

function hasFields(value, required, optional = []) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && required.every(key => Object.hasOwn(value, key))
    && Object.keys(value).every(key => required.includes(key) || optional.includes(key));
}

function invalid(detail) {
  return { status: 'unknown', reason: 'invalid-input', path: [], detail };
}

function shortestPath(outgoing, from, to, skip) {
  const queue = [from];
  const previous = new Map([[from, null]]);
  for (let index = 0; index < queue.length; index++) {
    for (const edge of outgoing.get(queue[index])) {
      if (edge.to === skip) continue;
      // Check the destination before deduplication so a return to the start counts.
      if (edge.to === to) {
        const path = [edge];
        for (let step = previous.get(edge.from); step; step = previous.get(step.from)) {
          path.push(step);
        }
        return path.reverse();
      }
      if (!previous.has(edge.to)) {
        previous.set(edge.to, edge);
        queue.push(edge.to);
      }
    }
  }
  return [];
}

export function checkBoundary(graph, rule) {
  if (!hasFields(rule, ['from', 'to', 'includeTypes'], ['via'])
    || !validId(rule.from) || !validId(rule.to) || typeof rule.includeTypes !== 'boolean'
    || (Object.hasOwn(rule, 'via') && (!validId(rule.via) || rule.via === rule.from || rule.via === rule.to))) {
    return invalid('规则需要明确的端点和布尔值 includeTypes。中介必须是独立节点。');
  }
  if (!hasFields(graph, ['complete', 'nodes', 'edges']) || typeof graph.complete !== 'boolean'
    || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) {
    return invalid('图需要布尔值 complete 和数组 nodes、edges。');
  }

  const outgoing = new Map();
  for (const id of graph.nodes) {
    if (!validId(id) || outgoing.has(id)) return invalid('节点标识无效或重复。');
    outgoing.set(id, []);
  }
  for (const [index, edge] of graph.edges.entries()) {
    if (!hasFields(edge, ['from', 'to', 'typeOnly'], ['line'])
      || !outgoing.has(edge.from) || !outgoing.has(edge.to) || typeof edge.typeOnly !== 'boolean'
      || (Object.hasOwn(edge, 'line') && (!Number.isSafeInteger(edge.line) || edge.line < 1))) {
      return invalid('edges[' + index + '] 的端点、类型标记或行号无效。');
    }
    if (rule.includeTypes || !edge.typeOnly) outgoing.get(edge.from).push(edge);
  }

  const { from, to, via } = rule;
  if (!outgoing.has(from) || !outgoing.has(to)) {
    return { status: 'unknown', reason: 'missing-endpoint', path: [] };
  }
  // Removing the intermediary exposes any bypass, even when a shorter legal path exists.
  const path = shortestPath(outgoing, from, to, via);
  if (path.length) {
    return { status: 'violation', reason: via ? 'bypass' : 'forbidden-path', path };
  }
  if (via && !outgoing.has(via)) {
    return { status: 'unknown', reason: 'missing-endpoint', path: [] };
  }
  if (!graph.complete) return { status: 'unknown', reason: 'incomplete', path: [] };
  if (!via) return { status: 'pass', reason: 'no-path', path: [] };

  const witness = shortestPath(outgoing, from, to);
  if (!witness.length) return { status: 'unknown', reason: 'no-path-to-verify', path: [] };
  return { status: 'pass', reason: 'via-required', path: witness };
}

if (import.meta.main) {
  let result;
  try {
    if (process.argv.length !== 4) throw new Error('用法：node scripts/boundary.mjs graph.json rule.json');
    const [graph, rule] = process.argv.slice(2).map(file => JSON.parse(readFileSync(file, 'utf8')));
    result = checkBoundary(graph, rule);
  } catch (error) {
    result = invalid(error.message);
  }
  console.log(JSON.stringify(result));
  process.exitCode = { pass: 0, violation: 1, unknown: 2 }[result.status];
}
