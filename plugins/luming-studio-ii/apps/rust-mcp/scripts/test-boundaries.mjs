import assert from 'node:assert/strict';
import { readFile, rename } from 'node:fs/promises';
import { join } from 'node:path';

export async function testBoundaries({ root, build, withFile, record, runCatalog }) {
  const handler = 'src/transport/mod.rs';
  const source = await readFile(join(root, handler), 'utf8');
  const replacements = [
    [
      'handler opens SQLite',
      'io-boundary',
      [
        '',
        'pub fn database_probe() -> rusqlite::Result<rusqlite::Connection> {',
        '    rusqlite::Connection::open("unused.sqlite")',
        '}',
      ],
    ],
    [
      'handler logs through aliased stdout',
      'stdio-boundary',
      [
        '',
        'use std as operating_system;',
        '',
        'pub fn terminal_probe() -> std::io::Stdout {',
        '    operating_system::io::stdout()',
        '}',
      ],
    ],
    [
      'handler reads the service record by fully qualified path',
      'io-boundary',
      [
        '',
        'pub fn service_record_probe() -> std::io::Result<String> {',
        '    ::std::fs::read_to_string("service.json")',
        '}',
      ],
    ],
    [
      'handler checks filesystem state through a Path argument and local',
      'io-boundary',
      [
        '',
        'pub fn record_exists(path: &std::path::Path) -> bool {',
        '    let record = path;',
        '    record.exists()',
        '}',
      ],
    ],
    [
      'handler manually declares a shared Protobuf message',
      'protobuf-source',
      [
        '',
        '#[cfg_attr(all(), derive(prost::Message))]',
        'pub struct WireProbe {',
        '    #[prost(string, tag = "1")]',
        '    pub value: String,',
        '}',
      ],
    ],
  ];

  for (const [name, rule, lines] of replacements) {
    await withFile(root, handler, source + lines.join('\n') + '\n', async () => {
      record(name, await build(), transportDiagnostic(rule));
    });
  }

  const invocation = '    let names = catalog.list_catalog()?;';
  assert.ok(source.includes(invocation));
  const swallowsError = source.replace(
    invocation,
    '    let names = catalog.list_catalog().unwrap_or_default();',
  );
  await withFile(root, handler, swallowsError, async () => {
    record(
      'protected catalog failure becomes an empty success',
      await build(),
      transportDiagnostic('error-propagation'),
    );
  });

  const application = 'src/application.rs';
  const service = await readFile(join(root, application), 'utf8');
  await withFile(
    root,
    application,
    service + '\npub(crate) use crate::infrastructure::load_service_record;\n',
    async () => {
      record(
        'application reexports a platform adapter to bypass the handler boundary',
        await build(),
        /application\.rs:[0-9]+:[0-9]+:[^\n]*layer-dependency/,
      );
    },
  );

  const owner = 'src/infrastructure/record_probe.rs';
  const moved = join(root, 'src/transport/record_probe.rs');
  const probe = [
    'pub fn read_record() -> std::io::Result<String> {',
    '    std::fs::read_to_string("service.json")',
    '}',
    '',
  ].join('\n');
  await withFile(root, owner, probe, async () => {
    record('platform source under its I/O owner', await build());
    await rename(join(root, owner), moved);
    try {
      record(
        'moving the same file into transport invalidates its I/O access',
        await build(),
        /record_probe\.rs:[0-9]+:[0-9]+:[^\n]*io-boundary/,
      );
    } finally {
      await rename(moved, join(root, owner));
    }
    record('moving the unchanged source back restores the build', await build());
  });

  record('catalog fixture returns success or the original failure', await runCatalog());
}

function transportDiagnostic(rule) {
  return new RegExp('transport[\\\\/]mod\\.rs:[0-9]+:[0-9]+:[^\\n]*' + rule);
}
