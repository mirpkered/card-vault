import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    setupFiles: './src/test-setup.ts',
    // UI suites share the same IndexedDB vault name and must not reset it concurrently.
    fileParallelism: false,
  },
});
