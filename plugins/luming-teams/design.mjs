import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { lint } from '@google/design.md/linter';
import { format } from 'oxfmt';

const filePath = fileURLToPath(new URL('./DESIGN.md', import.meta.url));
const stylesheet = new URL('./src/app/theme/design.css', import.meta.url);
const formatter = new URL('../../tooling/.oxfmtrc.json', import.meta.url);

function dimension({ value, unit }) {
  return value + unit;
}

function colorDeclarations(colors, add) {
  for (const [key] of colors) {
    if (key === 'primary') {
      continue;
    }

    const [mode, role] = key.split('.');
    const light = colors.get('light.' + role);
    const dark = colors.get('dark.' + role);
    if (!light || !dark || !['light', 'dark'].includes(mode)) {
      throw new Error('Design color requires paired light and dark values: ' + key);
    }

    if (mode === 'light') {
      add(role, `light-dark(${light.hex}, ${dark.hex})`);
    }
  }
}

function typographyDeclarations(typography, add) {
  const shared = typography.get('text-md').fontFamily;
  add('font', shared);
  add('display-font', typography.get('text-display').fontFamily);

  for (const [name, value] of typography) {
    if (name !== 'text-display' && value.fontFamily !== shared) {
      throw new Error('Design font for ' + name + ' must match text-md.');
    }

    add(name, dimension(value.fontSize));
    if (value.fontWeight) {
      add(name + '-weight', value.fontWeight);
    }
  }
}

export async function generateDesignCss(markdown) {
  const { findings, designSystem, summary } = lint(markdown ?? (await readFile(filePath, 'utf8')), {
    filePath,
  });

  if (summary.errors || summary.warnings) {
    throw new Error(
      'DESIGN.md 校验失败：' +
        findings
          .filter((item) => item.severity !== 'info')
          .map((item) => item.message)
          .join('\n'),
    );
  }

  const declarations = [];
  const add = (name, value) => declarations.push(`--teams-ui-${name}: ${value};`);
  colorDeclarations(designSystem.colors, add);
  typographyDeclarations(designSystem.typography, add);
  for (const [name, value] of designSystem.spacing) {
    add(name, dimension(value));
  }
  for (const [name, value] of designSystem.rounded) {
    add('radius-' + name, dimension(value));
  }
  for (const [name, value] of designSystem.motion) {
    add('motion-' + name, [value.duration, value.timingFunction, value.delay].join(' '));
  }

  const options = JSON.parse(await readFile(formatter, 'utf8'));
  const source = ':root {\n' + declarations.join('\n') + '\n}\n';
  const { code, errors } = await format('design.css', source, options);
  if (errors.length) {
    throw new Error('无法生成设计变量：' + JSON.stringify(errors));
  }

  return code;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const css = await generateDesignCss();
  if (process.argv[2] === '--write') {
    await writeFile(stylesheet, css, 'utf8');
  } else if ((await readFile(stylesheet, 'utf8')) !== css) {
    throw new Error('design.css 与 DESIGN.md 不一致，请运行 pnpm design:sync。');
  }
}
