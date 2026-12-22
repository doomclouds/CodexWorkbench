import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const plugins = join(import.meta.dirname, '..', 'plugins');
const requireTeams = createRequire(join(plugins, 'luming-teams', 'package.json'));
const { Client } = requireTeams('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = requireTeams('@modelcontextprotocol/sdk/client/stdio.js');
const combinedLimit = 55_000;
const toolLimit = 8_000;
const scalarKeys = ['$ref', 'type', 'description', 'encrypted', 'enum', 'minItems', 'required'];
const alternatives = ['anyOf', 'oneOf', 'allOf'];

function inferredType(schema) {
  if (schema.properties || schema.required || 'additionalProperties' in schema) {
    return 'object';
  }
  if (schema.items || schema.prefixItems) {
    return 'array';
  }
  if (schema.enum || schema.format || 'const' in schema) {
    return 'string';
  }
  if (
    ['minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf'].some(
      (key) => key in schema,
    )
  ) {
    return 'number';
  }
}

function parameters(schema, references) {
  if (typeof schema === 'boolean') {
    return { type: 'string' };
  }

  const value = Object.fromEntries(
    scalarKeys.filter((key) => key in schema).map((key) => [key, schema[key]]),
  );

  if ('const' in schema) {
    value.enum = [schema.const];
  }
  if (!value.type && !value.$ref && !alternatives.some((key) => key in schema)) {
    value.type = inferredType(schema);
    if (!value.type) {
      return {};
    }
  }

  if (value.$ref) {
    references.add(value.$ref);
  }
  if (schema.properties) {
    value.properties = Object.fromEntries(
      Object.entries(schema.properties).map(([name, child]) => [
        name,
        parameters(child, references),
      ]),
    );
  }
  for (const key of alternatives) {
    if (schema[key]) {
      value[key] = schema[key].map((child) => parameters(child, references));
    }
  }
  if ('additionalProperties' in schema) {
    const extra = schema.additionalProperties;
    value.additionalProperties = typeof extra === 'boolean' ? extra : parameters(extra, references);
  }
  if ('items' in schema) {
    value.items = parameters(schema.items, references);
  }
  const types = [value.type].flat();
  if (types.includes('object')) {
    value.properties ??= {};
  }
  if (types.includes('array')) {
    value.items ??= { type: 'string' };
  }
  return value;
}

function modelParameters(schema) {
  const references = new Set();
  const result = parameters(schema, references);
  for (const ref of references) {
    const [root, table, key] = decodeURIComponent(ref).split('/');
    assert.ok(
      root === '#' && ['definitions', '$defs'].includes(table) && key,
      `Unsupported schema reference: ${ref}`,
    );
    const name = key.replaceAll('~1', '/').replaceAll('~0', '~');
    assert.ok(Object.hasOwn(schema[table] ?? {}, name), `Missing schema definition: ${ref}`);
    result[table] ??= Object.create(null);
    result[table][name] ??= parameters(schema[table][name], references);
  }
  return result;
}

export function measureCatalog({ name, displayName, instructions, tools }) {
  const entries = [];
  for (const tool of tools) {
    const visibility = tool._meta?.ui?.visibility;
    if (visibility && !visibility.includes('model')) {
      continue;
    }

    const spec = {
      type: 'namespace',
      name: 'mcp__' + name.replaceAll('-', '_'),
      description: instructions ?? '',
      tools: [
        {
          type: 'function',
          name: tool.name,
          description:
            (tool.description ?? '') + '. This tool is part of plugin `' + displayName + '`.',
          strict: false,
          parameters: modelParameters(tool.inputSchema),
        },
      ],
    };
    entries.push({ name: tool.name, bytes: Buffer.byteLength(JSON.stringify(spec)) });
  }

  return { name, entries, total: entries.reduce((sum, entry) => sum + entry.bytes, 0) };
}

export function checkBudget(catalogs) {
  const total = catalogs.reduce((sum, catalog) => sum + catalog.total, 0);
  for (const catalog of catalogs) {
    for (const entry of catalog.entries) {
      assert.ok(
        entry.bytes <= toolLimit,
        `${catalog.name}/${entry.name}: ${entry.bytes} bytes exceeds ${toolLimit}`,
      );
    }
  }
  assert.ok(
    total <= combinedLimit,
    `Combined model tool budget exceeded: ${total} > ${combinedLimit} UTF-8 bytes. Reduce repeated server instructions and tool descriptions.`,
  );

  return total;
}

export function checkWorkbenchTools(catalogs) {
  const expected = new Map([
    [
      'luming-studio-ii',
      [
        'artifact_activity',
        'artifact_apply',
        'artifact_assets',
        'artifact_context',
        'artifact_export',
        'artifact_feedback',
        'artifact_list',
        'artifact_manage',
        'artifact_proposal',
        'artifact_read',
        'artifact_receipt',
        'artifact_share',
        'artifact_suggest',
        'artifact_tag_list',
        'document_read',
        'document_write',
        'folder_list',
        'folder_manage',
        'html_page_manage',
        'html_page_read',
        'html_page_write',
        'project_catalog',
        'project_sync',
        'purpose_manage',
        'tag_manage',
        'workbook_batch',
        'workbook_export',
        'workbook_manage',
        'workbook_read',
        'workbook_write',
      ],
    ],
    [
      'luming-teams',
      [
        'team_cancel',
        'team_catalog',
        'team_get',
        'team_list',
        'team_member_create',
        'team_member_delete',
        'team_member_update',
        'team_provider_create',
        'team_provider_delete',
        'team_provider_update',
        'team_review',
        'team_send_message',
        'team_start',
        'team_start_group',
        'team_wait',
      ],
    ],
  ]);

  for (const [name, required] of expected) {
    const catalog = catalogs.find((item) => item.name === name);
    assert.ok(catalog, `Missing catalog: ${name}`);
    const names = new Set(catalog.entries.map((tool) => tool.name));
    for (const tool of required) {
      assert.ok(names.has(tool), `Missing model tool: ${name}/${tool}`);
    }
  }
}

async function readCatalog(name, home) {
  const cwd = join(plugins, name);
  const manifest = JSON.parse(await readFile(join(cwd, 'plugin.json'), 'utf8'));
  const displayName = manifest.extensions['com.openai'].interface.displayName;
  const { mcpServers } = JSON.parse(await readFile(join(cwd, 'mcp.json'), 'utf8'));
  assert.deepEqual(Object.keys(mcpServers), [name]);
  const launcher = mcpServers[name];
  assert.equal(launcher.command, 'node');
  const client = new Client({ name: 'workbench-budget', version: '1.0.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: launcher.args.map((arg) => arg.replace('${PLUGIN_ROOT}', cwd)),
    cwd,
    env: { HOME: home, USERPROFILE: home, APPDATA: home, LOCALAPPDATA: home },
  });

  try {
    await client.connect(transport);
    const info = client.getServerVersion();
    assert.equal(info?.name, name);
    assert.equal(
      info.version,
      manifest.version,
      `${name} runtime version differs from its manifest. Rebuild the plugin.`,
    );
    const tools = [];
    let cursor;
    do {
      const page = await client.listTools({ cursor });
      tools.push(...page.tools);
      cursor = page.nextCursor;
    } while (cursor);
    return measureCatalog({ name, displayName, instructions: client.getInstructions(), tools });
  } finally {
    await client.close();
  }
}

export async function readWorkbenchCatalogs() {
  const home = await mkdtemp(join(tmpdir(), 'workbench-mcp-budget-'));
  try {
    return [await readCatalog('luming-studio-ii', home), await readCatalog('luming-teams', home)];
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const catalogs = await readWorkbenchCatalogs();
  checkWorkbenchTools(catalogs);
  for (const { name, entries, total } of catalogs) {
    const largest = entries.toSorted((a, b) => b.bytes - a.bytes)[0];
    console.log(
      `${name}: ${entries.length} tools, ${total} bytes (largest: ${largest.name} ${largest.bytes})`,
    );
  }
  const total = checkBudget(catalogs);
  console.log(
    `Combined: ${total}/${combinedLimit} UTF-8 bytes; headroom: ${combinedLimit - total} bytes.`,
  );
}
