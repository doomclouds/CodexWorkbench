import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../', import.meta.url));
const options = { cwd, stdio: 'inherit' };
const verify = process.argv[2] === 'test';
const lintTarget = resolve(cwd, process.env.CARGO_TARGET_DIR ?? 'target', 'lint-checks');
const commands = verify
  ? [
      ['cargo', ['test', '--locked']],
      [
        'cargo',
        ['test', '--locked', '--manifest-path', 'lint/Cargo.toml', '--target-dir', lintTarget],
      ],
      [process.execPath, ['scripts/test-native-gate.mjs']],
    ]
  : [['cargo', ['build', '--release', '--locked']]];

for (const [command, args] of commands) {
  const result = spawnSync(command, args, options);
  if (result.error) {
    console.error(
      `Studio II Rust: ${result.error.message}. Check the toolchain in apps/rust-mcp/rust-toolchain.toml.`,
    );
  }

  if (result.status !== 0) {
    process.exitCode = result.status ?? 1;
    break;
  }
}
