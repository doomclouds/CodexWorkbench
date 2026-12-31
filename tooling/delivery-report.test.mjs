import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { readReport } from '../plugins/luming-skills/skills/luming-delivery-report/scripts/report.mjs';

const scripts = fileURLToPath(
  new URL('../plugins/luming-skills/skills/luming-delivery-report/scripts/', import.meta.url),
);

const template = join(scripts, '../assets/report-template.html');

function sample() {
  return {
    id: 'studio-2026',
    revision: '2',
    title: '目录与录制',
    project: '工作台',
    context: 'Windows · 模拟设备',
    scope: ['#2681', '目录 A'],
    items: [
      {
        id: '#2681',
        title: '录制目录',
        status: '已验证',
        result: '重开后保留新目录',
        evidence: [{ type: 'text', title: '读回', text: 'C:\\test\n</script><img src=x> & $&' }],
      },
      {
        id: '目录 A',
        title: '目录展开',
        group: '作品库',
        status: '受阻',
        result: '离屏验证通过',
        gap: '原生窗口待验',
        checks: [{ name: '原生窗口', result: '缺少宿主', status: '受阻' }],
        evidence: [],
      },
    ],
  };
}

async function fixture(t) {
  const parent = resolve(tmpdir());
  const root = await mkdtemp(join(parent, 'luming-report-'));
  t.after(async () => {
    assert.equal(dirname(root), parent);
    await rm(root, { recursive: true, force: true });
  });

  const dir = join(root, '带 空格的交付目录');
  await mkdir(join(dir, 'evidence'), { recursive: true });
  const input = join(dir, 'report.json');
  const output = join(dir, 'report.html');
  await writeFile(input, JSON.stringify(sample()));

  return { dir, input, output, root };
}

function invoke(dir, name, ...args) {
  const result = spawnSync(process.execPath, [join(scripts, name + '.mjs'), ...args], {
    cwd: dir,
    encoding: 'utf8',
  });

  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test('从其他工作目录生成报告，保留文本原文、独立计数和关注编号', async (t) => {
  const { root, input, output } = await fixture(t);
  const expected = invoke(root, 'check-report', input);
  const built = invoke(root, 'build-report', input);
  assert.deepEqual(built, { path: output, ...expected });
  assert.equal(built.total, 2);
  assert.equal(built.counts.已验证, 1);
  assert.equal(built.counts.受阻, 1);
  assert.deepEqual(built.attention, ['目录 A']);
  assert.deepEqual(invoke(root, 'check-report', output), expected);
  assert.deepEqual(readReport(output).data, sample());
  const html = await readFile(output, 'utf8');
  assert.doesNotMatch(html, /<\/script><img src=x>/u);
  assert.deepEqual(invoke(root, 'build-report', input), built);
});

test('拒绝交付示例与重复数据块，允许手填报告并保护已有文件', async (t) => {
  const { dir, input, output } = await fixture(t);
  const html = await readFile(template, 'utf8');
  const data = html.match(/<script id="report-data" type="application\/json">[\s\S]*?<\/script>/u);
  assert.ok(data);
  await writeFile(output, html);
  assert.throws(() => readReport(output), /模板示例/u);
  const manual = html.replace(
    data[0],
    () =>
      '<script id="report-data" type="application/json">' +
      JSON.stringify(sample()).replaceAll('<', '\\u003c') +
      '</script>',
  );
  await writeFile(output, manual);
  assert.deepEqual(readReport(output).data, sample());
  await writeFile(output, html + data[0]);
  assert.throws(() => readReport(output), /唯一/u);
  for (const existing of [html, manual, html + data[0]]) {
    await writeFile(output, existing);
    const result = spawnSync(process.execPath, [join(scripts, 'build-report.mjs'), input], {
      cwd: dir,
      encoding: 'utf8',
    });

    assert.equal(result.status, 1);
    assert.match(result.stderr, /已存在/u);
    assert.equal(await readFile(output, 'utf8'), existing);
  }
});

test('缺项、重复计数、无证据、冲突状态和手填汇总均会失败', async (t) => {
  const { input } = await fixture(t);
  const cases = [
    [{ scope: ['#2681', '目录 A', '新增'] }, /遗漏验收项 新增/u],
    [{ scope: ['#2681', '#2681'] }, /scope 重复/u],
    [{ items: [sample().items[0], sample().items[0]] }, /重复验收项/u],
    [{ scope: ['#2681'] }, /超出原始范围/u],
    [{ summary: { total: 9 } }, /未知字段 summary/u],
    [{ revision: 2 }, /revision/u],
  ];

  for (const [changes, error] of cases) {
    await writeFile(input, JSON.stringify({ ...sample(), ...changes }));
    assert.throws(() => readReport(input), error);
  }

  const invalid = [
    [{ evidence: [] }, /已验证须有证据/u],
    [{ status: '待验证' }, /gap/u],
    [{ checks: [{ name: '重开', result: '丢失', status: '未通过' }] }, /冲突/u],
    [{ status: '已完成' }, /状态无效/u],
    [{ evidence: [{ type: 'text', title: '原文', text: ' ' }] }, /text/u],
  ];

  for (const [changes, error] of invalid) {
    const report = sample();
    Object.assign(report.items[0], changes);
    await writeFile(input, JSON.stringify(report));
    assert.throws(() => readReport(input), error);
  }
});

test('本地附件需非空且在报告目录内，章节时间按声明的秒数校验', async (t) => {
  const { dir, input, root } = await fixture(t);
  const report = sample();
  const entry = {
    type: 'video',
    title: '重开',
    src: 'evidence/录屏 #1.webm',
    duration: 6.2,
    chapters: [{ title: '重开', time: 0 }],
  };

  report.items[0].evidence = [entry];
  await writeFile(input, JSON.stringify(report));
  assert.throws(() => readReport(input), /附件不存在/u);
  await writeFile(join(dir, entry.src), '');
  assert.throws(() => readReport(input), /非空文件/u);
  await writeFile(join(dir, entry.src), 'fixture');
  assert.equal(readReport(input).summary.total, 2);
  entry.chapters[0].time = entry.duration;
  await writeFile(input, JSON.stringify(report));
  assert.throws(() => readReport(input), /声明时长/u);
  entry.chapters[0].time = 2;
  const outside = join(root, 'outside');
  await mkdir(outside);
  await symlink(outside, join(dir, 'external'), 'junction');
  await writeFile(join(outside, 'outside.txt'), 'outside');

  for (const src of [
    '../outside.txt',
    '/outside',
    'https://example.org/video',
    'external/outside.txt',
  ]) {
    entry.src = src;
    await writeFile(input, JSON.stringify(report));
    assert.throws(() => readReport(input), /相对路径|目录之外/u);
  }
});

test('同一输入用两个独立的技能副本生成相同页面，改动版式后检查不通过', async (t) => {
  const outputs = [];
  for (const newline of ['\n', '\r\n']) {
    const { dir, root, output } = await fixture(t);
    const isolated = join(root, '单独复制的技能');
    await cp(dirname(scripts), isolated, { recursive: true });
    const local = join(isolated, 'assets/report-template.html');
    const text = await readFile(template, 'utf8');
    await writeFile(local, text.replaceAll('\r\n', '\n').replaceAll('\n', newline));
    const run = spawnSync(
      process.execPath,
      [join(isolated, 'scripts/build-report.mjs'), 'report.json'],
      {
        cwd: dir,
        encoding: 'utf8',
      },
    );
    assert.equal(run.status, 0, run.stderr);
    const html = await readFile(output, 'utf8');
    outputs.push(html);
    assert.ok(!html.includes(root));
    assert.deepEqual(readReport(output).data, sample());
    await writeFile(output, html.replace('<style>', '<style>body{display:none}'));
    assert.throws(() => readReport(output), /模板不一致/u);
  }
  assert.equal(outputs[0], outputs[1]);
});

test('按行为查证，同一项有多组证据仍只计一次，兼容旧式共用附件', async (t) => {
  const { root, input, output } = await fixture(t);
  const doc = sample();
  const item = doc.items[0];
  const table = {
    type: 'table',
    title: '松开后只写一次',
    columns: ['操作', '写入次数'],
    rows: [
      ['按住', '0'],
      ['松开</script>', '1'],
    ],
  };
  item.checks = [
    { name: '拖动', status: '已验证', result: '按住时未写入', evidence: [table] },
    { name: '重开', result: '保留选区', evidence: item.evidence },
  ];
  item.evidence = [];
  await writeFile(input, JSON.stringify(doc));
  assert.equal(invoke(root, 'build-report', input).total, 2);
  assert.deepEqual(readReport(output).data, doc);
  assert.doesNotMatch(await readFile(output, 'utf8'), /松开<\/script>/);
  item.evidence = [{ type: 'text', title: '汇总', text: '两项通过' }];
  delete item.checks[0].evidence;
  await writeFile(input, JSON.stringify(doc));
  assert.equal(readReport(input).summary.total, 2);
});

test('拒绝残缺表格、空证据和子项引用的缺失附件', async (t) => {
  const { input } = await fixture(t);
  const doc = sample();
  const table = { type: 'table', title: '回读', columns: ['输入', '结果'], rows: [['1', '1']] };
  for (const evidence of [
    [],
    [{ ...table, rows: [] }],
    [{ ...table, columns: [] }],
    [{ ...table, columns: [' ', '结果'] }],
    [{ ...table, rows: [['1']] }],
    [{ ...table, rows: [['1', null]] }],
    [{ type: 'image', title: '放大', src: 'missing.png' }],
    [{ type: 'video', title: '拖动', src: '../outside.mp4' }],
  ]) {
    doc.items[0].checks = [{ name: '输入', result: '回读一致', status: '已验证', evidence }];
    await writeFile(input, JSON.stringify(doc));
    assert.throws(() => readReport(input), /checks/);
  }
});

test('已验证子项不能借用兄弟项的证据，保留共用附件的旧写法', async (t) => {
  const { input } = await fixture(t);
  const doc = sample();
  const item = doc.items[0];
  const evidence = item.evidence;
  item.checks = [
    { name: '拖动', result: '已移动', status: '已验证', evidence },
    { name: '保存', result: '已保存', status: '已验证' },
  ];
  item.evidence = [];
  await writeFile(input, JSON.stringify(doc));
  assert.throws(() => readReport(input), /本组或共用证据/);
  item.evidence = evidence;
  await writeFile(input, JSON.stringify(doc));
  assert.equal(readReport(input).summary.total, 2);
});
