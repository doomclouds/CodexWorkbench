import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { lint } from '@google/design.md/linter';
import { format } from 'oxfmt';

const filePath = fileURLToPath(new URL('./DESIGN.md', import.meta.url));
const stylesheet = new URL('./apps/web/src/ui/theme/design.css', import.meta.url);
const { findings, designSystem, summary } = lint(await readFile(filePath, 'utf8'), { filePath });
for (const finding of findings) {
  if (finding.severity !== 'info') console.error(finding.path, finding.message);
}
if (summary.errors || summary.warnings) throw new Error('请先修正 DESIGN.md 的校验结果。');

const { colors, spacing, rounded, typography, motion } = designSystem;
const declarations = [];
function add(name, value) {
  declarations.push(`--studio-ui-${name}: ${value};`);
}
function dimension({ value, unit }) {
  return value + unit;
}

for (const [key, color] of colors) {
  if (key === 'primary') continue;
  if (key === 'work-type-on-solid') {
    declarations.push(`--work-type-on-solid: ${color.hex};`);
    continue;
  }
  const [mode, role] = key.split('.');
  const light = colors.get('light.' + role);
  const dark = colors.get('dark.' + role);
  if (!light || !dark || !['light', 'dark'].includes(mode)) {
    throw new Error(`请为 ${key} 成对定义 light 和 dark 颜色。`);
  }
  if (mode === 'light') add(role, `light-dark(${light.hex}, ${dark.hex})`);
}

for (const mode of ['light', 'dark']) {
  const paper = mode === 'light' ? 'paper' : 'paper-dark';
  add(paper, colors.get(mode + '.surface').hex);
  for (const role of [
    'text',
    'muted',
    'border',
    'link',
    'focus',
    'selection',
    'success',
    'danger',
  ]) {
    add(paper + '-' + role, colors.get(mode + '.' + role).hex);
  }
}
add('font', typography.get('text-md').fontFamily);
add('display-font', typography.get('text-display').fontFamily);
for (const [name, type] of typography) {
  add(name, dimension(type.fontSize));
  if (type.fontWeight) add(name + '-weight', type.fontWeight);
}
for (const [name, size] of spacing) add(name, dimension(size));
for (const [name, size] of rounded) {
  add(name === 'panel' ? 'radius' : name + '-radius', dimension(size));
}

const effects = {
  'state-change': 'state',
  'tool-appear': 'tool',
  'surface-enter': 'enter',
  'dialog-enter': 'dialog',
  'save-confirm': 'confirm',
  'busy-spin': 'busy',
};
for (const [name, effect] of motion) {
  const time = effect.duration;
  const delay = effect.delay === '0ms' ? '' : ' ' + effect.delay;
  add(
    'motion-' + (effects[name] ?? name),
    name === 'busy-spin' ? time : time + ' ' + effect.timingFunction + delay,
  );
}

const options = JSON.parse(
  await readFile(new URL('./apps/web/.oxfmtrc.json', import.meta.url), 'utf8'),
);
const { code, errors } = await format(
  'design.css',
  ':root {\n' + declarations.join('\n') + '\n}',
  options,
);
if (errors.length) throw new Error(errors.map((error) => error.message).join('\n'));
if (process.argv.includes('--write')) {
  await writeFile(stylesheet, code);
} else if ((await readFile(stylesheet, 'utf8')).replaceAll('\r\n', '\n') !== code) {
  throw new Error('主题 CSS 与 DESIGN.md 不一致。请在插件目录运行 pnpm design:sync。');
}
console.log('DESIGN.md 与主题 CSS 已同步。');
