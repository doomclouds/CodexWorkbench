import {
  createServiceLifecycle,
  loadGuestWebAssets,
} from '../../src/infrastructure/platform/index.js';

export function createTestServiceLifecycle(options: Parameters<typeof createServiceLifecycle>[0]) {
  return createServiceLifecycle(options);
}

export function openUnmanagedGuestWeb(directory: string) {
  return loadGuestWebAssets(directory);
}
