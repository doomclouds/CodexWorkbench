import { execFileSync } from 'node:child_process';

const runtimePaths = [
  ':(top,literal)plugins/agentero-library/runtime',
  ':(top,literal)plugins/luming-studio-ii/runtime',
];
const args = process.argv.slice(2);
const indexOnly = args.length === 1 && args[0] === '--index';

if (args.length > 0 && !indexOnly) {
  console.error('Usage: node tooling/check-marketplace-runtime.mjs [--index]');
  process.exitCode = 2;
} else {
  const status = execFileSync(
    'git',
    [
      '--no-optional-locks',
      'status',
      '--porcelain=v1',
      '-z',
      '--untracked-files=all',
      '--no-renames',
      '--',
      ...runtimePaths,
    ],
    { encoding: 'utf8' },
  );
  const entries = status.split('\0').filter(Boolean);
  const differences = indexOnly
    ? entries.filter(([, worktreeStatus]) => worktreeStatus !== ' ')
    : entries;
  const baseline = indexOnly ? 'the Git index' : 'HEAD';

  if (differences.length) {
    console.error(`Marketplace runtimes differ from ${baseline}:\n${differences.join('\n')}`);
    process.exitCode = 1;
  } else {
    console.log(`Agentero and Studio II marketplace runtimes match ${baseline}.`);
  }
}
