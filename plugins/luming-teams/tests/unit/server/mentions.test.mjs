import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { ErrorCode } from '@modelcontextprotocol/sdk/types.js';
import { registerMentions } from '../../../src/server/mentions/search.ts';

const reviewer = {
  id: '019d7bfe-9748-7001-84ab-297eba18d602',
  name: '审查官',
  description: '代码审查 Review',
  avatar: 'owl',
  instructions: 'private member instructions',
  providerId: 'private provider identity',
};
const developer = {
  id: '19d7bfee-9748-4001-84ab-297eba18d602',
  name: '前端工程师',
  description: '交互开发 Web',
  avatar: 'whale',
};
const replacement = {
  ...reviewer,
  id: '29d7bfee-9748-4001-84ab-297eba18d602',
};

async function setup(t) {
  let members = [developer, reviewer];
  let failure;
  const server = new McpServer({ name: 'mentions-test', version: '1' });
  registerMentions(server, () => {
    if (failure) {
      throw failure;
    }

    return members;
  });
  const client = new Client({ name: 'mentions-test', version: '1' });
  const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  t.after(async () => {
    await client.close();
    await server.close();
  });

  return {
    client,
    search: (query) => client.callTool({ name: 'team_mentions', arguments: { query } }),
    setMembers: (value) => {
      members = value;
    },
    setFailure: (error) => {
      failure = error;
    },
  };
}

test('registers the read-only app tool and preserves member order in composer search', async (t) => {
  const { client, search } = await setup(t);
  const { tools } = await client.listTools();
  const tool = tools.find((entry) => entry.name === 'team_mentions');
  assert.equal(tool.annotations?.readOnlyHint, true);
  assert.deepEqual(tool._meta?.ui?.visibility, ['app']);

  const result = await search('');
  assert.deepEqual(result.content, []);
  const { items } = result.structuredContent;
  assert.deepEqual(
    items.map((item) => item.name),
    [developer.name, reviewer.name],
  );
  assert.deepEqual(items[1], {
    type: 'resource_link',
    uri: 'luming-teams://members/' + reviewer.id,
    name: reviewer.name,
    mimeType: 'application/json',
    description: reviewer.description,
    icons: items[1].icons,
  });
  assert.match(items[1].icons[0].src, /^data:image\/svg\+xml,/u);
  assert.ok(!JSON.stringify(result).includes('private'));

  assert.deepEqual(
    (await search('  reVIEW  ')).structuredContent.items.map((item) => item.name),
    [reviewer.name],
  );
  assert.deepEqual(
    (await search('审查')).structuredContent.items.map((item) => item.name),
    [reviewer.name],
  );
  assert.deepEqual((await search('无匹配')).structuredContent.items, []);
  const malformed = await client.callTool({
    name: 'team_mentions',
    arguments: { query: 3 },
  });
  assert.equal(malformed.isError, true);
});

test('reads member resources by identity with current display data and rejects stale references', async (t) => {
  const { client, search, setMembers } = await setup(t);
  const { items } = (await search('审查')).structuredContent;
  const { uri } = items[0];
  const { resourceTemplates } = await client.listResourceTemplates();
  assert.equal(resourceTemplates[0].uriTemplate, 'luming-teams://members/{memberId}');

  setMembers([{ ...reviewer, name: '高级审查官' }]);
  const result = await client.readResource({ uri });
  assert.equal(result.contents[0].mimeType, 'application/json');
  assert.deepEqual(JSON.parse(result.contents[0].text), {
    kind: 'team_member',
    memberId: reviewer.id,
    name: '高级审查官',
    description: reviewer.description,
    enabled: true,
  });
  setMembers([replacement]);
  assert.deepEqual(
    (await search('审查')).structuredContent.items.map((item) => item.uri),
    ['luming-teams://members/' + replacement.id],
  );
  await assert.rejects(client.readResource({ uri }), /成员已不可用/u);
  setMembers([]);
  assert.deepEqual((await search('')).structuredContent.items, []);
  await assert.rejects(client.readResource({ uri: 'luming-teams://members/' + replacement.id }));
});

test('rejects nonmember URIs and altered member references', async (t) => {
  const { client } = await setup(t);
  const prefix = 'luming-teams://members/';
  for (const uri of [
    prefix + reviewer.id + '/other',
    prefix + reviewer.id.toUpperCase(),
    prefix + '%30' + reviewer.id.slice(1),
    prefix + reviewer.id + '%2Fother',
    prefix + reviewer.id + ',' + developer.id,
    prefix + 'not-a-member-id',
    prefix + reviewer.id + '?project=other',
    prefix + reviewer.id + '?',
    prefix + reviewer.id + '#fragment',
    prefix + reviewer.id + '#',
    'luming-teams://MEMBERS/' + reviewer.id,
    'luming-teams://other/' + reviewer.id,
    'luming-teams://somebody@members/' + reviewer.id,
    'file:///tmp/member.json',
  ]) {
    await assert.rejects(client.readResource({ uri }), { code: ErrorCode.InvalidParams });
  }
});

test('rejects malformed candidate IDs and preserves the SDK canonical resource URI', async (t) => {
  const { client, search, setMembers } = await setup(t);
  const prefix = 'luming-teams://members/';
  const malformed = { ...reviewer, id: 'not-a-member-id' };
  setMembers([malformed, reviewer]);
  const canonical = prefix + reviewer.id;
  assert.deepEqual(
    (await search('')).structuredContent.items.map((item) => item.uri),
    [canonical],
  );
  await assert.rejects(client.readResource({ uri: prefix + malformed.id }), {
    code: ErrorCode.InvalidParams,
  });
  const expected = await client.readResource({ uri: canonical });
  const resolved = await client.readResource({ uri: prefix + 'unused/../' + reviewer.id });
  assert.deepEqual(resolved, expected);
  assert.equal(resolved.contents[0].uri, canonical);
});

test('catalog failures return safe errors without reading a different member', async (t) => {
  const { client, search, setFailure } = await setup(t);
  const { uri } = (await search('审查')).structuredContent.items[0];
  setFailure(new Error('private config and launch path'));
  const result = await search('');
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /无法读取团队成员/u);
  assert.ok(!JSON.stringify(result).includes('private'));

  await assert.rejects(client.readResource({ uri }), (error) => {
    assert.match(error.message, /无法读取团队成员/u);
    assert.ok(!String(error).includes('private'));

    return true;
  });
});
