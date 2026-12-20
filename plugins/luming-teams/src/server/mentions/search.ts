import { ResourceTemplate, type McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { ErrorCode, McpError, type ResourceLink } from '@modelcontextprotocol/sdk/types.js';
import { mentionInput } from '../../contracts/mcp.ts';
import { memberIcon } from '../../contracts/avatars.ts';

export interface Candidate {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly avatar: string;
  readonly permissionMode?: 'workspace-write';
}

const members = 'luming-teams://members/';
const memberId = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u;

function readCandidates(candidates: () => readonly Candidate[]) {
  try {
    return candidates();
  } catch (error) {
    throw new Error('无法读取团队成员。', { cause: error });
  }
}

function resourceLink(member: Candidate): ResourceLink {
  return {
    type: 'resource_link',
    uri: members + member.id,
    name: member.name,
    description: member.description,
    mimeType: 'application/json',
    icons: memberIcon(member.avatar),
  };
}

function matches(member: Candidate, query: string) {
  return (
    member.name.toLowerCase().includes(query) || member.description.toLowerCase().includes(query)
  );
}

function readMember(
  uri: URL,
  id: string | string[] | undefined,
  candidates: () => readonly Candidate[],
) {
  if (typeof id !== 'string' || !memberId.test(id)) {
    throw new McpError(ErrorCode.InvalidParams, '成员引用格式无效。');
  }

  const member = readCandidates(candidates).find((candidate) => candidate.id === id);
  if (!member) {
    throw new McpError(ErrorCode.InvalidParams, '成员已不可用，请重新选择职位。');
  }

  return {
    contents: [
      {
        uri: uri.href,
        mimeType: 'application/json',
        text: JSON.stringify({
          kind: 'team_member',
          memberId: member.id,
          name: member.name,
          description: member.description,
          enabled: true,
          permissionMode: member.permissionMode,
        }),
      },
    ],
  };
}

export function registerMentions(server: McpServer, candidates: () => readonly Candidate[]) {
  server.registerTool(
    'team_mentions',
    {
      title: '查找团队职位',
      description: '在输入框中按职位名称或职责简介搜索团队成员。',
      inputSchema: mentionInput,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      _meta: { ui: { visibility: ['app'] } },
    },
    ({ query }) => {
      const term = query.trim().toLowerCase();
      const items = readCandidates(candidates)
        .filter((member) => memberId.test(member.id) && matches(member, term))
        .map(resourceLink);

      return { content: [], structuredContent: { items } };
    },
  );
  server.registerResource(
    'team_member',
    new ResourceTemplate(members + '{memberId}', { list: undefined }),
    { title: '团队成员', mimeType: 'application/json' },
    (uri, variables) => readMember(uri, variables.memberId, candidates),
  );
}
