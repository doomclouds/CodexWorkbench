import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { generateDesignCss } from '../../design.mjs';

const generated = new URL('../../src/app/theme/design.css', import.meta.url);
const design = new URL('../../DESIGN.md', import.meta.url);

test('compiled CSS agrees exactly with the Google DESIGN.md tokens', async () => {
  assert.equal(await readFile(generated, 'utf8'), await generateDesignCss());
});

test('ordinary text roles cannot silently override the shared font family', async () => {
  const original = await readFile(design, 'utf8');
  const changed = original.replace(
    /(  text-lg:\r?\n    fontFamily:) [^\r\n]+/u,
    '$1 "Arial, sans-serif"',
  );
  assert.notEqual(changed, original);
  await assert.rejects(generateDesignCss(changed), /text-lg.*text-md/u);
});

test('changing the shared font and the display font updates both generated variables', async () => {
  const original = await readFile(design, 'utf8');
  const shared = /  text-md:\r?\n    fontFamily: ("[^\r\n]+")/u.exec(original)[1];
  const changed = original
    .replaceAll(shared, '"Arial, sans-serif"')
    .replace(/(  text-display:\r?\n    fontFamily:) [^\r\n]+/u, '$1 "Georgia, serif"');
  const css = await generateDesignCss(changed);
  assert.match(css, /--teams-ui-font: Arial, sans-serif;/u);
  assert.match(css, /--teams-ui-display-font: Georgia, serif;/u);
});

test('design variables retain independent roles and both color-scheme values', async () => {
  const css = await generateDesignCss();
  for (const variable of [
    'canvas',
    'chrome',
    'surface',
    'soft',
    'text',
    'muted',
    'required',
    'selected',
    'selected-text',
    'success',
    'warning',
    'danger',
    'focus',
  ]) {
    assert.match(css, new RegExp('--teams-ui-' + variable + ': light-dark\\([^)]+\\);'));
  }

  for (const role of [
    'rail',
    'compact-rail',
    'sidebar',
    'row',
    'edge',
    'control-height',
    'touch',
    'hairline',
    'focus-ring',
    'focus-offset',
    'avatar',
    'profile',
  ]) {
    assert.match(css, new RegExp('--teams-ui-' + role + ': \\d+px;'));
  }
  for (const role of ['control', 'item', 'panel', 'pane']) {
    assert.match(css, new RegExp('--teams-ui-radius-' + role + ': \\d+px;'));
  }

  assert.match(css, /--teams-ui-font:/u);
  assert.match(css, /--teams-ui-display-font:/u);
  assert.match(css, /--teams-ui-motion-state-change:/u);
  assert.match(css, /--teams-ui-motion-dialog-enter:/u);
});
