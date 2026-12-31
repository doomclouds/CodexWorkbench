import { readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';

const states = ['已验证', '未通过', '待核对', '待验证', '受阻', '未完成'];
const reportFields = ['id', 'revision', 'title', 'project', 'context', 'scope', 'items'];
const itemFields = [
  'id',
  'title',
  'group',
  'status',
  'result',
  'goal',
  'gap',
  'version',
  'environment',
  'bug',
  'note',
  'checks',
  'evidence',
];
const templateUrl = new URL('../assets/report-template.html', import.meta.url);
const dataBlock = /(<script id="report-data" type="application\/json">)([\s\S]*?)(<\/script>)/g;

function requireValue(valid, message) {
  if (!valid) {
    throw new Error(message);
  }
}

function fields(value, allowed, label) {
  requireValue(value && typeof value === 'object' && !Array.isArray(value), label + ' 应为对象');
  for (const key of Object.keys(value)) {
    requireValue(allowed.includes(key), label + ' 含未知字段 ' + key);
  }
}

function requiredText(value, label) {
  requireValue(typeof value === 'string' && value.trim(), label + ' 需要非空文字');
}

function requireTexts(value, keys, label) {
  for (const key of keys) {
    requiredText(value[key], label + '.' + key);
  }
}

function identifier(id, label) {
  requiredText(id, label);
  requireValue(
    id === id.trim() && !/[\x00-\x1f\x7f]/u.test(id),
    label + ' 不能含首尾空白或控制字符',
  );
  return id;
}

function checkAttachment(root, src, label) {
  requiredText(src, label);
  const parts = src.split('/');
  const valid = parts.every((part) => part && part !== '.' && part !== '..');
  requireValue(
    valid && !/[:\\\x00-\x1f\x7f]/u.test(src),
    label + ' 只接受报告目录内的相对路径 ' + src,
  );
  const path = resolve(root, ...parts);
  let actual;
  try {
    actual = realpathSync(path);
  } catch (error) {
    throw new Error(label + ' 附件不存在或无法访问 ' + src, { cause: error });
  }
  const within = relative(root, actual);
  const outside = within === '..' || within.startsWith('..' + sep) || isAbsolute(within);
  requireValue(!outside, label + ' 附件指向报告目录之外 ' + src);
  const info = statSync(actual);
  requireValue(info.isFile() && info.size > 0, label + ' 需要非空文件 ' + src);
}

function checkVideo(entry, label) {
  if ('duration' in entry) {
    requireValue(
      Number.isFinite(entry.duration) && entry.duration > 0,
      label + '.duration 应为正秒数',
    );
  }
  if (!('chapters' in entry)) {
    return;
  }
  requireValue(Array.isArray(entry.chapters), label + '.chapters 需要数组');
  requireValue('duration' in entry, label + ' 有章节时须填写视频时长 duration');
  for (const chapter of entry.chapters) {
    fields(chapter, ['time', 'title'], label + '.chapters');
    requiredText(chapter.title, label + '.chapters.title');
    const time = chapter.time;
    requireValue(
      Number.isFinite(time) && time >= 0 && time < entry.duration,
      label + ' 章节时间须在声明时长内 ' + chapter.title,
    );
  }
}

function checkEvidence(entry, root, label) {
  const allowed = ['type', 'title'];
  if (entry?.type === 'text') {
    allowed.push('text');
  } else if (entry?.type === 'table') {
    allowed.push('columns', 'rows');
  } else {
    allowed.push('src');
  }
  if (entry?.type === 'image') {
    allowed.push('stage');
  }
  if (entry?.type === 'video') {
    allowed.push('duration', 'chapters');
  }
  fields(entry, allowed, label);
  requireValue(['image', 'video', 'text', 'file', 'table'].includes(entry.type), label + ' 证据类型无效');
  requiredText(entry.title, label + '.title');
  if (entry.type === 'text') {
    requiredText(entry.text, label + '.text');
    return;
  }
  if (entry.type === 'table') {
    const { columns, rows } = entry;
    requireValue(Array.isArray(columns) && columns.length, label + ' 需要表头 columns');
    columns.forEach((column) => requiredText(column, label + ' 表头'));
    requireValue(Array.isArray(rows) && rows.length, label + ' 需要数据行 rows');
    for (const [index, row] of rows.entries()) {
      const name = label + ' 第 ' + (index + 1) + ' 行';
      requireValue(Array.isArray(row) && row.length === columns.length, name + ' 与表头列数不一致');
      row.forEach((cell) => requiredText(cell, name + ' 单元格'));
    }
    return;
  }
  if ('stage' in entry) {
    requireValue(['before', 'after'].includes(entry.stage), label + '.stage 须为 before 或 after');
  }
  if (entry.type === 'video') {
    checkVideo(entry, label);
  }
  checkAttachment(root, entry.src, label + '.src');
}

function checkEntries(entries, root, label) {
  requireValue(Array.isArray(entries), label + '.evidence 需要数组');
  entries.forEach((entry, index) => checkEvidence(entry, root, label + '.evidence[' + index + ']'));
}

function checkItem(item, root) {
  const label = '验收项 ' + item.id;
  fields(item, itemFields, label);
  requireTexts(item, ['title', 'result'], label);
  for (const key of ['group', 'goal', 'gap', 'version', 'environment', 'bug', 'note']) {
    if (key in item) {
      requiredText(item[key], label + '.' + key);
    }
  }
  requireValue(states.includes(item.status), label + ' 状态无效');
  if (item.status !== '已验证') {
    requiredText(item.gap, label + ' 需要说明验证缺口 gap');
  }
  const checks = 'checks' in item ? item.checks : [];
  requireValue(Array.isArray(checks), label + '.checks 需要数组');
  checkEntries(item.evidence, root, label);
  if (item.status === '已验证') {
    requireValue(item.evidence.length || checks.some((c) => c?.evidence?.length), label + ' 已验证须有证据');
  }
  for (const [index, check] of checks.entries()) {
    const location = label + '.checks[' + index + ']';
    fields(check, ['name', 'result', 'status', 'evidence'], location);
    requireTexts(check, ['name', 'result'], location);
    if ('evidence' in check) {
      checkEntries(check.evidence, root, location);
      requireValue(check.evidence.length, location + ' 子项证据不能为空，共用证据时请省略该字段');
    }
    if ('status' in check) {
      if (check.status === '已验证') {
        requireValue(check.evidence?.length || item.evidence.length, location + ' 已验证须有本组或共用证据');
      }
      requireValue(states.includes(check.status), label + ' 检查状态无效 ' + check.name);
      requireValue(
        item.status !== '已验证' || check.status === '已验证',
        label + ' 已验证与检查状态冲突 ' + check.name,
      );
      requireValue(
        check.status !== '未通过' || item.status === '未通过',
        label + ' 存在未通过的检查 ' + check.name,
      );
    }
  }
}

function validate(report, root) {
  fields(report, reportFields, '报告');
  identifier(report.id, '报告 id');
  requireValue(report.id !== 'example-replace-me', '请替换模板示例后再生成或检查报告');
  requireTexts(report, ['revision', 'title', 'project', 'context'], '报告');
  requireValue(Array.isArray(report.scope) && report.scope.length > 0, 'scope 需要原始验收项编号');
  requireValue(Array.isArray(report.items), 'items 需要数组');
  const scope = new Set();
  for (const id of report.scope) {
    identifier(id, 'scope 编号');
    requireValue(!scope.has(id), 'scope 重复编号 ' + id);
    scope.add(id);
  }
  const seen = new Set();
  const counts = Object.fromEntries(states.map((state) => [state, 0]));
  const attention = [];
  for (const item of report.items) {
    const id = identifier(item?.id, '验收项 id');
    requireValue(!seen.has(id), '重复验收项 ' + id);
    requireValue(scope.has(id), '超出原始范围 ' + id);
    checkItem(item, root);
    seen.add(id);
    counts[item.status] += 1;
    if (item.status !== '已验证') {
      attention.push(id);
    }
  }
  const missing = report.scope.filter((id) => !seen.has(id));
  requireValue(!missing.length, '遗漏验收项 ' + missing.join('、'));
  return { id: report.id, revision: report.revision, total: seen.size, counts, attention };
}

function block(html) {
  const matches = [...html.matchAll(dataBlock)];
  requireValue(matches.length === 1, '页面须包含唯一的 report-data 数据块');
  return matches[0];
}

function templateSource() {
  return readFileSync(templateUrl, 'utf8').replaceAll('\r\n', '\n');
}

function readHtml(source) {
  const html = source.replaceAll('\r\n', '\n');
  const match = block(html);
  const template = templateSource();
  const original = block(template);
  requireValue(
    html.slice(0, match.index) === template.slice(0, original.index) &&
      html.slice(match.index + match[0].length) ===
        template.slice(original.index + original[0].length),
    '页面与本技能的离线模板不一致，请核对生成版本和页面修改',
  );
  return JSON.parse(match[2]);
}

export function readReport(filename) {
  const path = resolve(filename);
  const root = realpathSync(dirname(path));
  const source = readFileSync(path, 'utf8').replace(/^\uFEFF/u, '');
  const html = /\.html$/iu.test(path);
  requireValue(html || /\.json$/iu.test(path), '请选择 .json 或 .html 文件');
  const data = html ? readHtml(source) : JSON.parse(source);
  const summary = validate(data, root);
  return { data, summary, root };
}

export function renderReport(report) {
  const template = templateSource();
  const match = block(template);
  const json = JSON.stringify(report, null, 2)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026');
  return (
    template.slice(0, match.index) +
    match[1] +
    '\n' +
    json +
    '\n' +
    match[3] +
    template.slice(match.index + match[0].length)
  );
}

export function run(action) {
  try {
    console.log(JSON.stringify(action(), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
