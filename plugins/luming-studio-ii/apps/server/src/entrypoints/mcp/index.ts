import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { Buffer } from 'node:buffer';
import { registerAgentActivity } from './agent-activity.js';
import { createAgentReceiptLookup, registerArtifactApply } from './artifact-apply.js';
import { registerArtifactContext } from './artifact-context.js';
import {
  artifactListSchema,
  listArtifacts,
  registerArtifactTagList,
} from './catalog/artifact-list.js';
import { composerMentions, registerComposerMentions } from './catalog/composer-mentions.js';
import { registerFolderList } from './catalog/folder-list.js';
import { registerFolderManage } from './catalog/folder-manage.js';
import { registerProjectCatalog } from './catalog/project.js';
import { registerTagManage } from './catalog/tag-manage.js';
import { suggestionOptions } from './artifact-feedback-input.js';
import { studioId } from './artifact-tool-input.js';
import { registerArtifactRead } from './artifact-read.js';
import { registerArtifactExportTool } from './artifact-export-tool.js';
import { registerArtifactFeedbackTool } from './artifact-feedback-tool.js';
import { registerArtifactManageTool } from './artifact-manage-tool.js';
import { registerArtifactShareTool } from './artifact-share-tool.js';
import { registerDocumentTools } from './document-tool.js';
import { registerHtmlPageTools } from './html-page-tool.js';
import { registerWorkbookTools } from './workbook-tool.js';
import { studioMcpIcon } from './branding.js';
import { createAppBridge, type AppBridgeOptions } from './bridge.js';
import type { LocalRequest } from './local-request.js';
import { BridgeError } from './errors.js';
import { modelTool, success, type ModelToolOptions } from './model-tool.js';
import { bridgeSchema, openSchema } from './schema.js';

export type { AppBridgeOptions } from './bridge.js';
export { BridgeError } from './errors.js';
export type { LocalRequest } from './local-request.js';
export type { TransferFile } from './transfers.js';

const appUri = 'ui://luming-studio-ii/app';
const appMimeType = 'text/html;profile=mcp-app';
const appTitle = '鹿鸣 · Luming Studio II';
const name = 'luming-studio-ii';
const maxAgentSuggestionBytes = 128 * 1024;

const suggestionSchema = z
  .object({
    boardId: studioId,
    sourceId: studioId,
    commandId: studioId,
    observation: z.string().trim().min(1).max(2000),
    options: suggestionOptions(studioId),
  })
  .strict();

type SuggestionInput = z.infer<typeof suggestionSchema>;
type SuggestionResult = { readonly ok: boolean } & Readonly<Record<string, unknown>>;
type SubmitSuggestion = (input: SuggestionInput, signal: AbortSignal) => Promise<SuggestionResult>;

type AgentDispatch = (body: Uint8Array, signal: AbortSignal) => Promise<Response>;
type AgentRequest = (
  agentId: string,
  request: LocalRequest,
  signal: AbortSignal,
) => Promise<Response>;

interface StudioMcpOptions extends AppBridgeOptions, ModelToolOptions {
  readonly html: string;
  readonly pluginVersion: string;
  readonly submitSuggestion?: SubmitSuggestion;
  readonly dispatchAgentActivity?: AgentDispatch;
  readonly dispatchAgentWrite?: AgentDispatch;
  readonly dispatchAgentReceipt?: AgentDispatch;
  readonly dispatchAgentChoice?: AgentDispatch;
  readonly dispatchAgentCreateBoard?: AgentRequest;
  readonly dispatchAgentFeedback?: AgentRequest;
}

function appError(error: unknown, report: StudioMcpOptions['onError']) {
  const known = error instanceof BridgeError;
  if (!known) {
    report(error);
  }
  const { code, message } = known
    ? error
    : { code: 'UNAVAILABLE', message: '本机白板服务暂时不可用，请重新连接。' };

  return { isError: true, content: [], structuredContent: { ok: false, error: { code, message } } };
}

function registerSuggestions(server: McpServer, options: StudioMcpOptions): void {
  const submit = options.submitSuggestion;
  if (!submit) {
    return;
  }

  server.registerTool(
    'artifact_suggest',
    {
      title: '提交白板建议',
      description:
        '为用户已冻结的来源提交 2 至 4 个待人工接受的方案。每项用 edit 描述单个 Protobuf JSON 几何或正文操作，或用 operations 描述 1 至 60 个按顺序且原子生效的操作。内层命令只携带目标和已冻结的基线。',
      inputSchema: suggestionSchema,
      annotations: { openWorldHint: false, destructiveHint: false },
    },
    modelTool(
      options,
      async (input, { signal }) => {
        if (Buffer.byteLength(JSON.stringify(input), 'utf8') > maxAgentSuggestionBytes) {
          throw new BridgeError('TOO_LARGE', '建议内容超过单次提交限制。');
        }

        const result = await submit(input, signal);

        return { content: [], structuredContent: result, isError: !result.ok };
      },
      appError,
    ),
  );
}

export function createStudioMcpServer(options: StudioMcpOptions): McpServer {
  const server = new McpServer(
    { name, title: appTitle, version: options.pluginVersion, icons: [studioMcpIcon] },
    { capabilities: { extensions: { 'openai/mentions': composerMentions } } },
  );
  registerComposerMentions(server, options);
  const bridge = createAppBridge(options);
  const {
    allocateId,
    dispatchAgentActivity,
    dispatchAgentWrite,
    dispatchAgentReceipt,
    dispatchAgentChoice,
    dispatchAgentFeedback,
    dispatchAgentCreateBoard,
    onError,
  } = options;
  const usesAgentIdentity = Boolean(
    dispatchAgentActivity ||
    dispatchAgentWrite ||
    dispatchAgentReceipt ||
    dispatchAgentChoice ||
    dispatchAgentFeedback ||
    dispatchAgentCreateBoard,
  );
  const agentId = usesAgentIdentity ? 'agent-' + allocateId() : undefined;
  const agentActivity =
    dispatchAgentActivity &&
    registerAgentActivity(server, {
      allocateId,
      agentId,
      dispatch: dispatchAgentActivity,
      reportError: onError,
    });

  server.registerTool(
    'studio_open',
    {
      title: appTitle,
      description: '在当前 Codex 对话中打开 Studio 工作台或指定白板。',
      inputSchema: openSchema,
      annotations: { readOnlyHint: true, openWorldHint: false },
      _meta: {
        ui: { resourceUri: appUri, visibility: ['app'] },
        'openai/ui': { entrypoints: [{ type: 'thread' }] },
      },
    },
    modelTool(
      options,
      async ({ boardId, projectId }, { signal }) => {
        signal.throwIfAborted();
        const session = await bridge.connect(boardId, signal);

        return {
          content: [],
          structuredContent: { ok: true, data: { boardId, projectId } },
          _meta: { session },
        };
      },
      appError,
    ),
  );

  server.registerTool(
    'studio_app_request',
    {
      title: '白板界面传输',
      description: 'Studio App 专用。通过指定协议和有界内容调用本机服务。',
      inputSchema: bridgeSchema,
      annotations: { openWorldHint: false },
      _meta: { ui: { visibility: ['app'] } },
    },
    modelTool(
      options,
      async (input, { signal }) => {
        signal.throwIfAborted();
        const result = await bridge.execute(input, signal);

        return { content: [], structuredContent: { ok: true }, _meta: result };
      },
      appError,
    ),
  );

  server.registerTool(
    'artifact_list',
    {
      title: '查找作品',
      description:
        '按标题查找作品。projectId 限定项目内所有子目录，默认查询白板、HTML 页面和表格工作簿。tagFilter 可在项目内匹配标签或查询无标签作品。kinds 可指定 whiteboard、html-page、workbook 或 document。用 includeDocuments:true 将文档加入常规查询。未指定目录范围或作品形式时默认查白板，兼容 includeHtmlPages=true 一并查询 HTML。trashed:true 查回收站，pinned:true 查置顶。默认每页 10 条，最多 20 条。使用 nextCursor 续页并保留查询条件。',
      inputSchema: artifactListSchema,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    modelTool(
      options,
      async (input, client) => success(await listArtifacts(client, input)),
      appError,
    ),
  );
  registerArtifactTagList(server, options);
  registerProjectCatalog(server, options);
  registerTagManage(server, options);
  registerFolderList(server, options);
  registerFolderManage(server, options);
  registerHtmlPageTools(server, options);
  registerWorkbookTools(server, options);
  registerDocumentTools(server, options);
  registerSuggestions(server, options);
  const readOptions = { ...options, observeRead: agentActivity?.startRead };
  registerArtifactContext(server, readOptions);
  const lookupReceipt =
    agentId && dispatchAgentReceipt && createAgentReceiptLookup(agentId, dispatchAgentReceipt);
  registerArtifactRead(server, readOptions, lookupReceipt || undefined);
  const dispatchCreateBoard =
    agentId && dispatchAgentCreateBoard
      ? (request: LocalRequest, signal: AbortSignal) =>
          dispatchAgentCreateBoard(agentId, request, signal)
      : undefined;
  const toolOptions = { ...options, agentId, dispatchCreateBoard };
  registerArtifactManageTool(server, toolOptions);
  registerArtifactFeedbackTool(server, toolOptions);
  registerArtifactShareTool(server, toolOptions);
  registerArtifactExportTool(server, toolOptions);
  if (dispatchAgentWrite && agentId) {
    registerArtifactApply(server, { agentId, dispatch: dispatchAgentWrite, onError });
  }

  server.registerResource(
    'studio-ui',
    appUri,
    { title: appTitle, mimeType: appMimeType, icons: [studioMcpIcon] },
    async () => ({
      contents: [
        {
          uri: appUri,
          mimeType: appMimeType,
          text: options.html,
          _meta: {
            ui: {
              permissions: { clipboardWrite: {} },
              csp: {
                connectDomains: [],
                resourceDomains: ['data:', 'blob:'],
                frameDomains: ["'self'", 'blob:', 'data:'],
              },
              prefersBorder: false,
            },
            'openai/ui': {
              preferredDisplayMode: 'fullscreen',
              availableDisplayModes: ['inline', 'fullscreen'],
            },
          },
        },
      ],
    }),
  );

  const closeServer = server.close.bind(server);
  let closing: Promise<void> | undefined;

  async function close() {
    try {
      await Promise.all([bridge.close(), agentActivity?.close()]);
    } finally {
      await closeServer();
    }
  }

  server.close = () => (closing ??= close());

  return server;
}

export async function connectStudioMcpServer(options: StudioMcpOptions) {
  const server = createStudioMcpServer(options);
  try {
    await server.connect(new StdioServerTransport());
  } catch (error) {
    try {
      await server.close();
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], 'Could not open the Studio MCP transport.', {
        cause: cleanupError,
      });
    }
    throw error;
  }

  return server;
}
