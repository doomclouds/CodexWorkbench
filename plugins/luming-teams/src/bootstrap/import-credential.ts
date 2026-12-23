import { argv, env, exit, stderr, stdout } from 'node:process';
import { resolveCredential } from './credentials.ts';

async function importKey() {
  const key = env.DEEPSEEK_API_KEY;
  if (argv.length !== 3 || argv[2] !== '--from-env' || !key) {
    stderr.write('Use --from-env with DEEPSEEK_API_KEY set. Never pass the key as an argument.\n');
    exit(1);
  }
  const binding = await resolveCredential(null);
  if (!binding) {
    stderr.write('No eligible DeepSeek Harness installation found.\n');
    exit(1);
  }
  const { store } = binding;
  const existing = await store.read();
  if (existing !== undefined && existing !== key) {
    stderr.write('A different credential exists. Use the native update dialog in Teams.\n');
    exit(1);
  }
  if (!existing) {
    await store.write(key);
  }
  if ((await store.read()) !== key) {
    throw new Error('Verification failed.');
  }

  stdout.write('System credential verified. The environment variable was preserved.\n');
}

try {
  await importKey();
} catch (error) {
  stderr.write(
    error instanceof Error
      ? 'Could not import and verify the system credential.\n'
      : 'Unexpected credential storage failure.\n',
  );
  exit(1);
}
