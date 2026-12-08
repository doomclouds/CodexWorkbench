import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { basename, delimiter, dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { testBoundaries } from './test-boundaries.mjs';

const product = fileURLToPath(new URL('../', import.meta.url));
const contracts = fileURLToPath(new URL('../../../packages/contracts/proto/', import.meta.url));
const extension = process.platform === 'win32' ? '.exe' : '';
const commandTimeoutMillis = 12 * 60_000;
const cases = [];

function execute(program, args, cwd, env) {
  const started = performance.now();
  return new Promise((resolve, reject) => {
    execFile(
      program,
      args,
      { cwd, env, maxBuffer: 8 * 1024 * 1024, timeout: commandTimeoutMillis, windowsHide: true },
      (error, stdout, stderr) => {
        if (error && typeof error.code !== 'number') {
          reject(error);
          return;
        }
        resolve({
          exitCode: error?.code ?? 0,
          stdout,
          stderr,
          milliseconds: performance.now() - started,
        });
      },
    );
  });
}

function record(name, result, expectedDiagnostic) {
  cases.push({ name, ...result });
  if (expectedDiagnostic) {
    assert.notEqual(result.exitCode, 0, name + ' unexpectedly passed');
    assert.match(result.stdout + result.stderr, expectedDiagnostic, name);
  } else {
    assert.equal(result.exitCode, 0, name + '\n' + result.stdout + result.stderr);
  }
  console.log(name);
}

async function fixture(scratch) {
  const root = join(scratch, 's', 'apps', 'rust-mcp');
  await cp(product, root, {
    recursive: true,
    filter: (entry) => basename(entry) !== 'target',
  });
  await cp(contracts, join(scratch, 's', 'packages', 'contracts', 'proto'), { recursive: true });
  return root;
}

async function withFile(root, path, content, action) {
  const file = join(root, path);
  const previous = existsSync(file) ? await readFile(file) : undefined;
  await mkdir(dirname(file), { recursive: true });
  if (content === undefined) {
    await rm(file);
  } else {
    await writeFile(file, content);
  }
  try {
    return await action();
  } finally {
    if (previous) {
      await writeFile(file, previous);
    } else {
      await rm(file);
    }
  }
}

async function locate(tool) {
  const result = await execute('rustup', ['which', tool], product, process.env);
  assert.equal(result.exitCode, 0, result.stderr);
  return result.stdout.trim();
}

async function isolatedTools(scratch, cargo, rustc) {
  const bin = join(scratch, 'bin');
  const cache = join(scratch, 'cargo');
  await mkdir(bin);
  await mkdir(cache);
  const toolchainBin = dirname(cargo);
  for (const tool of ['cargo', 'rustfmt', 'cargo-clippy', 'clippy-driver']) {
    const name = tool + extension;
    await cp(join(toolchainBin, name), join(bin, name));
  }
  if (process.platform === 'win32') {
    for (const name of await readdir(toolchainBin)) {
      if (name.endsWith('.dll')) {
        await cp(join(toolchainBin, name), join(bin, name));
      }
    }
  }
  const directoryLink = process.platform === 'win32' ? 'junction' : 'dir';
  await symlink(join(toolchainBin, '..', 'lib'), join(scratch, 'lib'), directoryLink);
  const actualCache = process.env.CARGO_HOME ?? join(homedir(), '.cargo');
  const registry = join(actualCache, 'registry');
  await symlink(registry, join(cache, 'registry'), directoryLink);
  const cleanPath = process.env.PATH.split(delimiter).filter(
    (directory) =>
      !existsSync(join(directory, 'cargo-clippy' + extension)) &&
      !existsSync(join(directory, 'cargo-fmt' + extension)),
  );
  return {
    cargo: join(bin, 'cargo' + extension),
    bin,
    env: { CARGO_HOME: cache, PATH: [bin, ...cleanPath].join(delimiter), RUSTC: rustc },
  };
}

async function run(scratch) {
  const cargo = await locate('cargo');
  const rustc = await locate('rustc');
  const root = await fixture(scratch);
  const baseEnv = { ...process.env, CARGO_TERM_COLOR: 'never', RUSTC: rustc };
  for (const name of [
    'CARGO_TARGET_DIR',
    'CARGO_BUILD_BUILD_DIR',
    'RUSTFMT',
    'RUSTC_WRAPPER',
    'RUSTC_WORKSPACE_WRAPPER',
  ]) {
    delete baseEnv[name];
  }
  const build = (extra = [], options = {}) =>
    execute(
      options.cargo ?? cargo,
      ['build', '--locked', '--jobs', '1', ...extra],
      options.cwd ?? root,
      { ...baseEnv, ...options.env },
    );

  record('default target directory', await build());
  const fresh = await build(['-vv']);
  record('warm default target directory', fresh);
  assert.match(fresh.stderr, /Fresh luming-studio-ii-rust-mcp/);
  assert.doesNotMatch(fresh.stderr, /Running .*build-script-build/);

  const crossDirectory = [
    '--manifest-path',
    join(root, 'Cargo.toml'),
    '--offline',
    '--release',
    '-vv',
  ];
  const parallel = await Promise.all([
    build(crossDirectory, { cwd: scratch }),
    build(crossDirectory, { cwd: scratch }),
  ]);
  record('release build from outside crate', parallel[0]);
  record('concurrent release build shares the default target', parallel[1]);
  const realRustc = parallel
    .flatMap((result) => result.stderr.split('\n'))
    .find(
      (line) =>
        line.includes('--crate-name luming_studio_ii_rust_mcp') &&
        line.includes('--emit=dep-info,metadata,link'),
    );
  assert.ok(realRustc, 'cannot prove which compiler produced the release library');
  assert.match(realRustc, /rustc(?:\.exe)?["'` ]/);
  assert.doesNotMatch(realRustc, /clippy-driver/);

  const release = () => execute(cargo, ['build', '--release'], root, baseEnv);
  const checkBothProfiles = async (name, diagnostic) => {
    record(name + ' in debug', await build(), diagnostic);
    record(name + ' in release', await build(['--release']), diagnostic);
  };
  const registryTest = 'tests/registry_contract.rs';
  const originalTest = await readFile(join(root, registryTest), 'utf8');
  const commentLine = originalTest.split('\n').length;
  record('bare release accepts the original source', await release());
  await withFile(root, registryTest, originalTest + '// TODO native release probe\n', async () => {
    const diagnostic = new RegExp(
      'registry_contract\\.rs:' + commentLine + ':1:.*rust/no-source-comments',
    );
    record('bare release rejects TODO at the inserted line', await release(), diagnostic);
  });
  const urlTest = [
    '',
    '#[test]',
    'fn permits_url_literal() {',
    '    let url = std::hint::black_box("https://example.test");',
    '    assert!(url.starts_with("https://"));',
    '}',
    '',
  ].join('\n');
  await withFile(root, registryTest, originalTest + urlTest, async () => {
    record('bare release accepts legal HTTPS strings', await release());
  });

  await withFile(root, 'src/lib.rs', undefined, async () => {
    record('production target missing', await build(), /can.t find lib[\s\S]*src[\\/]lib\.rs/);
  });

  await withFile(root, 'newly_added.rs', 'fn  format_probe() {}\n', async () => {
    await checkBothProfiles(
      'new unlinked source fails rustfmt',
      /rustfmt check failed[\s\S]*newly_added\.rs/,
    );
  });
  await withFile(root, 'examples/first.rs', 'fn    main(){}\n', async () => {
    record('first example fails rustfmt', await build(), /rustfmt check failed[\s\S]*first\.rs/);
  });
  await withFile(root, '.rustfmt.toml', 'hard_tabs = true\n', async () => {
    record(
      'new format configuration applies on a warm build',
      await build(),
      /rustfmt check failed/,
    );
  });

  await withFile(root, '.clippy.toml', 'unsupported-native-check-key = true\n', async () => {
    record(
      'new Clippy configuration applies on a warm build',
      await build(),
      /Clippy check failed[\s\S]*unknown field[\s\S]*unsupported-native-check-key/,
    );
  });

  const clippyProbe = [
    '#[test]',
    'fn native_clippy_probe() {',
    '    assert_eq!(std::hint::black_box(true), true);',
    '}',
    '',
  ].join('\n');
  await withFile(root, 'tests/native_clippy_probe.rs', clippyProbe, async () => {
    await checkBothProfiles(
      'product test fails Clippy',
      /Clippy check failed[\s\S]*clippy::bool[-_]assert[-_]comparison/,
    );
  });
  await withFile(root, 'lint/tests/native_clippy_probe.rs', clippyProbe, async () => {
    record(
      'checker test fails Clippy',
      await build(),
      /checker Clippy check failed[\s\S]*clippy::bool[-_]assert[-_]comparison/,
    );
  });
  await withFile(
    root,
    'lint/tests/internal/unlinked.rs',
    '// native incremental probe\n',
    async () => {
      record(
        'new unlinked checker module fails source lint',
        await build(),
        /unlinked\.rs:[0-9]+:[0-9]+:[^\n]*rust\/no-source-comments/,
      );
    },
  );

  const ignoredResult = [
    '#[test]',
    'fn native_result_probe() {',
    '    let _ = "123".parse::<u8>();',
    '}',
    '',
  ].join('\n');
  await withFile(root, 'tests/native_result_probe.rs', ignoredResult, async () => {
    record(
      'ignored Result fails Clippy',
      await build(),
      /Clippy check failed[\s\S]*clippy::let[-_]underscore[-_]must[-_]use/,
    );
  });

  const registry = 'src/registry.rs';
  const original = await readFile(join(root, registry), 'utf8');
  const formatRegistry = async () => {
    const rustfmt = join(dirname(cargo), 'rustfmt' + extension);
    const result = await execute(
      rustfmt,
      ['--edition', '2024', join(root, registry)],
      root,
      baseEnv,
    );
    assert.equal(result.exitCode, 0, result.stderr);
  };
  const productBinding = '    ("artifact_list", application::catalog),\n';
  assert.ok(original.includes(productBinding), 'the published artifact_list binding is required');
  const bindingCases = [
    [
      'missing published binding',
      '',
      /registry\.rs:\d+:\d+:[^\n]*Missing binding for "artifact_list"[^\n]*rust\/mcp-registry/,
    ],
    [
      'duplicate published binding',
      productBinding.repeat(2),
      /registry\.rs:\d+:\d+:[^\n]*Duplicate binding for "artifact_list"[^\n]*rust\/mcp-registry/,
    ],
    [
      'unpublished binding with same array length',
      productBinding.replace('artifact_list', 'unknown_fixture_tool'),
      /registry\.rs:\d+:\d+:[^\n]*Tool "unknown_fixture_tool" is absent[^\n]*rust\/mcp-registry/,
    ],
    [
      'binding to a missing application handler',
      productBinding.replace('application::catalog', 'application::missing_catalog_handler'),
      /registry\.rs:\d+:\d+:[^\n]*Missing application handler for "artifact_list"[^\n]*rust\/mcp-registry/,
    ],
  ];
  for (const [name, replacement, diagnostic] of bindingCases) {
    await withFile(root, registry, original.replace(productBinding, replacement), async () => {
      await formatRegistry();
      await checkBothProfiles(name, diagnostic);
    });
  }
  const toolContract = 'contracts/mcp.json';
  const published = JSON.parse(await readFile(join(root, toolContract), 'utf8'));
  published['tools/list'].tools.push({ name: 'missing_published_tool' });
  await withFile(root, toolContract, JSON.stringify(published), async () => {
    await checkBothProfiles(
      'published contract changed with unchanged Rust bindings',
      /registry\.rs:\d+:\d+:[^\n]*Missing binding for "missing_published_tool"[^\n]*contracts\/mcp\.json[^\n]*rust\/mcp-registry/,
    );
  });
  const registration = 'bind_tools!(wire_fixture => crate::protocol::round_trip_access);';
  assert.ok(original.includes(registration), 'one registered fixture is required');
  const advertised = ['wire_fixture => crate::protocol::round_trip_access'];
  for (let index = 1; index <= 20; index += 1) {
    advertised.push('tool_' + index + ' => crate::protocol::missing_tool_' + index);
  }
  await withFile(
    root,
    registry,
    original.replace(registration, 'bind_tools!(' + advertised.join(', ') + ');'),
    async () => {
      await formatRegistry();
      record(
        '21 advertised names and one implemented handler',
        await build(),
        /E0425[\s\S]*missing_tool_/,
      );
    },
  );
  const duplicate =
    'bind_tools!(wire_fixture => crate::protocol::round_trip_access, wire_fixture => crate::protocol::round_trip_access);';
  await withFile(root, registry, original.replace(registration, duplicate), async () => {
    await formatRegistry();
    record('one registered name twice', await build(), /E0428[\s\S]*wire_fixture/);
  });
  const readFileDirectly = [
    '',
    'pub fn native_io_probe() -> std::io::Result<String> {',
    '    std::fs::read_to_string("probe")',
    '}',
    '',
  ].join('\n');
  await withFile(root, registry, original + readFileDirectly, async () => {
    await checkBothProfiles(
      'registry directly reads a file',
      /registry\.rs:[0-9]+:[0-9]+:[^\n]*io-boundary/,
    );
  });

  await testBoundaries({
    root,
    build,
    withFile,
    record,
    runCatalog: () =>
      execute(
        cargo,
        ['test', '--locked', '--jobs', '1', '--test', 'catalog_behavior'],
        root,
        baseEnv,
      ),
  });

  const restored = await execute(
    cargo,
    ['test', '--locked', '--jobs', '1', '--test', 'registry_contract'],
    root,
    baseEnv,
  );
  record('restored registry calls its handler', restored);
  assert.match(restored.stdout, /test result: ok/);

  const runReleaseContract = () =>
    execute(
      cargo,
      ['test', '--locked', '--jobs', '1', '--release', '--test', 'registry_contract'],
      root,
      baseEnv,
    );
  record('release registry meets the current Protobuf contract', await runReleaseContract());
  const whiteboardSchema = '../../packages/contracts/proto/luming/studio/v1/whiteboard_scene.proto';
  const originalSchema = await readFile(join(root, whiteboardSchema), 'utf8');
  const oldField = 'bool can_edit = 1;';
  assert.ok(originalSchema.includes(oldField), 'the published can_edit field is required');
  await withFile(
    root,
    whiteboardSchema,
    originalSchema.replace(oldField, 'bool can_edit = 17;'),
    async () => {
      record(
        'external Protobuf change breaks the established wire fixture',
        await runReleaseContract(),
        /every_advertised_fixture_accepts_the_existing_wire_contract[\s\S]*assertion failed/,
      );
    },
  );
  record('restoring external Protobuf restores the wire fixture', await runReleaseContract());

  const tools = await isolatedTools(scratch, cargo, rustc);
  const toolOptions = { cargo: tools.cargo, env: tools.env };
  const toolTarget = ['--target-dir', join(scratch, 'tools-target'), '--offline'];
  record('private complete toolchain builds', await build(toolTarget, toolOptions));
  const warmTools = await build([...toolTarget, '-vv'], toolOptions);
  record('private toolchain build is warm', warmTools);
  assert.match(warmTools.stderr, /Fresh luming-studio-ii-rust-mcp/);
  assert.doesNotMatch(warmTools.stderr, /Running .*build-script-build/);
  const removedComponents = [
    ['rustfmt', /Could not start the Rust MCP rustfmt check/],
    ['cargo-clippy', /Could not start the Rust MCP Clippy check/],
    ['clippy-driver', /Clippy check failed[\s\S]*clippy-driver/],
  ];
  for (const [component, diagnostic] of removedComponents) {
    const originalTool = join(tools.bin, component + extension);
    const backup = originalTool + '.out';
    await rename(originalTool, backup);
    try {
      record(
        component + ' removed from a warm toolchain',
        await build(toolTarget, toolOptions),
        diagnostic,
      );
    } finally {
      await rename(backup, originalTool);
    }
    record(component + ' restored to the private toolchain', await build(toolTarget, toolOptions));
  }

  const version = await execute(cargo, ['--version'], root, baseEnv);
  assert.equal(version.exitCode, 0, version.stderr);
  return version.stdout.trim();
}

const { values } = parseArgs({ options: { output: { type: 'string' } } });
const scratch = await mkdtemp(join(tmpdir(), 'sr-'));
let version;
try {
  version = await run(scratch);
} finally {
  try {
    if (values.output) {
      await writeFile(
        values.output,
        JSON.stringify(
          { platform: process.platform, architecture: process.arch, version, cases },
          null,
          2,
        ) + '\n',
      );
    }
  } finally {
    await rm(scratch, { recursive: true });
  }
}
