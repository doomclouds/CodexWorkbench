import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const folder = name => fileURLToPath(new URL('../skills/luming-' + name + '/', import.meta.url));

function examples(name, file = 'SKILL.md') {
  const doc = readFileSync(join(folder(name), file), 'utf8');
  return Array.from(doc.matchAll(/~~~json\s*([\s\S]*?)~~~/g), match => JSON.parse(match[1]));
}

function invoke(t, name, script, expected, ...args) {
  const dir = mkdtempSync(join(tmpdir(), 'luming 验证 '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const files = args.map((arg, index) => {
    if (typeof arg === 'string') return arg;
    const path = join(dir, index + '.json');
    writeFileSync(path, JSON.stringify(arg));
    return path;
  });
  const output = spawnSync(process.execPath, [join(folder(name), 'scripts', script), ...files], {
    cwd: dir, encoding: 'utf8', timeout: 10000,
  });
  assert.equal(output.status, expected, output.stderr || output.stdout);
  return output.stdout ? JSON.parse(output.stdout) : null;
}

test('文档给出的计划和运行记录能从其他目录使用', t => {
  const name = 'verify-interleavings';
  const [spec, left] = examples(name, 'references/records.md');
  const cli = (code, ...args) => invoke(t, name, 'interleavings.mjs', code, ...args);
  const plan = cli(0, 'plan', spec);
  assert.equal(plan.cases.length, 1);
  const right = { ...structuredClone(left), runId: 'recheck' };
  assert.deepEqual(cli(0, 'compare', plan, left, right).differences, []);
  right.cases[0].observations[0].value = 'Running';
  assert.equal(cli(1, 'compare', plan, left, right).differences[0].first, 2);
  right.testLoaded = 'c'.repeat(64);
  assert.equal(cli(2, 'compare', plan, left, right), null);
  spec.groups[0].before = [];
  spec.limit = 1;
  assert.equal(cli(2, 'plan', spec).complete, false);
});

test('按正文示例接入本地夹具，分页错误可缩减并重放', () => {
  const here = folder('test-challenge');
  const sample = readFileSync(join(here, 'SKILL.md'), 'utf8').match(/~~~js\s+([\s\S]*?)~~~/)[1];
  const source = sample + `
    function expectedIds({ page }) { return [page]; }
    function readPage({ page, reversed }) { return [reversed ? 1 : page]; }
  `;
  const output = spawnSync(process.execPath, ['--input-type=module', '-e', source], {
    cwd: join(here, '..', '..'), encoding: 'utf8', timeout: 10000,
  });
  assert.equal(output.status, 0, output.stderr);
  const result = JSON.parse(output.stdout);
  assert.equal(result.status,'found');
  assert.deepEqual(result.input,{size:1,page:2,reversed:true});
  assert.equal(result.trials.at(-1).phase,'replay');
});

test('按文档对照测试，区分新增保护、合法误拦与未命中', t => {
  const [input] = examples('test-challenge', 'references/comparison.md');
  const check = code => invoke(t, 'test-challenge', 'compare.mjs', code, input);
  assert.deepEqual(check(0).rows.map(row => row.verdict), ['accepted','accepted','added']);
  const legal = input.cases[1].candidate;
  legal.executed = 0;
  assert.equal(check(2).rows[2].verdict, 'unknown');
  Object.assign(legal, { executed: 2, exit: 1, failures: input.cases[2].candidate.failures });
  const result = check(1);
  assert.equal(result.rows[1].verdict, 'false-positive');
  assert.equal(result.rows[2].verdict, 'unknown');
});

test('按文档复查构建，审批未知且无法解析的合法样例保留待核对', t => {
  const [input] = examples('rule-check');
  const check = () => invoke(t, 'rule-check', 'check.mjs', 0, input);
  assert.equal(check().verdict, 'confirmed');
  assert.equal(check().approval, 'unknown');
  input.cases[1].log = 'src/Adapter.cs(4,1,4,12): warning R42: unknown [app.csproj]\n0 Error(s)';
  assert.equal(check().verdict, 'inconclusive');
});
