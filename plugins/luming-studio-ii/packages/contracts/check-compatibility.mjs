import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const buf = fileURLToPath(import.meta.resolve('@bufbuild/buf/bin/buf'));
const baseline = fileURLToPath(new URL('./compatibility/luming-studio-ii-1.0.4.binpb', import.meta.url));
const result = spawnSync(process.execPath, [buf, 'breaking', '--against', baseline], {
  stdio: 'inherit',
  windowsHide: true,
});

if (result.error) {
  throw result.error;
}

process.exitCode = result.status ?? 1;
