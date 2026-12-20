import { defaultProviderId } from '../../../src/contracts/configuration.ts';
import { teamsVersion } from '../../../src/contracts/version.ts';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ElicitRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { expect } from '@playwright/test';
import { createTeamMcp } from '../../../src/bootstrap/mcp.ts';
import { createTeamConfiguration } from '../../../src/bootstrap/configuration.ts';
import { createTeamTasks } from '../../../src/bootstrap/tasks.ts';
import { context, iconSrc, settled, waitFor } from '../../../tests/support/mcp.mjs';
import { request, verdict } from '../../../tests/support/task.mjs';

const adminUri = `ui://luming-teams/admin-${teamsVersion}.html`;
const fixtureFile = fileURLToPath(
  new URL('../../../tests/fixtures/acp-agent.mjs', import.meta.url),
);

async function connect(directory, cardHtml, adminHtml) {
  const server = createTeamMcp({ directory, cardHtml, adminHtml, iconSrc });
  const client = new Client(
    { name: 'luming-teams-browser-e2e', version: '1' },
    {
      capabilities: { elicitation: { form: {} } },
    },
  );
  client.setRequestHandler(ElicitRequestSchema, async () => ({ action: 'accept' }));
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  function call(name, args, metadata) {
    return client.callTool({ name, arguments: args, _meta: metadata });
  }

  async function invoke(name, args, metadata) {
    const response = await call(name, args, metadata);
    assert.ok(!response.isError, JSON.stringify(response.content));
    assert.ok(response.structuredContent);

    return response;
  }

  async function close() {
    await server.drain();
    await client.close();
    await server.close();
  }

  return { client, call, invoke, close };
}

async function render(page, html, initial, connection, metadata, theme, tool = 'team_admin') {
  const operations = [];
  await page.exposeBinding('teamsCall', async (_source, name, args) => {
    operations.push({ name, args });
    assert.equal(name, tool);

    return connection.call(name, args, metadata);
  });
  await page.setContent(
    '<style>body{margin:0}iframe{display:block;width:100vw;height:100vh;border:0}</style><iframe title="鹿鸣团队"></iframe>',
  );
  await page.evaluate(
    ({ html, initial, theme }) => {
      const iframe = document.querySelector('iframe');
      function send(message) {
        iframe.contentWindow.postMessage({ jsonrpc: '2.0', ...message }, '*');
      }

      window.teamsHost = {
        theme(value, variables) {
          send({
            method: 'ui/notifications/host-context-changed',
            params: { theme: value, ...(variables === undefined ? {} : { styles: { variables } }) },
          });
        },
      };
      window.addEventListener('message', (event) => {
        if (event.source !== iframe.contentWindow) {
          return;
        }

        const message = event.data;
        switch (message.method) {
          case 'ui/initialize':
            window.teamsHost.appVersion = message.params.appInfo.version;
            send({
              id: message.id,
              result: {
                protocolVersion: message.params.protocolVersion,
                hostInfo: { name: 'Luming Teams Browser Host', version: '1' },
                hostCapabilities: { serverTools: {} },
                hostContext: { theme, displayMode: 'fullscreen' },
              },
            });
            break;
          case 'ui/notifications/initialized':
            send({ method: 'ui/notifications/tool-result', params: initial });
            break;
          case 'tools/call':
            void window.teamsCall(message.params.name, message.params.arguments).then(
              (result) => send({ id: message.id, result }),
              (error) => send({ id: message.id, error: { code: -32603, message: String(error) } }),
            );
            break;
        }
      });
      iframe.setAttribute('sandbox', 'allow-scripts');
      iframe.srcdoc = html.replace(
        '<head>',
        "<head><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:\">",
      );
    },
    { html, initial, theme },
  );

  await expect.poll(() => page.evaluate(() => window.teamsHost.appVersion)).toBe(teamsVersion);
  return { frame: page.frameLocator('iframe'), page, operations };
}

export async function setupAdmin(browserContext) {
  const cardHtml = readFileSync(new URL('../../../dist/card/card.html', import.meta.url), 'utf8');
  const adminHtml = readFileSync(
    new URL('../../../dist/admin/admin.html', import.meta.url),
    'utf8',
  );
  const directory = mkdtempSync(join(tmpdir(), 'teams-admin-e2e-'));
  const project = join(directory, '项目甲');
  const other = join(directory, '项目乙');
  for (const root of [project, other]) {
    mkdirSync(join(root, 'src'), { recursive: true });
    writeFileSync(join(root, 'src', 'view.ts'), 'export const width = 320;\n');
  }

  const configuration = createTeamConfiguration(directory);
  const initial = configuration.provider.get(defaultProviderId);
  configuration.provider.update(initial.id, initial.revision, {
    settings: { ...initial.settings, entryPath: fixtureFile, promptTimeoutMs: 5000 },
  });
  const connections = [];
  const pages = [];
  const trace = join(directory, 'acp-trace.ndjson');

  async function open(page, { threadId = 'admin-thread', root = project, theme = 'light' } = {}) {
    const connection = await connect(directory, cardHtml, adminHtml);
    connections.push(connection);
    pages.push(page);
    const metadata = context(root, threadId);
    const result = await connection.invoke('team_manage', {}, metadata);
    assert.ok(result._meta.adminToken, 'The Thread entrypoint must grant the current panel access');
    const response = await connection.client.readResource({ uri: adminUri });
    assert.equal(response.contents[0].text, adminHtml);
    assert.match(response.contents[0].mimeType, /text\/html/u);
    const host = await render(page, response.contents[0].text, result, connection, metadata, theme);

    return { ...host, connection, metadata };
  }

  async function model(root = project, threadId = 'astra-thread') {
    const connection = await connect(directory, cardHtml, adminHtml);
    connections.push(connection);
    const metadata = context(root, threadId);

    return { connection, metadata };
  }

  async function openCard({ connection, metadata }, started) {
    const group = Array.isArray(started.structuredContent.tasks);
    const page = await browserContext.newPage();
    pages.push(page);
    await page.setViewportSize({ width: 460, height: 350 });
    const { tools } = await connection.client.listTools();
    const uri = tools.find((tool) => tool.name === (group ? 'team_start_group' : 'team_start'))
      ._meta.ui.resourceUri;
    const { contents } = await connection.client.readResource({ uri });
    assert.equal(contents[0].text, cardHtml);

    return render(
      page,
      contents[0].text,
      started,
      connection,
      metadata,
      'light',
      group ? 'team_group_progress' : 'team_progress',
    );
  }

  async function delegate(memberId, root, id, decision, changes) {
    const { connection, metadata } = await model(root);
    const started = await connection.invoke('team_start', request(memberId, id, changes), metadata);
    const submitted = await waitFor(
      connection,
      started.structuredContent.taskId,
      metadata,
      settled,
    );
    assert.equal(submitted.status, 'submitted');
    const input = {
      taskId: submitted.taskId,
      reviewToken: submitted.reviewToken,
      ...verdict(submitted.revision, decision),
    };
    const result = await connection.invoke('team_review', input, metadata);

    return result.structuredContent;
  }

  async function close(info) {
    for (const page of pages) {
      if (!page.isClosed()) {
        if (info.status !== info.expectedStatus) {
          const path = info.outputPath('failure-' + pages.indexOf(page) + '.png');
          await page.screenshot({ path });
          await info.attach('失败现场', { path, contentType: 'image/png' });
        }
        await page.close();
      }
    }
    for (const root of [project, other]) {
      const tasks = createTeamTasks({ directory, project: root });
      for (const task of tasks.list().filter((item) => !settled(item))) {
        if (!settled(tasks.get(task.id))) {
          tasks.cancel(task.id);
        }
      }
    }
    for (const connection of connections) {
      await connection.close();
    }
    rmSync(directory, { recursive: true, force: true, maxRetries: 5 });
  }

  return {
    directory,
    project,
    other,
    configuration,
    fixtureFile,
    trace,
    open,
    openCard,
    model,
    delegate,
    close,
    traceExists: () => existsSync(trace),
    newPage: () => browserContext.newPage(),
  };
}

export async function capture(host, info, name) {
  const path = info.outputPath(name + '.png');
  await host.page.locator('iframe').screenshot({ path });
  await info.attach(name, { path, contentType: 'image/png' });
}

export async function assertFits(host) {
  const fits = await host.frame
    .locator('html')
    .evaluate((element) => element.scrollWidth <= element.clientWidth);
  expect(fits).toBe(true);
}
