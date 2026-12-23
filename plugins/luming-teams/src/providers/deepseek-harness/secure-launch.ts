import { mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Socket } from 'node:net';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { argv, env, exit, stderr } from 'node:process';

const credentialReference = 'LUMING_TEAMS_DSH_API_KEY';
const officialApi = 'https://api.deepseek.com/anthropic';
const maxCredentialBytes = 4096;

interface LaunchEnvironment {
  get(name: string): { value: string; source: string } | undefined;
  getFrom(name: string, sources: readonly string[]): { value: string; source: string } | undefined;
}

interface LaunchEnvironmentLayer {
  source: 'process';
  values: Readonly<Record<string, string>>;
}

interface LaunchEnvironmentModule {
  createLaunchEnvironmentSnapshot(layers: readonly LaunchEnvironmentLayer[]): LaunchEnvironment;
}

interface ProfileBootModule {
  readonly INSTALL_ANCHOR: string;
  runProfile(options: {
    environment: LaunchEnvironment;
    profile: string;
    patchFiles: readonly string[];
    args: readonly string[];
  }): Promise<unknown>;
}

const permittedPatchIds = new Set([
  'acp',
  'deepseek-account',
  'llm-deepseek-account',
  'sandbox-policy',
  'approval',
  'permission',
  'session-persistence-jsonl',
  'attachment-local',
  'storage-json',
]);

const unsafeEnvironmentNames = new Set([
  'DEEPSEEK_API_KEY',
  'DEEPSEEK_BASE_URL',
  'DEEPSEEK_SEARCH_BASE_URL',
  credentialReference,
  'NODE_OPTIONS',
  'NODE_PATH',
  'NODE_EXTRA_CA_CERTS',
  'NODE_TLS_REJECT_UNAUTHORIZED',
  'NODE_USE_ENV_PROXY',
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'ALL_PROXY',
  'NO_PROXY',
  'SSL_CERT_FILE',
  'SSL_CERT_DIR',
]);

function verifyPermissionPatch(contents: string) {
  const rows: unknown = JSON.parse(contents);
  if (!Array.isArray(rows)) {
    throw new Error('Invalid Teams permission patch.');
  }

  for (const row of rows as unknown[]) {
    if (typeof row !== 'object' || row === null || !('id' in row)) {
      throw new Error('Invalid Teams permission patch row.');
    }

    const unknownProperty = Object.keys(row).some(
      (key) => !['id', 'config', 'inject', 'disabled'].includes(key),
    );

    if (typeof row.id !== 'string' || !permittedPatchIds.has(row.id) || unknownProperty) {
      throw new Error('Unexpected Teams permission patch.');
    }
  }
}

async function readCredential() {
  const socket = new Socket({ fd: 3, readable: true, writable: false });
  const chunks: Buffer[] = [];
  let length = 0;
  try {
    for await (const chunk of socket) {
      if (!Buffer.isBuffer(chunk)) {
        throw new Error('Invalid credential pipe.');
      }

      length += chunk.length;
      if (length > maxCredentialBytes) {
        throw new Error('Credential exceeds the allowed length.');
      }

      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks, length);
    try {
      const key = bytes.toString('utf8').trim();
      if (!/^[\x21-\x7E]+$/u.test(key)) {
        throw new Error('Invalid API credential.');
      }

      return key;
    } finally {
      bytes.fill(0);
    }
  } finally {
    for (const chunk of chunks) {
      chunk.fill(0);
    }
    socket.destroy();
  }
}

async function launch() {
  const [, , entry, patch] = argv;
  const home = env.DSH_HOME;
  if (!entry || !patch || !home) {
    throw new Error('Missing managed DSH launch arguments.');
  }

  const absolutePaths = isAbsolute(entry) && isAbsolute(patch) && isAbsolute(home);
  if (argv.length !== 4 || !absolutePaths || resolve(home) !== join(dirname(patch), 'dsh-home')) {
    throw new Error('Invalid DSH launch arguments.');
  }

  await mkdir(home, { recursive: true, mode: 0o700 });
  if ((await readdir(home)).length !== 0) {
    throw new Error('Expected an empty managed DSH home.');
  }
  if (Object.keys(env).some((name) => unsafeEnvironmentNames.has(name.toUpperCase()))) {
    throw new Error('Unsafe managed DSH launch environment.');
  }

  const packagePath = join(dirname(dirname(entry)), 'package.json');
  const resolveFromDsh = createRequire(entry);
  const boot = resolveFromDsh('@deepseek-ai/dsh/profile-boot') as ProfileBootModule;
  const environmentModule = resolveFromDsh(
    '@deepseek-ai/dsh-launch-environment',
  ) as LaunchEnvironmentModule;

  if ((await realpath(boot.INSTALL_ANCHOR)) !== (await realpath(packagePath))) {
    throw new Error('Unexpected DSH installation anchor.');
  }

  verifyPermissionPatch(await readFile(patch, 'utf8'));

  const policyPath = join(home, 'teams-policy.json');
  const policies = [
    {
      id: 'acp',
      inject: ['acpAppStartup', 'credentials'],
      config: { provider: 'deepseek-official', model: 'deepseek-flash' },
    },
    { id: 'credentials', config: { path: join(home, 'credentials.yaml'), watch: false } },
    { id: 'llm-deepseek', config: { baseURL: officialApi, apiKeyEnv: credentialReference } },
    {
      id: 'web-search-deepseek',
      config: { baseURL: `${officialApi}/v1`, apiKeyEnv: credentialReference },
    },
    {
      id: 'web-deepseek-api',
      config: {
        searchBaseURL: 'https://api.deepseek.com/v1/tools',
        searchApiKeyEnv: credentialReference,
        fetchBaseURL: 'https://api.deepseek.com/v1/tools',
        fetchApiKeyEnv: credentialReference,
      },
    },
    ...[
      'deepseek-account',
      'cli-account',
      'llm-pi-ai',
      'hmr',
      'plugin-manager',
      'tool-plugin-manager',
      'config-editor',
      'settings',
      'session-telemetry-otel',
    ].map((id) => ({ id, disabled: true })),
  ];
  await writeFile(policyPath, JSON.stringify(policies), { flag: 'wx', mode: 0o600 });

  const environment = environmentModule.createLaunchEnvironmentSnapshot([
    { source: 'process', values: { [credentialReference]: await readCredential() } },
  ]);
  await boot.runProfile({ environment, profile: 'acp', patchFiles: [patch, policyPath], args: [] });
}

try {
  await launch();
} catch (error) {
  const message =
    error instanceof Error
      ? 'Luming Teams could not start its managed DeepSeek Harness.\n'
      : 'Luming Teams received an unexpected managed DSH startup rejection.\n';
  stderr.write(message);
  exit(1);
}
