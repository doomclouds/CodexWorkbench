import { existsSync, lstatSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { readReport, renderReport, run } from './report.mjs';

run(() => {
  const [input, output, ...extra] = process.argv.slice(2);
  if (!input || extra.length || !/\.json$/iu.test(input)) {
    throw new Error('用法 node build-report.mjs <report.json> [report.html]');
  }
  const { data, root, summary } = readReport(input);
  const path = output ? resolve(output) : join(root, 'report.html');
  if (!/\.html$/iu.test(path) || realpathSync(dirname(path)) !== root) {
    throw new Error('HTML 与 JSON 应存放在同一目录');
  }
  const html = renderReport(data);
  if (existsSync(path)) {
    if (!lstatSync(path).isFile()) {
      throw new Error('请选择报告目录内的普通文件 ' + path);
    }
    const previous = readFileSync(path, 'utf8');
    if (previous !== html) {
      throw new Error('目标文件已存在，请另选输出文件 ' + path);
    }
  } else {
    writeFileSync(path, html, { flag: 'wx' });
  }
  return { path, ...summary };
});
