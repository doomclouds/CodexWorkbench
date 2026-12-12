import {
  createServiceLifecycle,
  loadGuestWebAssets,
  readServiceBuild,
} from '../../src/infrastructure/platform/index.js';

export function createTestServiceLifecycle(options: Parameters<typeof createServiceLifecycle>[0]) {
  return createServiceLifecycle(options);
}

export function openUnmanagedGuestWeb(directory: string) {
  return loadGuestWebAssets(directory);
}

export function readManagedBuild(directory: string, retainWeb = false) {
  return readServiceBuild(directory, retainWeb);
}
