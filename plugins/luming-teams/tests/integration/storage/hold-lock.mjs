import { once } from 'node:events';
import { createSessionStore } from '../../../src/storage/sessions/store.ts';

const directory = process.argv[2];
const binding = JSON.parse(process.argv[3]);
const store = createSessionStore(directory);

await store.exclusive(binding.key, async () => {
  store.insert(binding, { kind: 'deepseek-harness', entryPath: null, permissionMode: 'read-only' });
  const release = once(process, 'message');
  process.send('locked');
  await release;
});
process.disconnect();
