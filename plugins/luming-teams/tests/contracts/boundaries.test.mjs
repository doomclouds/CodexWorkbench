import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { ESLint } from 'eslint';

const eslint = new ESLint({ cwd: resolve(import.meta.dirname, '../..') });

async function diagnostics(file, code) {
  const [result] = await eslint.lintText(code, { filePath: 'src/' + file });
  assert.ok(result, 'Expected ESLint to check ' + file);
  assert.equal(result.fatalErrorCount, 0, JSON.stringify(result.messages));
  return result.messages.map((message) => message.ruleId);
}

const allowed = [
  ['app/ui/markdown.tsx', "import { Marked } from 'marked';"],
  ['app/ui/markdown.tsx', "import { decodeHTMLStrict } from 'entities';"],
  ['app/admin/editor.tsx', 'const field = <TextField label="成员" />;'],
  ['app/admin/editor.tsx', 'const field = <TextField {...(props as Props)} />;'],
  ['app/admin/editor.tsx', 'const field = <TextField {...({[style]: value} as const)} />;'],
  ['app/card/body.tsx', 'const card = <Card {...({title: "任务"} satisfies Props)} />;'],
  ['app/card/body.tsx', 'const card = <Card {...({item: {style: value}} as const)} />;'],
  ['app/ui/menu.tsx', 'const trigger = <input style={{anchorName: name}} />;'],
  ['app/admin/main.tsx', "import { Users } from 'lucide-react';"],
  ['app/admin/forms/member.tsx', "import { Select } from '../../ui/index.ts';"],
  ['app/admin/controller.ts', "import type { AdminClient } from '../../bridge/mcp/admin';"],
  ['bridge/mcp/admin.ts', "import { catalogSchema } from '../../contracts/admin.ts';"],
  ['app/card/task-card.tsx', "import '../ui/index.ts';"],
  ['app/card/task-card.tsx', "import '../../bridge/mcp/card.ts';"],
  ['app/ui/index.ts', "import '../../contracts/task.ts';"],
  ['app/ui/index.ts', "import '../../contracts/avatars.ts';"],
  ['bridge/mcp/card.ts', "import './theme.ts';"],
  ['providers/acp/provider.ts', "import { sep } from 'node:path';"],
  ['bootstrap/configuration.ts', "import '../providers/acp/provider.ts';"],
  ['server/tools/admin.ts', "import { randomUUID } from 'node:crypto';"],
  ['bootstrap/main.ts', "import '@modelcontextprotocol/sdk/server/stdio.js';"],
  ['server/context.ts', "import { fileURLToPath } from 'node:url';"],
  ['server/tools/tasks.ts', "import { randomUUID } from 'node:crypto';"],
  ['server/member/bridge.ts', "import { randomBytes } from 'node:crypto';"],
  ['server/member/bridge.ts', "import { createServer } from 'node:http';"],
  ['server/member/bridge.ts', "import { z } from 'zod';"],
  [
    'server/member/bridge.ts',
    "import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';",
  ],
  ['storage/tasks/ownership.ts', "import { randomUUID } from 'node:crypto';"],
  ['server/mentions/search.ts', "import { memberIcon } from '../../contracts/avatars.ts';"],
  ['server/mentions/search.ts', "import { mentionInput } from '../../contracts/mcp.ts';"],
  ['server/Mentions/search.ts', "import { memberIcon } from '../../contracts/avatars.ts';"],
  ['server/Mentions/search.ts', "import { mentionInput } from '../../contracts/mcp.ts';"],
  ['app/card/main.tsx', "import 'react-dom/client';"],
  ['storage/tasks/store.ts', "import 'node:sqlite';"],
  ['storage/tasks/store.ts', "import '../database.ts';"],
  ['storage/tasks/store.ts', "import '../../core/ports/tasks.ts';"],
  ['core/tasks/service.ts', "import '../ports/tasks.ts';"],
  ['core/tasks/service.ts', "import './review.ts';"],
  ['core/tasks/service.ts', "import './service.internal.ts';"],
  ['server/tools/task.ts', "import '../../core/tasks/service.ts';"],
  ['server/tools/task.ts', "import '../../core/tasks/service.js';"],
  ['server/tools/task.ts', "export { createTaskService } from '../../core/tasks/SERVICE.JS';"],
  ['storage/database.ts', "import 'node:sqlite';"],
  ['storage/database.ts', "import './schema.ts';"],
  ['storage/schema.ts', "import type { DatabaseSync } from 'node:sqlite';"],
  ['storage/configuration/store.ts', "import 'node:sqlite';"],
  ['storage/configuration/model-names.ts', "import { stderr } from 'node:process';"],
  ['storage/configuration/store.ts', "import { withTeamsDatabase } from '../database.ts';"],
  ['storage/configuration/store.ts', "import { withTeamsDatabase } from '../Database.ts';"],
  ['storage/configuration/store.ts', "import { builtInProviderId } from '../schema.ts';"],
  ['storage/sessions/store.ts', "import { withTeamsDatabase } from '../database.js';"],
  ['storage/sessions/store.ts', "import { schemaVersion } from '../schema.ts';"],
  [
    'core/members/service.ts',
    "import type { ConfigurationStore } from '../ports/configuration.ts';",
  ],
  ['contracts/configuration.ts', "import { z } from 'zod';"],
  [
    'providers/deepseek-harness/provider.ts',
    "import { env, execPath, platform } from 'node:process';",
  ],
  ['core/team.ts', 'if (a && b && c) { run(); }'],
  ['contracts/session.ts', 'export type Member = { id: string };'],
  ['core/team.ts', "import type { Member } from '../contracts/session.js';"],
  ['server/team.ts', "export { start } from '../core/team.js';"],
  ['server/mcp.ts', "import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';"],
  [
    'bootstrap/main.ts',
    "import '../server/mcp.js'; import '../providers/deepseek-harness/provider.ts';",
  ],
  ['providers/acp/transport.ts', "import { spawn } from 'node:child_process';"],
  ['providers/acp/client.ts', "import '@agentclientprotocol/sdk';"],
  ['providers/deepseek-harness/provider.ts', "import '../acp/client.ts';"],
  ['providers/deepseek-harness/entry.ts', "import { execFile } from 'node:child_process';"],
  ['storage/credentials/desktop.ts', "import { execFile } from 'node:child_process';"],
  ['storage/credentials/system.ts', "import { spawn } from 'node:child_process';"],
  ['storage/credentials/system.ts', "import { Buffer, isUtf8 } from 'node:buffer';"],
  ['providers/deepseek-harness/secure-launch.ts', "import { createRequire } from 'node:module';"],
  ['providers/acp/environment.ts', "import { env } from 'node:process';"],
  ['providers/deepseek-harness/entry.ts', "import { stat } from 'node:fs/promises';"],
  ['storage/sessions/store.ts', "import 'node:sqlite';"],
  ['storage/store.ts', "import { readFile } from 'node:fs/promises';"],
  ['bridge/host.ts', "import { App } from '@modelcontextprotocol/ext-apps';"],
  ['app/card.tsx', "import { status } from '../bridge/host.js';\n\nexport const card = <p />;"],
  ['core/nested/logic.ts', "export * from '../../contracts/session.js';"],
  ['core/context.ts', 'export function read(process: string) { return process; }'],
];

for (const [file, code, rule] of [
  ['core/team.ts', 'try { run(); } catch {}', 'no-restricted-syntax'],
  ['core/team.ts', 'if (a && b && c && d) { run(); }', 'studio/readable-condition'],
  ['core/team.ts', '// hidden shortcut', 'studio/no-source-comments'],
  ['app/card.tsx', 'function Card() { if (ready) { useState(1); } }', 'react-hooks/rules-of-hooks'],
]) {
  test('apply shared rule ' + rule, async () => {
    assert.ok((await diagnostics(file, code)).includes(rule));
  });
}

for (const [code, rule] of [
  ['<input />', 'no-restricted-syntax'],
  ['<select />', 'no-restricted-syntax'],
  ['<textarea />', 'no-restricted-syntax'],
  ['<div style={{padding:1}} />', 'teams/no-inline-style'],
  ['<div {...{style:{padding:1}}} />', 'teams/no-inline-style'],
  ['<div {...{["style"]:{padding:1}}} />', 'teams/no-inline-style'],
]) {
  test('require shared controls and CSS for ' + code, async () => {
    for (const file of [
      'app/admin/forms/editor.tsx',
      'app/card/body.tsx',
      'app/admin/forms/editor.jsx',
      'app/card/body.jsx',
    ]) {
      assert.deepEqual(await diagnostics(file, 'const fragment = ' + code + ';'), [rule]);
    }
  });
}

for (const expression of [
  '{ style: { padding: 1 } } as const',
  '{ style } as Props',
  '{ ["style"]: value } satisfies Props',
  '(({ "style": value } as const) satisfies Props)!',
]) {
  test('reject inline style in a typed JSX spread ' + expression, async () => {
    for (const file of ['app/admin/forms/editor.tsx', 'app/card/body.tsx']) {
      const code = 'const fragment = <div {...(' + expression + ')} />;';
      assert.deepEqual(await diagnostics(file, code), ['teams/no-inline-style']);
    }
  });
}

test('allow a spread with no explicit style in Teams page markup', async () => {
  assert.deepEqual(
    await diagnostics('app/card/body.jsx', 'const fragment = <div {...{title: "任务"}} />;'),
    [],
  );
});

for (const [file, code] of allowed) {
  test('allow ' + file + ' ' + code, async () => {
    assert.deepEqual(await diagnostics(file, code), []);
  });
}

const rejected = [
  ['core/tasks/service.ts', "import { Marked } from 'marked';"],
  ['app/card/task-card.tsx', "import { decodeHTMLStrict } from 'entities';"],
  ['app/admin/page.tsx', "import '../card/task-card.tsx';"],
  ['app/card/task-card.tsx', "import '../../bridge/mcp/admin.ts';"],
  ['app/card/task-card.tsx', "import '../../bridge/mcp/admin';"],
  ['app/card/task-card.tsx', "import '../../contracts/admin';"],
  ['app/card/task-card.tsx', "import '../../bridge/mcp/../mcp/ADMIN.js';"],
  ['app/Card/task-card.tsx', "import '../../contracts/ADMIN';"],
  ['app/ui/index.ts', "export * from '../../contracts/admin.ts';"],
  ['app/theme/index.ts', "export * from '../../bridge/mcp/admin';"],
  ['bridge/mcp/theme.ts', "import './admin.ts';"],
  ['bridge/mcp/theme.ts', "export * from '../../contracts/admin';"],
  ['contracts/card.ts', "export * from './admin.ts';"],
  ['bridge/mcp/card.ts', "import './admin';"],
  ['app/ui/index.ts', "import '../../bridge/mcp/admin.ts';"],
  ['bridge/mcp/card.ts', "import './admin.ts';"],
  ['app/admin/form.tsx', "import '@modelcontextprotocol/ext-apps';"],
  ['bootstrap/main.ts', "import '../providers/acp/transport.ts';"],
  ['server/tools/admin.ts', "import '../../storage/configuration/store.ts';"],
  ['server/tools/admin.ts', "import '../../core/ports/configuration.ts';"],
  ['server/mentions/search.ts', "import '../tools/admin.ts';"],
  ['server/tools/start.ts', "import '../../core/sessions/manager.ts';"],
  ['server/tools/start.ts', "import '../../core/ports/provider.ts';"],
  ['server/tools/start.ts', "import '../../providers/deepseek-harness/provider.ts';"],
  ['server/mentions/search.ts', "import '../../core/tasks/service.ts';"],
  ['server/mentions/search.ts', "import '../tools/tasks.ts';"],
  ['server/mentions/search.ts', "import '../../bootstrap/tasks.ts';"],
  ['server/mentions/search.ts', "import '../../storage/configuration/store.ts';"],
  ['server/Mentions/search.ts', "import '../../core/tasks/service.ts';"],
  ['server/Mentions/search.ts', "export * from '../tools/tasks.ts';"],
  ['server/MENTIONS/search.ts', "import '../../core/members/service.ts';"],
  ['server/mentions/search.ts', "import '../../core/tasks/../tasks/service.js';"],
  ['server/tools/start.ts', "import 'node:url';"],
  ['server/tools/start.ts', "import 'node:crypto';"],
  ['server/tools/review.ts', "import '../../core/tasks/lifecycle.ts';"],
  ['app/card/main.tsx', "import '../../server/tools/tasks.ts';"],
  ['server/context.ts', "import 'node:child_process';"],
  ['server/tools/tasks.ts', "import { createServer } from 'node:http';"],
  ['server/context.ts', "import '@modelcontextprotocol/sdk/server/streamableHttp.js';"],
  ['server/member/bridge.ts', "import '../../storage/tasks/store.ts';"],
  ['server/member/bridge.ts', "import { exec } from 'node:child_process';"],
  ['server/tools/start.ts', "import '@modelcontextprotocol/sdk/server/stdio.js';"],
  ['core/tasks/lifecycle.ts', "import 'node:sqlite';"],
  ['core/tasks/execution.ts', "import '../../storage/tasks/store.ts';"],
  ['server/tools/task.ts', "export * from '../../core/ports/tasks.ts';"],
  ['server/tools/task.ts', "import '../../core/tasks/review.ts';"],
  ['server/tools/task.ts', "import '../../core/tasks/service.internal.ts';"],
  ['server/tools/task.ts', "export * from '../../core/tasks/service.review.js';"],
  ['server/tools/task.ts', "export { reviewTask } from '../../core/tasks/./SERVICE.INTERNAL.TS';"],
  ['server/tools/task.ts', "import '../../core/tasks/service';"],
  ['server/tools/task.ts', "import '../../core/tasks/service.mjs';"],
  ['providers/acp/client.ts', "import '../../core/tasks/service.ts';"],
  ['providers/acp/client.ts', "import '../../core/tasks/SERVICE.JS';"],
  ['providers/acp/client.ts', "import '../../core/tasks/lifecycle.ts';"],
  ['providers/acp/client.ts', "import '../../core/ports/tasks.ts';"],
  ['storage/configuration/store.ts', "import '../tasks/store.ts';"],
  ['app/card/task.ts', "import '../../storage/tasks/store.ts';"],
  ['bootstrap/tasks.ts', "import '../../tests/fixtures/acp-agent.mjs';"],
  ['storage/projects.ts', "import 'node:sqlite';"],
  [
    'storage/projects.ts',
    "import { withTeamsDatabase } from './database.ts';\n\nexport function reset(directory: string) { return withTeamsDatabase(directory, (database) => database.prepare('DELETE FROM members').run()); }",
  ],
  ['storage/projects.ts', "import './configuration/../database.js';"],
  ['storage/projects.ts', "import './database';"],
  ['storage/projects.ts', "import './Database.ts';"],
  ['storage/projects.ts', "import './schema.ts';"],
  ['storage/projects.ts', "import 'storage/database.ts';"],
  ['storage/diagnostics.ts', "export { withTeamsDatabase } from './database.ts';"],
  ['storage/diagnostics.ts', "export * from './schema.js';"],
  ['storage/diagnostics.ts', "export * from './Schema.JS';"],
  ['storage/Configuration/store.ts', "import 'node:sqlite';"],
  ['storage/Configuration/store.ts', "import '../Database.ts';"],
  ['server/settings/save.ts', "import '../../core/ports/configuration.js';"],
  ['server/settings/save.ts', "import '../../core/ports/Configuration.ts';"],
  ['server/settings/save.ts', "import '../../core/ports/../ports/configuration.js';"],
  ['server/settings/save.ts', "import 'core/ports/configuration.ts';"],
  ['server/settings/save.ts', "export * from '../../core/ports/configuration.ts';"],
  ['server/settings/save.ts', "import '../../storage/configuration/store.ts';"],
  ['providers/deepseek-harness/provider.ts', "import '../../core/ports/configuration.ts';"],
  ['contracts/configuration.ts', "import '../providers/deepseek-harness/provider.ts';"],
  ['core/providers/service.ts', "import 'node:sqlite';"],
  ['app/admin/members/editor.tsx', "import '../../../core/members/service.ts';"],
  ['server/team.ts', "import 'core';"],
  ['providers/deepseek-harness/launcher.ts', "import { getBuiltinModule } from 'node:process';"],
  ['storage/configuration/store.ts', "import { stderr } from 'node:process';"],
  ['storage/configuration/model-names.ts', "import { env } from 'node:process';"],
  ['providers/deepseek-harness/launcher.ts', "import process from 'node:process';"],
  ['providers/deepseek-harness/launcher.ts', "export * from 'node:process';"],
  ['acp/transport.ts', "import 'node:child_process';"],
  ['core/ports/session.ts', "import '../../storage/sessions/store.ts';"],
  ['providers/deepseek-harness/launcher.ts', "import 'node:child_process';"],
  ['providers/deepseek-harness/entry.ts', "import { exec } from 'node:child_process';"],
  ['storage/credentials/desktop.ts', "import { exec } from 'node:child_process';"],
  ['storage/credentials/desktop.ts', "import { spawn } from 'node:child_process';"],
  ['storage/credentials/system.ts', "import { exec } from 'node:child_process';"],
  ['storage/credentials/target.ts', "import { spawn } from 'node:child_process';"],
  ['providers/deepseek-harness/provider.ts', "import { createRequire } from 'node:module';"],
  ['providers/acp/environment.ts', "import { execPath } from 'node:process';"],
  ['providers/deepseek-harness/entry.ts', "import { readFile } from 'node:fs/promises';"],
  ['providers/deepseek-harness/provider.ts', "import '@agentclientprotocol/sdk';"],
  ['providers/acp/client.ts', "import '../deepseek-harness/provider.ts';"],
  ['core/sessions/manage.ts', "import '@agentclientprotocol/sdk';"],
  ['providers/acp/client.ts', "import 'node:sqlite';"],
  ['storage/sessions/store.ts', "import '../../providers/acp/client.ts';"],
  ['other/test.ts', 'export const value = 1;'],
  ['contracts/keys.ts', "import type { Team } from '../core/team.js';"],
  ['core/team.ts', "export * from '../providers/dsh.js';"],
  ['core/team.ts', "export { start } from '../server/mcp.js';"],
  ['core/team.ts', "import '../contracts/../storage/store.js';"],
  ['app/card.tsx', "import '../contracts/%2e%2e/server/mcp.js';"],
  ['app/card.tsx', "import '../server/mcp.js';"],
  ['app/card.tsx', "import '@modelcontextprotocol/ext-apps';"],
  ['bridge/host.ts', "import '../core/team.js';"],
  ['server/team.ts', "import '../storage/db.js';"],
  ['server/team.ts', "import 'node:child_process';"],
  ['storage/db.mts', "import 'child_process';"],
  ['providers/deepseek-harness/provider.ts', "import 'node:fs/promises';"],
  ['core/team.ts', "import '../../../luming-studio-ii/runtime/shared.mjs';"],
  ['bootstrap/main.ts', "import '../app/card.js';"],
  ['core/team.ts', '/* eslint-disable */ import "node:fs";'],
];

for (const [file, code] of rejected) {
  test('reject ' + file + ' ' + code, async () => {
    assert.ok((await diagnostics(file, code)).includes('teams/dependencies'));
  });
}

for (const [file, code] of [
  ['app/card.tsx', 'window.openai.callTool();'],
  ['app/card.tsx', 'localStorage.getItem("member");'],
  ['core/team.ts', 'globalThis.fetch(url);'],
  ['core/team.ts', 'process.env.DSH_HOME;'],
  ['core/team.ts', 'console.log("stdout");'],
  ['app/card.jsx', 'fetch(url);'],
  ['server/tools.cjs', "require('node:child_process');"],
  ['core/team.ts', 'import(moduleName);'],
  ['core/team.ts', 'import cp = require("node:child_process");'],
  ['app/card.tsx', 'import.meta.glob("../core/*.ts");'],
  ['contracts/keys.ts', 'type Team = import("../core/team.js").Team;'],
]) {
  test('reject indirect access ' + code, async () => {
    const ids = await diagnostics(file, code);
    assert.ok(ids.includes('no-restricted-globals') || ids.includes('no-restricted-syntax'));
  });
}

for (const code of [
  'window.openai.callTool();',
  'const { openai: host } = window; host.callTool();',
  'export function read(window) { return window.fetch(); }',
  'export function read(window) { const { fetch: readValue } = window; return readValue(); }',
  'export function read(fetch) { return fetch(); }',
]) {
  test('allow Bridge host access or local binding ' + code, async () => {
    assert.deepEqual(await diagnostics('bridge/host.ts', code), []);
  });
}

for (const [code, rule] of [
  ['window.fetch(url);', 'no-restricted-globals'],
  ['window["fetch"](url);', 'no-restricted-globals'],
  ['window.localStorage.getItem("member");', 'no-restricted-globals'],
  ['const { fetch: request } = window; request(url);', 'teams/restricted-window-destructuring'],
  [
    'const { ["localStorage"]: storage } = window; storage.getItem("member");',
    'teams/restricted-window-destructuring',
  ],
  [
    'let request; ({ fetch: request } = window); request(url);',
    'teams/restricted-window-destructuring',
  ],
  [
    'export function read({ fetch: request } = window) { return request(url); }',
    'teams/restricted-window-destructuring',
  ],
]) {
  test('reject Bridge global I/O ' + code, async () => {
    assert.ok((await diagnostics('bridge/host.ts', code)).includes(rule));
  });
}
